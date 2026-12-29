import { fileLabel } from './solutionName'
import { dataGroups } from './dataverse'
import { originLabels } from './columns'
import type { Audit, Finding, Step } from './model'
import type { FieldRevision, Revisions } from './revisions'
import type { Destination } from './explore'

export interface Snapshot {
  filename?: string
  audit: Audit
  revisions: Revisions
}
type Part = {
  name: string
  type: string
  summary: string
  fields?: Record<string, string | undefined>
  settings?: FieldRevision[]
  target?: Destination
}
type Item = {
  kind: 'Application' | 'Flux' | 'Données' | 'Variable'
  name: string
  target: Destination
  score?: number
  findings: Finding[]
  revision?: string
  parts: Map<string, Part>
}
export type Detail = {
  name: string
  field: string
  before?: string
  after?: string
  masked?: boolean
  technical?: boolean
  target?: Destination
}
export type Change = {
  status: 'Ajout' | 'Retrait' | 'Modification'
  name: string
  kind: Item['kind']
  target?: Destination
  score?: string
  details: Detail[]
  added: Finding[]
  removed: Finding[]
}

const list = (values?: string[]) => (values?.length ? [...values].sort().join(', ') : undefined)
const yesNo = (flag?: boolean) => (flag ? 'Oui' : 'Non')

// Deux fichiers individuels peuvent porter des noms de version différents.
function standalone({ audit, filename = '' }: Snapshot) {
  if (/\.json$/i.test(filename) && audit.flows.length === 1) return 'Flux'
  if (/\.zip$/i.test(filename) && audit.apps?.length === 1 && audit.apps[0].name === fileLabel(filename))
    return 'Application'
  if (/\.(msapp|pa\.yaml)$/i.test(filename) && audit.apps?.length === 1) return 'Application'
}

function items({ audit, revisions }: Snapshot, single?: Item['kind']) {
  const result = new Map<string, Item>()
  const counters = new Map<string, number>()
  function add(item: Item, identity = item.name) {
    const key = item.kind + '/' + (single === item.kind ? '' : identity.toLowerCase())
    const n = counters.get(key) ?? 0
    counters.set(key, n + 1)
    result.set(key + '/' + n, item)
  }
  for (const a of audit.apps ?? []) {
    const parts = new Map<string, Part>()
    for (const [i, p] of a.pages.entries()) {
      const prefix = a.id + '/' + i + '/'
      const target: Destination = {
        scope: 'apps',
        id: a.id,
        location: { page: p.name, control: '', property: '' },
      }
      parts.set(p.name, {
        name: p.name,
        type: p.kind,
        summary: p.kind,
        fields: { Type: p.kind, Navigation: list(p.destinations) },
        settings: revisions[prefix + 'root'],
        target,
      })
      for (const [j, c] of p.controls.entries()) {
        const name = p.name + ' › ' + c.name
        parts.set(name, {
          name,
          type: 'Contrôle',
          summary: c.type,
          fields: { Type: c.type },
          settings: revisions[prefix + j],
          target: { ...target, location: { page: p.name, control: c.name, property: '' } },
        })
      }
    }
    for (const collection of a.collections) {
      const columns = list(collection.columns.map((c) => c.logicalName))
      parts.set('collection/' + collection.name, {
        name: collection.name,
        type: 'Collection',
        summary: columns || 'Collection',
        fields: { Colonnes: columns },
      })
    }
    add({
      kind: 'Application',
      name: a.name,
      target: { scope: 'apps', id: a.id },
      score: a.score,
      findings: a.findings,
      parts,
    })
  }
  for (const f of audit.flows) {
    const paths = new Map<string, string>()
    const parts = new Map<string, Part>()
    for (const s of f.steps)
      paths.set(
        s.id,
        [s.parentId && paths.get(s.parentId), s.branch, s.name].filter(Boolean).join(' › '),
      )
    function after(step: Step) {
      return list(step.after.map((ref) => paths.get(ref.id) + ' (' + list(ref.statuses) + ')'))
    }
    for (const s of f.steps) {
      const name = paths.get(s.id)!
      const type = s.trigger ? 'Déclencheur' : 'Action'
      const settings = revisions[f.id + '/' + s.id]?.filter(
        (field) => !s.table || !/^Paramètres · (entityName|table)$/i.test(field.name),
      )
      parts.set(type + '/' + name, {
        name,
        type,
        summary: [s.connector, s.operation || s.type, s.table?.name].filter(Boolean).join(' · '),
        fields: {
          Type: s.type,
          Connecteur: s.connector,
          Opération: s.operation,
          Source: s.table?.name,
          Accès: s.table?.mode,
          Colonnes: list(s.table?.columns),
          Après: after(s),
          'Flux enfant': s.child,
          Variables: list(s.variables),
        },
        settings,
        target: { scope: 'flows', id: f.id, stepId: s.id },
      })
    }
    const [definition, ...settings] = revisions[f.id] ?? []
    if (settings.length)
      parts.set('parameters', {
        name: f.name,
        type: 'Paramètres',
        summary: 'Paramètres du flux',
        settings,
      })
    add(
      {
        kind: 'Flux',
        name: f.name,
        target: { scope: 'flows', id: f.id },
        score: f.score,
        findings: f.findings,
        revision: definition?.stamp,
        parts,
      },
      f.reference || f.name,
    )
  }
  for (const group of dataGroups(audit))
    for (const [index, s] of group.sources.entries()) {
      const target: Destination = { scope: 'data', id: group.id, index }
      const parts = new Map<string, Part>()
      const settings = revisions[group.id + '/source/' + index]
      if (settings)
        parts.set('/binding', { type: 'Connexion', summary: s.kind, name: s.name, settings, target })
      for (const c of s.columns) {
        const name = c.logicalName === c.name ? c.name : c.name + ' · ' + c.logicalName
        parts.set(c.logicalName.toLowerCase(), {
          name,
          type: 'Colonne',
          summary: [
            c.type,
            c.required && 'Obligatoire',
            c.primary && 'Clé',
            c.target && 'Vers ' + c.target,
          ]
            .filter(Boolean)
            .join(' · '),
          fields: {
            Libellé: c.name,
            Type: c.type,
            Obligatoire: yesNo(c.required),
            Clé: yesNo(c.primary),
            Relation: c.target,
            Origine: originLabels[c.origin],
            Définition: c.inferred ? 'Déduite' : 'Déclarée',
          },
          target: { ...target, column: c.logicalName },
        })
      }
      add(
        { kind: 'Données', name: s.name, target, findings: s.findings, parts },
        [single === 'Application' ? group.id : group.name, s.kind, s.logicalName || s.name].join('/'),
      )
    }
  for (const name of audit.variables ?? []) {
    const id = 'variable/' + name.toLowerCase()
    add({
      kind: 'Variable',
      name,
      target: { scope: 'map', id: 'param/' + name.toLowerCase() },
      findings: [],
      parts: new Map([
        [id, { name, type: 'Variable', summary: 'Variable d’environnement', settings: revisions[id] }],
      ]),
    })
  }
  return result
}

function difference(a: Finding[], b: Finding[]) {
  const key = (f: Finding) => JSON.stringify([f.rule, f.path])
  const counts = new Map<string, number>()
  for (const f of b) counts.set(key(f), (counts.get(key(f)) ?? 0) + 1)
  return a.filter((f) => {
    const n = counts.get(key(f)) ?? 0
    if (!n) return true
    counts.set(key(f), n - 1)
    return false
  })
}

// Une ligne par propriété modifiée. Les empreintes servent seulement à détecter
// les différences et ne sont jamais présentées comme des valeurs.
function describe(left: Part | undefined, right: Part | undefined, details: Detail[]) {
  const part = right ?? left!
  const base = { name: part.name, target: right?.target }
  if (!left || !right) {
    details.push({ ...base, field: part.type, before: left?.summary, after: right?.summary })
    return
  }
  for (const field of new Set([...Object.keys(left.fields ?? {}), ...Object.keys(right.fields ?? {})])) {
    const before = left.fields?.[field],
      after = right.fields?.[field]
    if (before !== after)
      details.push({
        ...base,
        field,
        before,
        after,
        technical: field === 'Origine' || field === 'Définition',
      })
  }
  if (!left.settings && !right.settings) return
  const old = new Map(left.settings?.map((s) => [s.name, s]))
  const current = new Map(right.settings?.map((s) => [s.name, s]))
  for (const field of new Set([...current.keys(), ...old.keys()])) {
    const a = old.get(field),
      b = current.get(field)
    if (a?.stamp === b?.stamp) continue
    const target = right.target
    const location =
      target?.scope === 'apps' && target.location && b
        ? { ...target, location: { ...target.location, property: field } }
        : target
    details.push({
      ...base,
      field,
      target: location,
      before: a ? a.preview || 'Valeur masquée' : undefined,
      after: b ? b.preview || 'Valeur masquée' : undefined,
      technical: field === 'Métadonnées',
      masked: !!a && !!b && a.preview === b.preview,
    })
  }
}
export function compare(before: Snapshot, after: Snapshot) {
  const single = standalone(before) === standalone(after) ? standalone(before) : undefined
  const previous = items(before, single),
    current = items(after, single)
  const changes: Change[] = []
  for (const key of new Set([...current.keys(), ...previous.keys()])) {
    const left = previous.get(key),
      right = current.get(key)
    const item = right ?? left!
    const added = difference(right?.findings ?? [], left?.findings ?? [])
    const removed = difference(left?.findings ?? [], right?.findings ?? [])
    const details: Detail[] = []
    const fileNamesOnly =
      single === item.kind &&
      left?.name === fileLabel(before.filename || '') &&
      right?.name === fileLabel(after.filename || '')
    if (left && right && !fileNamesOnly && left.name !== right.name)
      details.push({ name: right.name, field: 'Nom', before: left.name, after: right.name })
    for (const part of new Set([...(right?.parts.keys() ?? []), ...(left?.parts.keys() ?? [])])) {
      describe(left?.parts.get(part), right?.parts.get(part), details)
    }
    if (left && right) {
      if (!details.length && left.revision !== right.revision)
        details.push({ name: item.name, field: 'Définition du flux', masked: true })
      if (!details.length && !added.length && !removed.length && left.score === right.score) continue
    }
    changes.push({
      kind: item.kind,
      name: item.name,
      target: right?.target,
      status: !left ? 'Ajout' : !right ? 'Retrait' : 'Modification',
      score:
        left && right && left.score !== right.score
          ? left.score + ' → ' + right.score + ' / 100'
          : undefined,
      details,
      added,
      removed,
    })
  }
  return changes
}
