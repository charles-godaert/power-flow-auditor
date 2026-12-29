import { dataGroups } from './dataverse'
import type { Audit, Location, DataSource, Finding } from './model'

export type Destination =
  | { scope: 'apps'; id: string; location?: Location }
  | { scope: 'flows'; id: string; stepId?: string }
  | { scope: 'data'; id: string; index: number; column?: string }
  | { scope: 'map'; id: string; column?: string }

export type Kind = 'Application' | 'Flux' | 'Données' | 'Paramètre' | 'Connecteur'
export interface Component {
  id: string
  name: string
  kind: Kind
  subtitle: string
  target?: Destination
  source?: DataSource
  site?: string
  columns: Set<string>
  incoming: Link[]
  outgoing: Link[]
}
export interface Link {
  from: Component
  to: Component
  path: string
  action: string
  target: Destination
  columns: string[]
}
export type SearchItem = {
  name: string
  label: string
  target: Destination
  nameKey: string
  logicalKey?: string
  keywords: string
}
export function normalize(value: string) {
  return value
    .normalize('NFD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
}
// Seuls les numéros locaux attribués à l’import sont affichables.
export function sourceLabel(item: { name: string; site?: string }) {
  return item.site && /^Site [0-9]+$/.test(item.site) ? item.name + ' · ' + item.site : item.name
}
export const locationName = (u: Location) => [u.page, u.control, u.property].filter(Boolean).join(' › ')
export function findingTarget(id: string, f: Finding): Destination {
  return f.location
    ? { scope: 'apps', id, location: f.location }
    : { scope: 'flows', id, stepId: f.stepId }
}
export function explore(audit: Audit) {
  const nodes = new Map<string, Component>()
  const search: SearchItem[] = []
  function add(name: string, label: string, target: Destination, alias = '') {
    const nameKey = normalize(name)
    const aliasKey = normalize(alias)
    search.push({
      name,
      label,
      target,
      nameKey,
      ...(target.scope === 'data' && aliasKey && { logicalKey: aliasKey }),
      keywords: nameKey + aliasKey + normalize(label),
    })
  }
  function node(
    id: string,
    name: string,
    kind: Kind,
    subtitle: string,
    target?: Destination,
    source?: DataSource,
  ) {
    const existing = nodes.get(id)
    if (existing) return existing
    const n: Component = {
      id,
      name,
      kind,
      subtitle,
      target,
      source,
      site: source?.site,
      columns: new Set(source?.columns.map((c) => c.logicalName)),
      incoming: [],
      outgoing: [],
    }
    nodes.set(id, n)
    add(name, kind + ' · ' + subtitle, target ?? { scope: 'map', id }, source?.logicalName)
    return n
  }
  const sources = new Map<string, Component[]>()
  const bySource = new Map<DataSource, Component>()
  const byFlow = new Map<string, Component[]>()
  function register(index: Map<string, Component[]>, key: string, n: Component) {
    if (!key || key === '[masqué]') return
    const list = index.get(key) ?? []
    if (!list.includes(n)) list.push(n)
    index.set(key, list)
  }
  const one = (list?: Component[]) => (list?.length === 1 ? list[0] : undefined)
  function calledFlow(name: string, prefix: 'run/' | 'child/') {
    const matches = byFlow.get(normalize(name))
    return (
      one(matches) ??
      node(prefix + name, name, 'Flux', matches?.length ? 'Appel ambigu' : 'Appel non résolu')
    )
  }
  function link(
    from: Component,
    to: Component,
    path: string,
    action: string,
    target: Destination,
    columns: string[] = [],
  ) {
    const edge = { from, to, path, action, target, columns }
    from.outgoing.push(edge)
    to.incoming.push(edge)
    if (to.kind === 'Données') for (const c of columns) to.columns.add(c)
  }
  for (const a of audit.apps ?? [])
    node(a.id, a.name, 'Application', 'Power Apps', { scope: 'apps', id: a.id })
  for (const f of audit.flows) {
    const n = node(f.id, f.name, 'Flux', 'Power Automate', { scope: 'flows', id: f.id })
    register(byFlow, normalize(f.name), n)
    if (f.reference) register(byFlow, normalize(f.reference), n)
  }
  for (const name of audit.variables ?? [])
    node('param/' + name.toLowerCase(), name, 'Paramètre', 'Variable d’environnement')
  const shared = new Map<string, Component>()
  const columnMaps = new Map<Component, Map<string, string>>()
  for (const group of dataGroups(audit))
    for (const [index, s] of group.sources.entries()) {
      const target: Destination = { scope: 'data', id: group.id, index }
      const key =
        s.logicalName ||
        (s.kind === 'SharePoint'
          ? s.aliases?.find((name) => /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(name))
          : undefined)
      const identity =
        key && key !== '[masqué]'
          ? s.kind + '/' + (s.site ? s.site + '/' : '') + key.toLowerCase()
          : undefined
      const n =
        (identity && shared.get(identity)) ||
        node(
          group.id + '/' + index,
          s.name,
          'Données',
          [s.kind, s.site].filter(Boolean).join(' · '),
          target,
          s,
        )
      if (identity) shared.set(identity, n)
      bySource.set(s, n)
      for (const alias of [s.name, s.logicalName, ...(s.aliases ?? [])])
        if (alias) register(sources, alias.toLowerCase(), n)
      const aliases = columnMaps.get(n) ?? new Map<string, string>()
      for (const c of s.columns) {
        n.columns.add(c.logicalName)
        for (const field of [c.logicalName, c.name]) aliases.set(field.toLowerCase(), c.logicalName)
        add(c.name, 'Colonne · ' + s.name, { ...target, column: c.logicalName }, c.logicalName)
      }
      columnMaps.set(n, aliases)
      for (const f of s.findings) add(f.title, f.rule + ' · ' + s.name, target)
    }
  function keys(n: Component, cols: string[] = []) {
    const aliases = columnMaps.get(n) ?? new Map<string, string>()
    columnMaps.set(n, aliases)
    return cols.map((c) => {
      const key = c.toLowerCase()
      if (!aliases.has(key)) aliases.set(key, c)
      return aliases.get(key)!
    })
  }
  for (const [s, n] of bySource) {
    const target = n.target
    if (target?.scope !== 'data') continue
    for (const c of s.columns) {
      if (!c.target) continue
      const dest = one(sources.get(c.target.toLowerCase()))
      if (dest) link(n, dest, c.name, 'Relation', { ...target, column: c.logicalName })
    }
  }
  for (const a of audit.apps ?? []) {
    const from = nodes.get(a.id)!
    const target = { scope: 'apps' as const, id: a.id }
    for (const p of a.pages) {
      const location = { page: p.name, control: '', property: '' }
      add(p.name, p.kind + ' · ' + a.name, { ...target, location })
      for (const c of p.controls)
        add(c.name, c.type + ' · ' + p.name + ' · ' + a.name, {
          ...target,
          location: { ...location, control: c.name },
        })
    }
    for (const f of a.findings) add(f.title, f.rule + ' · ' + a.name, findingTarget(a.id, f), f.path)
    for (const s of a.sources) {
      const to = bySource.get(s)!
      if (!s.usages.length) link(from, to, s.name, 'Déclarée', target)
      for (const u of s.usages)
        link(from, to, locationName(u), u.mode, { ...target, location: u }, keys(to, u.columns))
    }
    for (const call of a.calls ?? []) {
      const to = calledFlow(call.name, 'run/')
      link(from, to, locationName(call), 'Appel', { ...target, location: call })
    }
  }
  const siteLists = new Map<string, Set<string>>()
  for (const f of audit.flows)
    for (const { table } of f.steps)
      if (table?.site) {
        const key = table.name.toLowerCase()
        const sites = siteLists.get(key) ?? new Set<string>()
        sites.add(table.site)
        siteLists.set(key, sites)
      }
  for (const f of audit.flows) {
    const from = nodes.get(f.id)!
    for (const issue of f.findings)
      add(issue.title, issue.rule + ' · ' + f.name, findingTarget(f.id, issue), issue.path)
    const tables = new Map<string, Component>()
    for (const step of f.steps) {
      const target: Destination = { scope: 'flows', id: f.id, stepId: step.id }
      const path = step.name.replaceAll('_', ' ')
      add(path, 'Étape · ' + f.name, target, [step.type, step.operation, step.connector].join(' '))
      const table = step.table
      if (table) {
        const matches = (key: string) =>
          sources
            .get(key)
            ?.filter(
              (n) =>
                (n.source?.kind === table.kind || n.source?.kind === 'Indéterminée') &&
                (!table.site ||
                  n.source?.site === table.site ||
                  (!n.source?.site && (siteLists.get(key)?.size ?? 0) <= 1)),
            )
        const key = table.name.toLowerCase()
        const candidates = matches(key)
        const to =
          one(candidates) ??
          (!candidates?.length && table.kind === 'Dataverse' && key.endsWith('s')
            ? one(matches(key.slice(0, -1)))
            : undefined) ??
          node(
            table.kind +
              '/' +
              (table.site && (siteLists.get(key)?.size ?? 0) > 1 ? table.site + '/' : '') +
              key,
            table.name,
            'Données',
            [table.kind, table.site, 'Flux'].filter(Boolean).join(' · '),
          )
        if (!to.source) to.site = table.site
        tables.set(step.id, to)
        link(from, to, path, table.mode, target, keys(to, table.columns))
      } else if (step.connector) {
        const to = node('connector/' + step.connector, step.connector, 'Connecteur', 'Power Automate')
        link(from, to, path, step.operation || 'Appel', target)
      }
      if (step.child) {
        const to = calledFlow(step.child, 'child/')
        link(from, to, path, 'Flux enfant', target)
      }
      for (const v of step.variables ?? []) {
        const to = node('param/' + v.toLowerCase(), v, 'Paramètre', 'Paramètre du flux')
        link(from, to, path, 'Paramètre', target)
      }
    }
    for (const step of f.steps)
      for (const ref of step.reads ?? []) {
        const to = tables.get(ref.stepId)
        if (to)
          link(
            from,
            to,
            step.name.replaceAll('_', ' '),
            'Lecture',
            { scope: 'flows', id: f.id, stepId: step.id },
            keys(to, [ref.column]),
          )
      }
  }
  for (const n of nodes.values())
    if (n.kind === 'Données') {
      const declared = new Set(n.source?.columns.map((c) => c.logicalName))
      for (const column of n.columns)
        if (!declared.has(column)) add(column, 'Colonne · ' + n.name, { scope: 'map', id: n.id, column })
    }
  let dependencies = 0
  for (const n of nodes.values()) dependencies += new Set(n.outgoing.map((e) => e.to)).size
  return { nodes, search, bySource, dependencies }
}

export type Explorer = ReturnType<typeof explore>
export function impact(node: Component, column: string) {
  const direct = node.incoming.filter((e) => !column || e.columns.includes(column))
  const seen = new Set([node, ...direct.map((e) => e.from)])
  const queue = [...seen].slice(1)
  const indirect: Link[] = []
  for (const current of queue)
    for (const edge of current.incoming) {
      if (seen.has(edge.from)) continue
      seen.add(edge.from)
      queue.push(edge.from)
      indirect.push(edge)
    }
  return { direct, indirect }
}
