import { siteKey } from './revisions'
import { fields, str, safeLabel, type Fields } from './labels'
import type { Step } from './model'

// Conserver uniquement les noms statiques, jamais les valeurs des paramètres ou une URL.
function literal(value: unknown) {
  const name = str(value).trim()
  if (!name || name.length > 200 || !/^[\p{L}\p{M}\p{N}_ .'()-]+$/u.test(name)) return ''
  const clean = safeLabel(name, 'source')
  return clean === '[masqué]' ? '' : clean
}

export type ColumnRead = { step: string; column: string; fromLoop?: boolean }

// Les appels dans une chaîne littérale, dans du texte libre ou après @@ ne sont
// pas exécutés. Ne conserver que les libellés de cibles statiques.
function actionNames(text: string, names: Set<string>) {
  const start = /@@|@\{|^@(?=[a-z]\w*\s*\()/gi
  const token =
    /'(?:''|[^'])*(?:'|$)|\}|\b(?:body|outputs|actions|items|result|iterationIndexes)\s*\(\s*'((?:''|[^']){1,200})'\s*\)/gi
  let marker
  while (names.size < 100 && (marker = start.exec(text))) {
    if (marker[0] === '@@') continue
    token.lastIndex = start.lastIndex
    let match
    while ((match = token.exec(text))) {
      if (match[0] === '}') break
      if (match[1]) {
        const label = literal(match[1].replaceAll("''", "'"))
        if (label && label.length <= 120) names.add(label)
        if (names.size >= 100) return
      }
    }
    if (!match || marker[0] === '@') break
    start.lastIndex = token.lastIndex
  }
}

export function references(
  step: Step,
  action: Fields,
  reads: Map<Step, ColumnRead[]>,
  loops: Map<string, string>,
  names?: Set<string>,
) {
  if (/^foreach$/i.test(step.type)) {
    const loop = /^@\{?(?:outputs|body)\(\s*'([^']{1,200})'\s*\)/i.exec(str(action.foreach))
    if (loop) loops.set(step.id, safeLabel(loop[1]))
  }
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
    const mode = step.trigger
      ? 'Surveillance'
      : /delete|remove/i.test(op)
        ? 'Suppression'
        : /create|update|patch|post|upsert|add/i.test(op)
          ? 'Écriture'
          : 'Lecture'
    step.table = {
      site: kind === 'SharePoint' ? siteKey(params.dataset) : undefined,
      name: table,
      kind,
      mode,
      columns: [...cols],
    }
  }
  const child = literal(fields(inputs.host).workflowReferenceName)
  if (child && /^workflow$/i.test(step.type)) step.child = child
  const variables = new Set<string>()
  function visit(v: unknown, depth = 0) {
    if (depth > 32) return
    if (typeof v === 'string' && v.includes('@')) {
      if (v.startsWith('@') || v.includes('@{')) {
        if (names) actionNames(v, names)
        for (const [, loop, field] of v.matchAll(
          /\b(?:items\(\s*'([^']{1,200})'\s*\)|item\(\))\??\['([\w]{1,200})'\]/gi,
        )) {
          const list = reads.get(step) ?? []
          if (list.length >= 500) break
          const column = literal(field)
          if (column) {
            list.push({ step: loop ? safeLabel(loop) : '', column, fromLoop: true })
            reads.set(step, list)
          }
        }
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
        if (variables.size >= 100) break
        const name = literal(/\(([\w]+)\)$/.exec(key)?.[1] ?? key)
        if (name && !key.startsWith('$')) variables.add(name)
      }
    } else if (v && typeof v === 'object') for (const item of Object.values(v)) visit(item, depth + 1)
  }
  visit(action.inputs)
  visit(action.expression)
  visit(action.foreach)
  if (variables.size) step.variables = [...variables]
}

// Une étape peut consulter une colonne renvoyée par une étape antérieure.
export function resolveReads(steps: Step[], reads: Map<Step, ColumnRead[]>, loops: Map<string, string>) {
  const sources = new Map<string, Step | null>()
  for (const s of steps) sources.set(s.name, sources.has(s.name) ? null : s)
  const byId = new Map(steps.map((s) => [s.id, s]))
  for (const [consumer, refs] of reads) {
    for (const ref of refs) {
      let key = ref.step
      if (ref.fromLoop) {
        const name = key
        let parent = byId.get(consumer.parentId ?? '')
        while (parent && (name ? parent.name !== name : !/^foreach$/i.test(parent.type)))
          parent = byId.get(parent.parentId ?? '')
        if (!parent || !loops.has(parent.id)) continue
        key = loops.get(parent.id)!
      }
      const source = sources.get(key)
      if (!source?.table) continue
      consumer.reads ??= []
      consumer.reads.push({ stepId: source.id, column: ref.column })
    }
  }
}
