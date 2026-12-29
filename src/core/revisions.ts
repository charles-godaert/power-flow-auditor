import { fields, isRecord, safeLabel, sensitiveKey, type Fields } from './labels'

// Empreintes locales de comparaison uniquement, hors des rapports et des exports.
// Normaliser l'ordre des clés pour ignorer les reformattages JSON.
export type FieldRevision = { name: string; stamp: string; preview?: string }
export type Revisions = Record<string, FieldRevision[]>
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

const names: Record<string, string> = {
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
    result.push({ name: parts.join(' · '), stamp: revision(value), preview: settingPreview(key, value) })
  }
  for (const [key, value] of Object.entries(action)) {
    // Les branches et leurs actions sont comparées séparément.
    if (['actions', 'else', 'cases', 'default', 'runAfter', 'type', 'metadata'].includes(key)) continue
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
  return result
}
