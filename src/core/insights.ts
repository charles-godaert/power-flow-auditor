import { triggerTiming } from './trigger'
import { appFields, contextKey } from './revisions'
import { brokenReferences } from './brokenReferences'
import { formulaReview } from './formulaReview'
import type { Snapshot } from './compare'
import { dataGroups } from './dataverse'
import {
  sourceLabel,
  type Explorer,
  type Destination,
  findingTarget,
  normalize,
  locationName,
} from './explore'
import { md } from './documentation'

export type Entry = { name: string; detail: string; target: Destination }
export type Formula = Entry & { app: string; keywords: string; preview?: string }
export function insights(snapshot: Snapshot, explorer: Explorer) {
  const { audit, revisions } = snapshot
  const formulas: Formula[] = [],
    unused: Entry[] = [],
    fixed: Entry[] = []
  const findings: (Entry & { severity: string })[] = []
  const connectors = new Map<string, Entry>()
  for (const app of audit.apps ?? []) {
    const reads = new Set<string>()
    const assigned = new Map<string, Entry>()
    const first = app.pages.find((p) => p.kind === 'Écran')
    for (const { field, location } of appFields(app, revisions)) {
      const target: Destination = { scope: 'apps', id: app.id, location }
      const name = locationName(location)
      const words = [...(field.names ?? []), ...(field.assignments ?? [])]
      for (const local of field.contexts ?? []) {
        words.push(local.name)
        assigned.set(contextKey(local.page, local.name), {
          name: local.name,
          detail: app.name + ' · ' + name,
          target,
        })
      }
      formulas.push({
        name,
        detail: app.name,
        target,
        app: app.id,
        preview: field.preview,
        keywords: normalize([name, field.preview, ...words].join(' ')),
      })
      for (const symbol of field.names ?? []) {
        reads.add(symbol.toLowerCase())
        reads.add(contextKey(location.page, symbol))
      }
      for (const symbol of field.assignments ?? [])
        assigned.set(symbol.toLowerCase(), { name: symbol, detail: app.name + ' · ' + name, target })
      if (field.literals?.length)
        fixed.push({ name, detail: app.name + ' · ' + field.literals.join(', '), target })
    }
    for (const page of app.pages)
      if (page.kind === 'Écran' && page !== first && !reads.has(page.name.toLowerCase()))
        unused.push({
          name: page.name,
          detail: app.name + ' · Écran sans navigation entrante',
          target: {
            scope: 'apps',
            id: app.id,
            location: { page: page.name, control: '', property: '' },
          },
        })
    const collections = new Set(app.collections.map((c) => c.name.toLowerCase()))
    for (const [key, item] of assigned)
      if (!reads.has(key))
        unused.push({
          ...item,
          detail: (collections.has(key) ? 'Collection' : 'Variable') + ' sans lecture · ' + item.detail,
        })
    for (const [index, s] of app.sources.entries()) {
      const target: Destination = { scope: 'data', id: app.id, index }
      if (!s.usages.length && !reads.has(s.name.toLowerCase()))
        unused.push({ name: s.name, detail: app.name + ' · Source sans usage détecté', target })
      if (s.site) fixed.push({ name: s.name, detail: app.name + ' · Site SharePoint fixe', target })
      if (['SharePoint', 'Dataverse'].includes(s.kind))
        connectors.set(s.kind, { name: s.kind, detail: app.name, target })
    }
  }
  for (const flow of audit.flows)
    for (const step of flow.steps) {
      const target: Destination = { scope: 'flows', id: flow.id, stepId: step.id }
      const literals = revisions[flow.id + '/' + step.id]?.[0]?.literals
      if (literals?.length)
        fixed.push({ name: step.name, detail: flow.name + ' · ' + literals.join(', '), target })
      const connector = step.table?.kind || step.connector
      if (connector && !connectors.has(connector))
        connectors.set(connector, { name: connector, detail: flow.name, target })
    }
  for (const flow of audit.flows)
    for (const param of revisions[flow.id] ?? [])
      if (param.literals?.length)
        fixed.push({
          name: param.name,
          detail: flow.name + ' · ' + param.literals.join(', '),
          target: { scope: 'flows', id: flow.id },
        })
  for (const a of [...(audit.apps ?? []), ...audit.flows])
    for (const f of a.findings)
      findings.push({
        name: f.title,
        detail: a.name + ' · ' + f.rule,
        severity: f.severity,
        target: findingTarget(a.id, f),
      })
  for (const group of dataGroups(audit))
    for (const [index, s] of group.sources.entries())
      for (const f of s.findings)
        findings.push({
          name: f.title,
          detail: s.name + ' · ' + f.rule,
          severity: f.severity,
          target: { scope: 'data', id: group.id, index },
        })
  const levels = ['critical', 'warning', 'info']
  findings.sort((a, b) => levels.indexOf(a.severity) - levels.indexOf(b.severity))
  const nodes = [...explorer.nodes.values()]
  const variables = nodes
    .filter((n) => n.kind === 'Paramètre')
    .map((n) => ({ name: n.name, detail: n.subtitle, target: { scope: 'map' as const, id: n.id } }))
  for (const node of nodes)
    if (node.subtitle === 'Variable d’environnement' && !node.incoming.length)
      unused.push({
        name: node.name,
        detail: 'Variable d’environnement sans référence détectée',
        target: { scope: 'map', id: node.id },
      })
  const popular = nodes
    .filter((n) => n.incoming.length)
    .sort((a, b) => b.incoming.length - a.incoming.length)
    .map((n) => ({
      name: n.name,
      detail: n.subtitle + ' · ' + n.incoming.length + (n.incoming.length === 1 ? ' usage' : ' usages'),
      target: { scope: 'map' as const, id: n.id },
    }))
  const unresolved = brokenReferences(snapshot, explorer)
  const { delegation, duplicates } = formulaReview(snapshot)
  const checks = [
    {
      title: 'Confirmer le périmètre de la solution',
      detail: audit.warnings.length
        ? audit.warnings.join(' ')
        : 'Confirmer les versions, les composants inclus et l’environnement cible.',
    },
    {
      title: 'Examiner les constats critiques',
      detail:
        findings.filter((f) => f.severity === 'critical').length +
        ' à examiner. Tester aussi les chemins d’erreur et les droits des utilisateurs.',
    },
    {
      title: 'Valider les valeurs de configuration',
      detail:
        fixed.length +
        ' emplacements avec des valeurs fixes et ' +
        variables.length +
        ' paramètres repérés. Vérifier leurs valeurs dans la cible.',
    },
    {
      title: 'Vérifier les connexions et les dépendances',
      detail:
        connectors.size +
        ' connecteurs repérés et ' +
        unresolved.length +
        (unresolved.length > 1 ? ' références à vérifier.' : ' référence à vérifier.') +
        ' Tester les autorisations et les politiques DLP.',
    },
    {
      title: 'Tester sur la cible et prévoir un retour arrière',
      detail:
        'Importer en environnement de test, vérifier les déclencheurs, les écrans et les écritures. Conserver la version précédente.',
    },
  ]
  return {
    formulas,
    unused,
    fixed,
    findings,
    variables,
    popular,
    unresolved,
    duplicates,
    delegation,
    connectors: [...connectors.values()],
    checks,
  }
}
export type Insights = ReturnType<typeof insights>

export function functionalGuide(
  snapshot: Snapshot,
  explorer: Explorer,
  info: Insights,
  checked: number[],
) {
  const { audit } = snapshot
  const lines = [
    '# ' + md(audit.name) + ' · Documentation fonctionnelle',
    '',
    'Description construite à partir des définitions exportées. Les comportements dynamiques restent à confirmer.',
    ...audit.warnings.map((w) => '> ' + md(w)),
  ]
  function describe(id: string, subject: string) {
    const edges = explorer.nodes.get(id)?.outgoing ?? []
    for (const [action, verb] of Object.entries({
      Surveillance: 'surveille les événements de',
      Lecture: 'consulte',
      Écriture: 'écrit dans',
      Suppression: 'supprime des éléments dans',
      Appel: 'appelle',
      'Flux enfant': 'déclenche',
    })) {
      const names = [...new Set(edges.filter((e) => e.action === action).map((e) => sourceLabel(e.to)))]
      if (names.length) lines.push(subject + ' ' + verb + ' ' + names.map(md).join(', ') + '.')
    }
    lines.push('')
  }
  const bullet = (text: string) => lines.push('- ' + md(text))
  function links(id: string) {
    const grouped = new Map<string, Set<string>>()
    for (const e of explorer.nodes.get(id)?.outgoing ?? []) {
      const key = e.action + ' · ' + e.to.name + ' (' + e.to.subtitle + ')'
      if (!grouped.has(key)) grouped.set(key, new Set())
      grouped.get(key)!.add(e.path)
    }
    for (const [key, paths] of grouped) bullet(key + ' — ' + [...paths].join(', '))
  }
  for (const a of audit.apps ?? []) {
    lines.push('', '## Application · ' + md(a.name), '')
    describe(a.id, 'L’application')
    for (const p of a.pages)
      bullet(p.kind + ' · ' + p.name + (p.destinations.length ? ' → ' + p.destinations.join(', ') : ''))
    links(a.id)
  }
  for (const f of audit.flows) {
    lines.push('', '## Flux · ' + md(f.name), '')
    for (const trigger of f.steps.filter((s) => s.trigger)) {
      const timing = triggerTiming(trigger, snapshot.revisions[f.id + '/' + trigger.id])
      if (timing?.interval)
        lines.push(
          (timing.periodic
            ? 'Exécution périodique avec un intervalle de '
            : 'Vérification des événements à intervalles de ') +
            md(timing.interval) +
            '.',
          '',
        )
    }
    describe(f.id, 'Le flux')
    for (const s of f.steps)
      bullet(
        [s.trigger ? 'Déclencheur' : 'Action', s.branch, s.name, s.operation || s.type]
          .filter(Boolean)
          .join(' · '),
      )
    links(f.id)
  }
  for (const group of dataGroups(audit))
    for (const s of group.sources) {
      lines.push('', '## ' + md(s.kind + ' · ' + sourceLabel(s)), '')
      for (const c of s.columns)
        bullet(
          [c.name, c.type, c.required && 'Obligatoire', c.target && 'Vers ' + c.target]
            .filter(Boolean)
            .join(' · '),
        )
    }
  lines.push('', '## Configuration', '')
  for (const c of [...info.connectors, ...info.variables, ...info.fixed])
    bullet(c.name + ' · ' + c.detail)
  for (const [title, items] of [
    ['Références à vérifier', info.unresolved],
    ['Risques de délégation', info.delegation],
    ['Formules répétées', info.duplicates],
  ] as const) {
    if (!items.length) continue
    lines.push('', '## ' + title, '')
    for (const item of items) {
      bullet(item.name + ' · ' + item.detail)
      if ('occurrences' in item)
        for (const entry of item.occurrences) lines.push('  - ' + md(entry.name))
    }
  }
  lines.push('', '## Mise en production', '')
  info.checks.forEach((c, i) =>
    lines.push('- [' + (checked.includes(i) ? 'x' : ' ') + '] ' + md(c.title + ' — ' + c.detail)),
  )
  return lines.join('\n')
}
