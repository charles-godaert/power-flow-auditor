import { fields, isRecord, str, type Fields } from './labels'
import type { Optimization } from './model'

// Seuil de prudence pour les limites explicites, pas une mesure du volume réel.
const largeBatch = 500
function large(value: unknown) {
  return (
    (typeof value === 'number' || /^\d+$/.test(str(value).trim())) &&
    Number.isSafeInteger(Number(value)) &&
    Number(value) >= largeBatch
  )
}

function heavyRead(action: Fields) {
  if (!/^(?:Open)?ApiConnection$/i.test(str(action.type))) return
  const inputs = fields(action.inputs)
  const host = fields(inputs.host)
  const api = str(host.apiId) || str(host.connectionReferenceName) || str(host.connectionName)
  const op = str(host.operationId)
  const sharepoint =
    /(?:^|\/)(?:shared_)?sharepointonline(?:_\d+)?$/i.test(api) && /^Get(?:File)?Items$/i.test(op)
  const dataverse =
    /(?:^|\/)(?:shared_)?(?:commondataservice(?:forapps)?|dataverse)(?:_\d+)?$/i.test(api) &&
    /^ListRecords(?:WithOrganization)?$/i.test(op)
  if (!sharepoint && !dataverse) return
  if (inputs.body !== undefined || (inputs.method && !/^get$/i.test(str(inputs.method)))) return
  if (action.conditions || action.expression || action.actions || JSON.stringify(action).includes('@'))
    return

  const params = fields(inputs.parameters ?? inputs.queries)
  const table = str(sharepoint ? params.table : params.entityName)
    .trim()
    .toLowerCase()
  if (!table || (inputs.parameters && inputs.queries)) return
  const pagination = fields(fields(action.runtimeConfiguration).paginationPolicy)
  const limit = pagination.minimumItemCount
  if (limit !== undefined && !large(limit)) return
  let volume = large(limit)
  for (const [key, value] of Object.entries(params)) {
    if (/^\$?(?:top|topcount|countlimit)$/i.test(key)) {
      if (!large(value)) return
      volume = true
    }
    if (/^fetchxml$/i.test(key)) return
    if (/^(?:\$?filter|filterquery|folderpath|viewid)$/i.test(key) && value) {
      if (!large(limit) || typeof value !== 'string') return
      for (const [, column] of value.toLowerCase().matchAll(/\b(\w+)\s+eq\b/g))
        // Le nom logique de la clé Dataverse ne se déduit pas du pluriel de la table.
        if (column === 'id' || (dataverse && column.endsWith('id'))) return
    }
  }
  if (!volume) return
  return (sharepoint ? 'sp/' : 'dv/') + table
}

// Le seul lien accepté est l'ordre de réussite strict dans un même bloc.
// Reconstituer la chaîne depuis runAfter, jamais depuis l'ordre du JSON.
export function parallelReads(group: Fields, ids: Map<string, string>): Optimization[] {
  if (ids.size < 2) return []
  let start: string | undefined
  const next = new Map<string, string>()
  for (const key of ids.keys()) {
    const after = fields(group[key]).runAfter
    if (after !== undefined && !isRecord(after)) return []
    const links = Object.entries(after ?? {})
    if (!links.length) {
      if (start !== undefined) return []
      start = key
      continue
    }
    const [before, states] = links[0]
    if (links.length !== 1 || !ids.has(before) || next.has(before)) return []
    if (!Array.isArray(states) || states.length !== 1 || states[0] !== 'Succeeded') return []
    next.set(before, key)
  }

  const order: string[] = []
  for (let key = start; key !== undefined; key = next.get(key)) order.push(key)
  if (order.length !== ids.size) return [] // Cycle ou bloc incomplet.

  // Ne pas encourager deux lectures redondantes de la même source.
  const sources = order.map((key) => heavyRead(fields(group[key])))
  const counts = new Map<string, number>()
  for (const source of sources) if (source) counts.set(source, (counts.get(source) ?? 0) + 1)
  const result: Optimization[] = []
  let stepIds: string[] = []
  for (let i = 0; i <= order.length; i++) {
    const source = sources[i]
    if (source && counts.get(source) === 1) {
      stepIds.push(ids.get(order[i])!)
      continue
    }
    if (stepIds.length > 1)
      result.push({
        kind: 'parallel',
        stepIds,
        detail:
          'Ces lectures successives visent des sources distinctes avec une limite ou une pagination d’au moins 500 lignes. Aucune dépendance de données n’a été repérée.',
        recommendation:
          'Mesurez les durées. Si chaque lecture peut démarrer même si une autre échoue, testez des branches parallèles. Attendez leur réussite et vérifiez les limites des connecteurs.',
      })
    stepIds = []
  }
  return result
}
