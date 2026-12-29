import { fields, str, type Fields } from './labels'
import type { Optimization, Step } from './model'

// Les valeurs servent seulement au rapprochement dans le worker. Les pistes
// exportées ne contiennent que des identifiants locaux et des textes fixes.
function* strings(value: unknown, depth = 0): Generator<string> {
  if (typeof value === 'string') yield value
  else if (value && typeof value === 'object' && depth < 82)
    for (const child of Object.values(value)) yield* strings(child, depth + 1)
}

function supported(step: Step) {
  if (step.trigger || step.invalidAfter || !step.table || !/^(?:open)?apiconnection$/i.test(step.type))
    return false
  const connector = step.connector ?? ''
  return step.table.kind === 'SharePoint'
    ? /^sharepointonline$/i.test(connector)
    : /^(commondataservice(?:forapps)?|dataverse)$/i.test(connector)
}

function parameters(action: Fields) {
  const inputs = fields(action.inputs)
  return fields(inputs.parameters ?? inputs.queries)
}

function configured(params: Fields, key: RegExp) {
  return Object.entries(params).some(
    ([k, v]) => key.test(k) && v != null && (typeof v !== 'string' || !!v.trim()),
  )
}

const list = /^(getitems|getfileitems|listrows|listrecords|listrecordswithorganization)$/i
const single = /^(getitem|getrow|getrecord|getitemwithorganization)$/i
const rowArray =
  /^@(?:body\('[^']+'\)\??\['value'\]|outputs\('[^']+'\)\??(?:\['body\/value'\]|\['body'\]\??\['value'\]))$/i
const directField = /^@item\(\)\??\['(\w{1,200})'\]$/i
const simpleCondition =
  /^@(equals|greater|greaterorequals|less|lessorequals|startswith)\(\s*item\(\)\??\['\w+'\]\s*,\s*(?:true|false|-?\d+(?:\.\d+)?|'(?:''|[^'])*'|triggerBody\(\)\??\['\w+'\])\s*\)$/i

type Uses = { count: number; consumer?: Step; reads: string[] }

function readAdvice(
  step: Step,
  uses: Uses,
  actions: Map<string, Fields>,
  children: Map<string, Step[]>,
): Optimization | undefined {
  if (step.table?.mode !== 'Lecture' || !step.operation) return
  const read = actions.get(step.id)!
  const params = parameters(read)
  if (configured(params, /^(fetchxml|\$?(expand|apply))$/i)) return
  const used = new Set(uses.reads)
  const stepIds = [step.id]
  if (list.test(step.operation)) {
    // Réduire les lignes d'une lecture partagée peut priver une autre branche de données.
    const consumer = uses.consumer
    if (uses.count !== 1 || !consumer || consumer.invalidAfter) return
    const action = actions.get(consumer.id)!
    const inputs = fields(action.inputs)
    const type = consumer.type.toLowerCase()
    const from = str(type === 'foreach' ? action.foreach : inputs.from)
    if (!rowArray.test(from) || !from.includes("'" + step.name + "'")) return
    stepIds.push(consumer.id)
    if (type === 'query' || type === 'filterarray') {
      // Un filtre placé avant un plafond de lignes peut changer le résultat.
      if (
        fields(read.runtimeConfiguration).paginationPolicy !== undefined ||
        !simpleCondition.test(str(inputs.where)) ||
        configured(params, /^(\$?(filter|top|topcount|skip|countlimit)|filterquery)$/i)
      )
        return
      return {
        kind: 'filter',
        stepIds,
        detail:
          'Le flux récupère une liste puis filtre ses lignes localement. Aucun autre usage direct de cette lecture n’a été repéré.',
        recommendation:
          'Essayez le filtre OData de la lecture. Comparez les résultats, notamment la casse, les valeurs vides et la pagination.',
      }
    }
    if (type === 'select') {
      for (const value of strings(inputs.select)) {
        const column = directField.exec(value)?.[1]
        if (!column) return
        used.add(column.toLowerCase())
      }
    } else if (type === 'foreach') {
      for (const child of children.get(consumer.id) ?? []) {
        if (children.has(child.id) || /^(select|query|filterarray)$/i.test(child.type)) return
        const options = actions.get(child.id)!
        for (const value of strings([options.inputs, options.expression])) {
          // Un élément transmis en entier ou un accès dynamique empêche de conclure.
          if (/\bitems?\s+\(|\bitems?\([^)]*\)(?!\??\['\w+'\])/i.test(value)) return
        }
      }
    } else return
  } else {
    if (!single.test(step.operation) || uses.count !== uses.reads.length) return
    if (uses.count === 1 && uses.consumer) stepIds.push(uses.consumer.id)
  }

  if (!used.size || configured(params, /^(view|viewid|limitcolumnsbyview)$/i)) return
  const select = Object.entries(params).find(([key]) => /^\$?select$/i.test(key))?.[1]
  if (select != null && typeof select !== 'string') return
  const columns = str(select).trim()
  if (columns.length > 65536) return
  const restricted = columns && columns !== '*'
  let requestedCount = 0
  if (restricted) {
    const names = columns.split(',').map((s) => s.trim().toLowerCase())
    if (names.some((s) => !/^\w+$/.test(s))) return
    const requested = new Set(names)
    requestedCount = requested.size
    // Une légère marge peut correspondre aux clés ou à des usages non visibles.
    if (
      requested.size - used.size < 3 ||
      used.size * 2 > requested.size ||
      [...used].some((c) => !requested.has(c))
    )
      return
  } else if (used.size > 3) return

  return {
    kind: 'columns',
    stepIds,
    detail: restricted
      ? 'Sur ' +
        requestedCount +
        ' colonnes demandées, ' +
        (requestedCount - used.size) +
        ' n’ont aucun usage direct repéré dans le flux.'
      : 'La lecture ne limite pas les colonnes. ' +
        (used.size === 1
          ? 'Un seul champ est lu explicitement.'
          : used.size + ' champs sont lus explicitement.'),
    recommendation:
      step.table.kind === 'SharePoint'
        ? 'Essayez une vue SharePoint limitée aux colonnes nécessaires. Vérifiez les champs utilisés dynamiquement.'
        : 'Dans « Sélectionner des colonnes », gardez les champs utiles après vérification des clés et des accès dynamiques.',
  }
}

// Une projection simple doit produire une valeur par élément, sans autre effet.
function projection(loop: Step, child: Step, action: Fields) {
  if (!/^appendtoarrayvariable$/i.test(child.type)) return false
  const inputs = fields(action.inputs)
  if (!str(inputs.name)) return false
  let mapped = false
  for (const text of strings(inputs.value)) {
    if (!text.includes('@')) continue
    const reference = /^@(?:item\(\)|items\('([^']+)'\))\??\['\w+'\]$/i.exec(text)
    if (!reference || (reference[1] && reference[1] !== loop.name)) return false
    mapped = true
  }
  return mapped
}

function writeTarget(step: Step, action: Fields) {
  if (step.table?.mode !== 'Écriture') return
  const op = step.operation ?? ''
  const sharepoint = step.table.kind === 'SharePoint'
  if (!(sharepoint ? /^(post|patch)item$/i : /^(create|update)record$/i).test(op)) return
  const inputs = fields(action.inputs)
  const host = fields(inputs.host)
  const params = parameters(action)
  if (sharepoint && !step.table.site) return
  if ([params.dataset, params.organization].some((v) => str(v).includes('@'))) return
  const key = JSON.stringify([
    step.connector,
    op,
    step.table.name,
    step.table.site,
    host.connection,
    host.connectionReferenceName,
    host.connectionName,
    params.organization,
  ])
  const id = sharepoint ? params.id : params.recordId
  if (id != null && typeof id !== 'number' && typeof id !== 'string') return
  if (/^(patch|update)/i.test(op) && !/^[\w-]+$/.test(String(id ?? ''))) return
  return { key, row: id == null ? '' : String(id).toLowerCase() }
}

export function flowOptimizations(steps: Step[], actions: Map<string, Fields>): Optimization[] {
  const result: Optimization[] = []
  const byName = new Map<string, Step | null>()
  const byId = new Map(steps.map((s) => [s.id, s]))
  const children = new Map<string, Step[]>()
  const following = new Map<string, Step[]>()
  const uses = new Map<string, Uses>()
  const writes = new Map<string, { key: string; row: string }>()
  const arrays = new Map<string, number>()
  function arrayWriter(name: unknown) {
    const key = str(name).toLowerCase()
    arrays.set(key, (arrays.get(key) ?? 0) + 1)
  }
  function append(map: Map<string, Step[]>, key: string, value: Step) {
    const group = map.get(key) ?? []
    group.push(value)
    map.set(key, group)
  }

  for (const s of steps) {
    const key = s.name.toLowerCase()
    byName.set(
      key,
      byName.has(key) || key.length >= 120 || key === '[masqué]' || key === 'sans nom' ? null : s,
    )
    uses.set(s.id, { count: 0, reads: [] })
    if (s.parentId) append(children, s.parentId, s)
    for (const edge of s.after) append(following, edge.id, s)
  }
  for (const s of steps) {
    const action = actions.get(s.id)
    if (!action) return []
    for (const read of s.reads ?? []) uses.get(read.stepId)?.reads.push(read.column.toLowerCase())
    for (const text of strings([action.inputs, action.expression, action.foreach, action.conditions])) {
      if (!/^@(?!@)/.test(text) && !text.includes('@{')) continue
      for (const match of text.matchAll(
        /\b(?:body|outputs|actions|result)\s*\(\s*'((?:[^']|''){1,240})'\s*\)/gi,
      )) {
        const source = byName.get(match[1].replaceAll("''", "'").toLowerCase())
        if (!source) continue
        const usage = uses.get(source.id)!
        usage.count++
        usage.consumer = s
      }
    }
    if (/^(appendtoarrayvariable|setvariable)$/i.test(s.type)) arrayWriter(fields(action.inputs).name)
    const variables = fields(action.inputs).variables
    if (/^initializevariable$/i.test(s.type) && Array.isArray(variables)) {
      for (const raw of variables) {
        const { name, value } = fields(raw)
        if (value != null && (!Array.isArray(value) || value.length)) arrayWriter(name)
      }
    }
    const target = supported(s) && byName.get(s.name.toLowerCase()) === s && writeTarget(s, action)
    if (target) writes.set(s.id, target)
  }

  const next = new Map<string, string>()
  const incoming = new Set<string>()
  for (const s of steps) {
    const usage = uses.get(s.id)!
    if (usage.count && supported(s)) {
      const advice = readAdvice(s, usage, actions, children)
      if (advice) result.push(advice)
    }
    if (
      /^foreach$/i.test(s.type) &&
      !s.invalidAfter &&
      !s.parentId &&
      !usage.count &&
      byName.get(s.name.toLowerCase()) === s
    ) {
      const group = children.get(s.id) ?? []
      if (group.length !== 1 || !str(actions.get(s.id)?.foreach)) continue
      const child = group[0]
      const action = actions.get(child.id)!
      const name = str(fields(action.inputs).name).toLowerCase()
      if (
        child.invalidAfter ||
        arrays.get(name) !== 1 ||
        uses.get(child.id)!.count ||
        !projection(s, child, action)
      )
        continue
      result.push({
        kind: 'loop',
        stepIds: [s.id, child.id],
        detail: 'La boucle ne fait qu’ajouter les champs de chaque élément à un tableau.',
        recommendation:
          'Essayez l’opération « Sélectionner » avec la même correspondance de champs. Vérifiez la forme du résultat, l’ordre et le contenu initial du tableau.',
      })
    }

    const current = writes.get(s.id)
    if (!current || s.after.length !== 1) continue
    const edge = s.after[0]
    const prev = byId.get(edge.id)
    const links = Object.values(fields(actions.get(s.id)?.runAfter))
    if (
      !prev ||
      writes.get(prev.id)?.key !== current.key ||
      links.length !== 1 ||
      !Array.isArray(links[0]) ||
      links[0].length !== 1 ||
      edge.statuses.length !== 1 ||
      edge.statuses[0] !== 'Succeeded' ||
      prev.parentId !== s.parentId ||
      prev.branch !== s.branch ||
      following.get(prev.id)?.length !== 1 ||
      uses.get(prev.id)!.count ||
      (following.get(s.id) ?? []).some((n) =>
        n.after.some((e) => e.id === s.id && e.statuses.some((status) => status !== 'Succeeded')),
      )
    )
      continue
    next.set(prev.id, s.id)
    incoming.add(s.id)
  }

  // Suivre les dépendances d'exécution plutôt que l'ordre du JSON.
  for (const first of next.keys()) {
    if (incoming.has(first)) continue
    const stepIds: string[] = []
    const rows = new Set<string>()
    let repeated = false
    for (let id: string | undefined = first; id; id = next.get(id)) {
      const row = writes.get(id)!.row
      if (row && rows.has(row)) repeated = true
      rows.add(row)
      stepIds.push(id)
    }
    if (repeated) continue
    result.push({
      kind: 'batch',
      stepIds,
      detail:
        'Ces écritures se suivent sur la même cible sans lecture repérée des résultats intermédiaires.',
      recommendation:
        byId.get(first)?.table?.kind === 'SharePoint'
          ? 'Si l’ordre est libre, étudiez les requêtes groupées SharePoint. Gérez les échecs partiels de chaque écriture.'
          : 'Si les lignes sont indépendantes, vérifiez la prise en charge des opérations en bloc par la table Dataverse et testez la gestion des échecs.',
    })
  }
  return result
}
