import type { DataSource } from './model'
import type { FieldRevision } from './revisions'
import type { SourceIndex } from './sources'

// Règles prudentes fondées sur les matrices de délégation Microsoft.
// Une opération sur une constante locale n'est pas une transformation de colonne.
const advice = {
  Distinct: 'Des valeurs uniques peuvent manquer. Préparez la liste de référence à la source.',
  ForAll: 'La boucle peut ignorer des lignes. Filtrez les lignes à traiter à la source.',
  ClearCollect: 'La copie peut être partielle. Préférez une galerie filtrée sur la source.',
  Collect: 'La copie peut être partielle. Vérifiez le nombre de lignes réellement chargé.',
  Last: 'Le dernier résultat peut être erroné. Vérifiez le tri à la source et son ordre.',
  LastN: 'Les dernières lignes peuvent manquer. Vérifiez le tri à la source et son ordre.',
  FirstN: 'Vérifiez que le nombre demandé reste dans la limite de lignes de l’application.',
  Search: 'Des correspondances peuvent manquer. Essayez StartsWith si un préfixe suffit.',
  CountRows: 'Le total peut être incomplet. Vérifiez le décompte côté serveur.',
  CountIf: 'Le total filtré peut être incomplet. Vérifiez le décompte côté serveur.',
  IsBlank: 'Testez une comparaison avec Blank() si le texte vide doit être traité séparément.',
  Not: 'Essayez une condition positive sur la colonne.',
  'Comparaison sur ID': 'Pour cet identifiant, seule l’égalité se délègue. Vérifiez le filtre.',
  in: 'Des correspondances peuvent manquer. Essayez une égalité ou une recherche par préfixe.',
  'Transformation de colonne': 'Comparez la colonne directement ou préparez la valeur à la source.',
}
export type DelegationRisk = {
  source: string
  kind: 'SharePoint' | 'Dataverse'
  operation: keyof typeof advice
  label: string
}

export const adviceFor = (risk: DelegationRisk) => advice[risk.operation]

const tables = new Map<string, DelegationRisk['operation']>([
  ['distinct', 'Distinct'],
  ['forall', 'ForAll'],
  ['clearcollect', 'ClearCollect'],
  ['collect', 'Collect'],
  ['last', 'Last'],
  ['lastn', 'LastN'],
  ['firstn', 'FirstN'],
  ['search', 'Search'],
  ['countrows', 'CountRows'],
  ['countif', 'CountIf'],
])
const sharePointOnly = new Set(['search', 'countrows', 'countif'])
const transforms = new Map([
  ['len', 'Len'],
  ['trim', 'Trim'],
  ['trimends', 'TrimEnds'],
  ['value', 'Value'],
  ['text', 'Text'],
  ['lower', 'Lower'],
  ['upper', 'Upper'],
])

function record(
  field: FieldRevision,
  source: DataSource,
  operation: DelegationRisk['operation'],
  label: string = operation,
) {
  const { kind, name } = source
  if (source.inferred || (kind !== 'SharePoint' && kind !== 'Dataverse')) return
  const risks = (field.delegation ??= [])
  if (!risks.some((r) => r.source === name && r.kind === kind && r.label === label))
    risks.push({ source: name, kind, operation, label })
}

export function delegationChecks(index: SourceIndex, identifier: (token?: string) => string) {
  // Capturer uniquement les colonnes déclarées, avant les déductions de Power Fx.
  const columns = new Map<DataSource, Set<string>>()
  for (const source of index.sources)
    if (source.kind === 'SharePoint' || source.kind === 'Dataverse')
      columns.set(
        source,
        new Set(source.columns.flatMap((c) => [c.name.toLowerCase(), c.logicalName.toLowerCase()])),
      )

  function table(field: FieldRevision, call: string, tokens: string[], start: number) {
    const operation = tables.get(call)
    if (!operation) return
    let pos = start
    if (call === 'collect' || call === 'clearcollect') {
      if (!identifier(tokens[pos]) || ![',', ';'].includes(tokens[pos + 1])) return
      pos += 2
    }
    // Distinct(Filter(...), ...) reste limité, même si le filtre se délègue.
    for (let depth = 0; depth < 80 && tokens[pos + 1] === '('; depth++) {
      if (!/^(filter|sort|sortbycolumns|search)$/i.test(tokens[pos])) return
      pos += 2
    }
    if (!/^(,|;|\)|as)$/i.test(tokens[pos + 1])) return
    const source = index.find(identifier(tokens[pos]))
    if (!source || (sharePointOnly.has(call) && source.kind !== 'SharePoint')) return
    record(field, source, operation)
  }

  function predicate(field: FieldRevision, source: DataSource, call: string, arg: string) {
    if (!columns.get(source)?.has(arg.toLowerCase())) return
    if (source.kind === 'SharePoint') {
      if (call === 'not' || call === '!') return record(field, source, 'Not')
      if (call === 'isblank') return record(field, source, 'IsBlank')
      if (call === 'in' || call === 'exactin') return record(field, source, 'in')
      if (arg.toLowerCase() === 'id' && (call === '<' || call === '>'))
        return record(field, source, 'Comparaison sur ID')
    }
    const label = transforms.get(call)
    if (label && (source.kind === 'SharePoint' || (call !== 'lower' && call !== 'upper')))
      record(field, source, 'Transformation de colonne', label)
  }

  return { table, predicate }
}
