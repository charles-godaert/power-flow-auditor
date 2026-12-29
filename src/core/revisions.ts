import type { CanvasApp } from './model'
import { fields, isRecord, safeLabel, sensitiveKey, type Fields } from './labels'
import type { DelegationRisk } from './delegation'

// Empreintes locales de comparaison uniquement, hors des rapports et des exports.
// Normaliser l'ordre des clés pour ignorer les reformattages JSON.
export type FieldRevision = {
  name: string
  stamp: string
  preview?: string
  literals?: string[]
  names?: string[]
  assignments?: string[]
  contexts?: { page: string; name: string }[]
  unresolved?: string[]
  missingActions?: { stepId: string; name: string }[]
  reuse?: { stamp: string; local: boolean }
  delegation?: DelegationRisk[]
}
// Les valeurs ne sortent pas du worker. Seule leur nature sert à la revue de migration.
export function literalKinds(value: unknown) {
  const types = new Set<string>()
  function scan(v: unknown, key: string, depth: number) {
    if (depth > 32 || !v) return
    if (typeof v === 'object') {
      for (const [k, item] of Object.entries(v)) scan(item, k, depth + 1)
      return
    }
    if (typeof v !== 'string') return
    if (/https?:\/\//i.test(v)) types.add('URL')
    if (v.includes('@') && /[\w.+-]{1,120}@[\w.-]{1,250}\.[a-z]{2,}/i.test(v))
      types.add('Adresse e-mail')
    if (/\b[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}\b/i.test(v)) types.add('Identifiant GUID')
    if (
      /^(table|dataset|siteAddress|environment|subscriptionId|tenantId|listId|resourceGroupName)$/i.test(
        key,
      ) &&
      !v.includes('@')
    )
      types.add('Paramètre fixe · ' + key)
    if (sensitiveKey(key) && !v.startsWith('@')) types.add('Valeur sensible possible')
  }
  scan(value, '', 0)
  return [...types]
}
export type Revisions = Record<string, FieldRevision[]>

// Les libellés nettoyés n’incluent pas le séparateur de portée.
export const contextKey = (page: string, name: string) => page + '\0' + name.toLowerCase()

// Les propriétés des écrans et de leurs contrôles ont les mêmes clés dans tous les parcours.
export function* appFields(app: CanvasApp, revisions: Revisions) {
  for (const [i, page] of app.pages.entries())
    for (const [j, control] of [{ name: '', type: page.kind }, ...page.controls].entries()) {
      const key = app.id + '/' + i + '/' + (j ? j - 1 : 'root')
      for (const field of revisions[key] ?? [])
        yield {
          field,
          page,
          control,
          location: { page: page.name, control: control.name, property: field.name },
        }
    }
}

export function revision(value: unknown) {
  const text = JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v,
  )
  let a = 2166136261,
    b = 5381
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 16777619)
    b = Math.imul(b, 33) ^ text.charCodeAt(i)
  }
  return text.length + '/' + a + '/' + b
}

// Les conditions des actions If sont souvent des arbres and/or imbriqués.
// Décrire les opérateurs sans révéler les valeurs testées.
function condition(value: unknown, depth = 0): string | undefined {
  if (!isRecord(value) || depth > 3) return
  const [op] = Object.keys(value)
  if (
    !/^(and|or|not|equals|contains|greater|less|greaterOrEquals|lessOrEquals|startsWith|endsWith)$/.test(
      op,
    )
  )
    return
  const args = value[op]
  if (!Array.isArray(args) || args.length > 6) return op + '(…)'
  return op + '(' + args.map((arg) => condition(arg, depth + 1) ?? '…').join(', ') + ')'
}

// Seuls les réglages techniques reconnus sont lisibles dans le comparatif.
function settingPreview(key: string, value: unknown) {
  if (sensitiveKey(key)) return
  if (key === 'expression' && isRecord(value)) return condition(value)?.slice(0, 200)
  const text = String(typeof value === 'object' ? '' : value)
  if (
    /^(interval|count|repetitions|runs|minimumItemCount|\$?top|\$?skip|statusCode)$/i.test(key) &&
    /^\d{1,8}$/.test(text)
  )
    return text
  if (key === 'frequency' && /^(Second|Minute|Hour|Day|Week|Month|Year)$/i.test(text)) return text
  if (key === 'method' && /^(GET|HEAD|PUT|POST|DELETE|PATCH|OPTIONS)$/i.test(text)) return text
  if (key === 'type' && /^(none|fixed|exponential|default)$/i.test(text)) return text
  if (typeof value === 'boolean') return value ? 'Oui' : 'Non'
  if (typeof value === 'string') {
    const fn = /^@\{?([a-z][a-z0-9]{0,40})\(/i.exec(value)?.[1]
    if (fn) return safeLabel(fn) + '(…)'
  }
}

export function siteKey(raw: unknown) {
  if (typeof raw !== 'string' || !raw.trim() || raw.startsWith('@')) return
  return revision(raw.trim().replace(/\/+$/, '').toLowerCase())
}
const units: Record<string, string> = {
  Second: 'seconde',
  Minute: 'minute',
  Hour: 'heure',
  Day: 'jour',
  Week: 'semaine',
  Month: 'mois',
  Year: 'an',
}
const names: Record<string, string> = {
  metadata: 'Métadonnées',
  recurrence: 'Récurrence',
  frequency: 'Fréquence',
  interval: 'Intervalle',
  retryPolicy: 'Nouvelle tentative',
  method: 'Méthode HTTP',
  expression: 'Condition',
  foreach: 'Boucle',
  runtimeConfiguration: 'Exécution',
  parameters: 'Paramètres',
  inputs: 'Entrée',
  body: 'Corps',
  headers: 'En-têtes',
  conditions: 'Conditions',
  $top: 'Limite de lignes',
  $filter: 'Filtre',
  $select: 'Sélection',
  concurrency: 'Parallélisme',
  paginationPolicy: 'Pagination',
  minimumItemCount: 'Seuil',
  limit: 'Limite',
  timeout: 'Délai',
}
export function stepRevisions(action: Fields) {
  const result: FieldRevision[] = []
  function append(path: string[], key: string, value: unknown) {
    const label = Object.hasOwn(names, key) ? names[key] : safeLabel(key)
    const parts = [...path, label]
    if (
      isRecord(value) &&
      path.length < 4 &&
      /^(parameters|recurrence|runtimeConfiguration|retryPolicy|paginationPolicy|concurrency|limit)$/.test(
        key,
      )
    ) {
      const entries = Object.entries(value)
      if (entries.length > 0 && entries.length <= 100) {
        for (const [name, v] of entries) append(parts, name, v)
        return
      }
    }
    let preview = settingPreview(key, value)
    const frequency = fields(action.recurrence).frequency
    if (
      key === 'interval' &&
      path[0] === 'Récurrence' &&
      preview &&
      typeof frequency === 'string' &&
      Object.hasOwn(units, frequency)
    ) {
      const unit = units[frequency]
      preview += ' ' + unit + (Number(value) > 1 && unit !== 'mois' ? 's' : '')
    }
    result.push({ name: parts.join(' · '), stamp: revision(value), preview })
  }
  for (const [key, value] of Object.entries(action)) {
    if (key === 'cases')
      for (const [branch, body] of Object.entries(fields(value))) {
        append(['Cas'], branch, fields(body).case ?? null)
      }
    // Les branches et leurs actions sont comparées séparément.
    if (['actions', 'else', 'cases', 'default', 'runAfter', 'type'].includes(key)) continue
    if (key === 'inputs' && isRecord(value) && Object.keys(value).length <= 100) {
      for (const [name, v] of Object.entries(value)) {
        if (name === 'host') {
          const host = fields(v)
          const connection = host.connectionReferenceName ?? host.connectionName
          if (connection !== undefined) append([], 'Connexion', connection)
          continue
        }
        append([], name, v)
      }
    } else append([], key, value)
  }
  const literals = literalKinds([action.inputs, action.expression, action.foreach])
  if (literals.length && result.length) result[0].literals = literals
  return result
}
