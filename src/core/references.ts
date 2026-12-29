import { fields, str, safeLabel, type Fields } from './labels'
import type { Step } from './model'

// Conserver uniquement les noms statiques, jamais les valeurs des paramètres ou une URL.
function literal(value: unknown) {
  const name = str(value).trim()
  if (!name || name.length > 200 || !/^[\p{L}\p{M}\p{N}_ .'()-]+$/u.test(name)) return ''
  const clean = safeLabel(name, 'source')
  return clean === '[masqué]' ? '' : clean
}

export function references(
  step: Step,
  action: Fields,
  reads: Map<Step, { step: string; column: string }[]>,
) {
  const inputs = fields(action.inputs)
  const params = fields(inputs.parameters)
  const connector = step.connector || ''
  const kind = /sharepoint/i.test(connector)
    ? 'SharePoint'
    : /dataverse|commondataservice|dynamicscrm/i.test(connector)
      ? 'Dataverse'
      : undefined
  const table = literal(
    kind === 'SharePoint'
      ? params.table
      : (params.entityName ?? params['subscriptionRequest/entityname']),
  )
  if (kind && table) {
    const cols = new Set<string>()
    function add(key: string) {
      const field = literal(key)
      if (field && cols.size < 500) cols.add(field)
    }
    for (const [key, value] of Object.entries(params)) {
      if (/^(item|body)\//i.test(key)) add(key.split('/')[1].split('@')[0])
      if (/^(\$?select|subscriptionRequest\/filteringattributes)$/i.test(key)) {
        for (const field of str(value).split(',')) add(field)
      }
      if (/^\$?(filter|orderby)$/i.test(key)) {
        const expression = str(value).replace(/'(?:''|[^'])*'/g, ' ')
        if (!expression.includes('@'))
          for (const [_, field] of expression.matchAll(
            /\b([\w]+)\s+(?:eq|ne|ge|gt|le|lt|asc|desc|in)\b/gi,
          ))
            add(field)
      }
    }
    const op = step.operation || ''
    const mode = /delete|remove/i.test(op)
      ? 'Suppression'
      : /create|update|patch|post|upsert|add/i.test(op) && !step.trigger
        ? 'Écriture'
        : 'Lecture'
    step.table = { name: table, kind, mode, columns: [...cols] }
  }
  const child = literal(fields(inputs.host).workflowReferenceName)
  if (child && /^workflow$/i.test(step.type)) step.child = child
  const variables = new Set<string>()
  function visit(v: unknown, depth = 0) {
    if (depth > 32 || variables.size >= 100) return
    if (typeof v === 'string' && v.includes('@')) {
      if (v.startsWith('@') || v.includes('@{')) {
        for (const [, name, field] of v.matchAll(
          /\b(?:body|outputs)\(\s*'([^']{1,200})'\s*\)\??\['(?:body\/)?([\w]{1,200})'\]/gi,
        )) {
          const column = literal(field)
          if (!column || /^(body|value|headers|statusCode)$/i.test(column)) continue
          const list = reads.get(step) ?? []
          if (list.length >= 500) break
          list.push({ step: safeLabel(name), column })
          reads.set(step, list)
        }
      }
      for (const [, key] of v.matchAll(/\bparameters\(\s*'([^']{1,200})'\s*\)/gi)) {
        const name = literal(/\(([\w]+)\)$/.exec(key)?.[1] ?? key)
        if (name && !key.startsWith('$')) variables.add(name)
        if (variables.size >= 100) break
      }
    } else if (v && typeof v === 'object') for (const item of Object.values(v)) visit(item, depth + 1)
  }
  visit(action.inputs)
  visit(action.expression)
  if (variables.size) step.variables = [...variables]
}

// Une étape peut consulter une colonne renvoyée par une étape antérieure.
export function resolveReads(steps: Step[], reads: Map<Step, { step: string; column: string }[]>) {
  const sources = new Map<string, Step | null>()
  for (const s of steps) sources.set(s.name, sources.has(s.name) ? null : s)
  for (const [consumer, refs] of reads) {
    for (const ref of refs) {
      const source = sources.get(ref.step)
      if (!source?.table) continue
      consumer.reads ??= []
      consumer.reads.push({ stepId: source.id, column: ref.column })
    }
  }
}
