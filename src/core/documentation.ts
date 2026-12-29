import { optimizationTitles } from './model'
import { dataGroups } from './dataverse'
import { originLabels } from './columns'
import type { Assessment, Audit, CanvasApp, Category, Finding, Flow, Severity, Step } from './model'

// Keep Mermaid layout work bounded, even when a solution has a dense dependency graph.
const maxNodes = 60
const maxEdges = 110
const maxLabel = 48

const categories: Record<Category, string> = {
  quality: 'Qualité',
  performance: 'Performance',
  security: 'Sécurité',
  reliability: 'Fiabilité',
}
export const severities: Record<Severity, string> = {
  critical: 'Critique',
  warning: 'Avertissement',
  info: 'Information',
}
export const priorities: Severity[] = ['critical', 'warning', 'info']

function status(value: string) {
  switch (value) {
    case 'Succeeded':
      return 'Succès'
    case 'Failed':
      return 'Échec'
    case 'TimedOut':
      return 'Délai dépassé'
    case 'Skipped':
      return 'Étape ignorée'
    default:
      return 'État inconnu'
  }
}

export function condition(values: string[]) {
  return [...new Set(values.map(status))].join(' ou ') || 'État non précisé'
}

// No imported identifier, directive, markup or edge syntax should enter Mermaid.
// The full step names are kept in the separate inventory.
function label(value: string) {
  const cleaned = value
    .normalize('NFC')
    .replace(/[^\p{L}\p{M}\p{N}.,’ -]+/gu, ' ')
    .replace(/ +/g, ' ')
    .trim()
  const chars = Array.from(cleaned)
  return chars.length > maxLabel ? chars.slice(0, maxLabel - 1).join('') + '…' : cleaned
}

function node(step: Step) {
  const text = '"' + (label(step.name) || label(step.type) || 'Étape') + '"'
  const type = step.type.toLowerCase()
  if (step.trigger || type === 'terminate') return `([${text}])`
  if (type === 'if' || type === 'switch') return `{${text}}`
  if (type === 'foreach' || type === 'until' || type === 'scope') return `[[${text}]]`
  return `[${text}]`
}

/** Dependency graph. Dotted links denote entry into a container, never a runAfter. */
export function diagram(flow: Flow): string {
  const steps = flow.steps.slice(0, maxNodes)
  const lines = ['flowchart TD']
  if (!steps.length) return 'flowchart TD\n  empty["Aucune étape détectée"]'
  const ids = new Map(steps.map((step, i) => [step.id, 'n' + i]))
  const triggers = steps.filter((s) => s.trigger)
  for (const step of steps) lines.push(`  ${ids.get(step.id)}${node(step)}`)

  let edges = 0
  let partial = flow.steps.length > maxNodes
  function connect(from: string, to: string, caption = '', entry = false) {
    if (!ids.has(from) || from === to || edges >= maxEdges) {
      partial = true
      return
    }
    const arrow = entry ? '-.->' : '-->'
    const tag = caption ? `|"${caption}"|` : ''
    lines.push(`  ${ids.get(from)} ${arrow}${tag} ${ids.get(to)}`)
    edges++
  }

  for (const step of steps) {
    if (step.invalidAfter) partial = true
    if (step.after.length) {
      for (const dependency of step.after) {
        const when = condition(dependency.statuses)
        connect(dependency.id, step.id, when === 'Succès' ? '' : when)
      }
    } else if (step.invalidAfter) continue
    else if (step.parentId) {
      connect(step.parentId, step.id, label(step.branch ?? '') || 'Contenu', true)
    } else if (!step.trigger) {
      for (const trigger of triggers) connect(trigger.id, step.id)
    }
  }

  if (partial)
    lines.push(
      `  partial["Vue partielle · ${steps.length} étapes sur ${flow.steps.length} · ${edges} liens affichés"]`,
    )
  return lines.join('\n')
}

// One line per field. Escape Markdown formatting, table separators and raw HTML.
export function md(text: string): string {
  return text
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ')
    .trim()
    .replace(/[\\`*_{}[\]()|~!#$@]/g, '\\$&')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/:\/\//g, '&#58;//')
}

function inventory(steps: Step[]): string[] {
  const index = new Map(steps.map((step, i) => [step.id, i + 1]))
  return steps.map((step, i) => {
    const type = (step.trigger ? 'Déclencheur · ' : '') + md(step.type)
    const connector = [step.connector, step.operation]
      .map((s) => md(s ?? ''))
      .filter(Boolean)
      .join(' · ')
    const parent = step.parentId
      ? [index.get(step.parentId) ?? '?', md(step.branch ?? '')].filter(Boolean).join(' · ')
      : ''
    const after = step.after
      .map((dep) => `${index.get(dep.id) ?? '?'} (${condition(dep.statuses)})`)
      .join(' et ')
    const dependency = step.invalidAfter
      ? [after, 'Dépendance à vérifier'].filter(Boolean).join(' · ')
      : after
    const start = step.trigger ? '—' : step.parentId ? 'Entrée dans le bloc' : 'Début du flux'
    return `| ${i + 1} | ${md(step.name)} | ${type} | ${connector || '—'} | ${parent || '—'} | ${dependency || start} |`
  })
}

function flowSection(flow: Flow, index: number) {
  const lines = [
    `### ${index + 1}. ${md(flow.name)} · ${flow.score}/100`,
    '',
    '#### Diagramme des dépendances',
    '',
    'Une flèche pleine indique une dépendance, avec succès attendu sauf indication contraire. Une flèche en pointillés indique l’entrée dans une branche ou un bloc. Une action qui dépend du bloc attend la fin de celui-ci.',
    '',
    '```mermaid',
    diagram(flow),
    '```',
    '',
    '#### Inventaire technique',
    '',
    'Les numéros renvoient aux étapes de ce tableau. Ils ne décrivent pas un ordre chronologique.',
    '',
    '| N° | Étape | Type | Connecteur et opération | Bloc et branche | Exécution après |',
    '| --- | --- | --- | --- | --- | --- |',
    ...inventory(flow.steps),
    '',
    '#### Recommandations',
    '',
  ]
  lines.push(recommendations(flow.findings))
  if (flow.optimizations?.length) {
    const ids = new Map(flow.steps.map((s, i) => [s.id, i + 1]))
    lines.push('#### Pistes d’optimisation à tester · Hors score', '')
    for (const tip of flow.optimizations)
      lines.push(
        `- **${optimizationTitles[tip.kind]}** (n° ${tip.stepIds.map((id) => ids.get(id)).join(', ')}) — ${tip.detail} ${tip.recommendation}`,
      )
  }
  return lines.join('\n')
}

function recommendations(findings: Finding[]) {
  const lines: string[] = []
  if (!findings.length) lines.push('Aucun constat pour les règles appliquées.', '')
  const grouped = new Map<string, Finding[]>()
  for (const issue of findings) {
    const group = grouped.get(issue.rule)
    if (group) group.push(issue)
    else grouped.set(issue.rule, [issue])
  }
  for (const severity of priorities) {
    for (const issues of grouped.values()) {
      const issue = issues[0]
      if (!issue || issue.severity !== severity) continue
      lines.push(
        `##### ${severities[severity]} · ${categories[issue.category]} · ${md(issue.rule)}`,
        '',
        `**${md(issue.title)}**`,
        '',
        ...issues.map((item) => `- ${md(item.path)} — ${md(item.detail)}`),
        '',
        `**Action recommandée** — ${md(issue.recommendation)}`,
        '',
      )
    }
  }
  return lines.join('\n')
}

/** Export only the analysis model, never raw action inputs or the source definition. */
export function markdown(audit: Audit): string {
  const { flows, apps = [], warnings } = audit
  const lines = [
    `# Power Platform Auditor · ${md(audit.name)}`,
    '',
    'Les applications et les flux sont notés séparément. Chaque note est la moyenne des quatre axes, avec le même poids pour chacun. Les constats de structure des données sont hors notation.',
    '',
  ]
  function summary(label: string, items: Assessment[]) {
    const score = Math.round(items.reduce((sum, item) => sum + item.score, 0) / items.length)
    const counts = { critical: 0, warning: 0, info: 0 }
    for (const item of items) for (const issue of item.findings) counts[issue.severity]++
    lines.push(
      `## ${label} · ${score}/100`,
      '',
      `Critiques · ${counts.critical} | Avertissements · ${counts.warning} | Informations · ${counts.info}`,
      '',
    )
  }
  if (warnings.length)
    lines.push('## Avertissements à l’import', '', ...warnings.map((w) => '- ' + md(w)), '')
  if (apps.length) {
    summary('Applications Power Apps', apps)
    for (const app of apps) lines.push(appSection(app))
  }
  if (flows.length) {
    summary('Flux Power Automate', flows)
    lines.push(
      '### Synthèse par flux',
      '',
      '| Flux | Actions | Qualité | Performance | Sécurité | Fiabilité | Score |',
      '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
      ...flows.map(
        (f) =>
          `| ${md(f.name)} | ${f.steps.filter((s) => !s.trigger).length} | ${f.scores.quality} | ${f.scores.performance} | ${f.scores.security} | ${f.scores.reliability} | **${f.score}** |`,
      ),
      '',
    )
    for (const [i, flow] of flows.entries()) lines.push(flowSection(flow, i))
  }
  if (apps.length || audit.tables?.length) {
    lines.push(
      '## Données',
      '',
      'Schéma reconstitué selon les informations disponibles, colonnes préconfigurées comprises. Aucune ligne de données incluse.',
      '',
    )
    for (const app of dataGroups(audit)) lines.push(dataSection(app))
  }
  lines.push(
    '---',
    '',
    `Power Platform Auditor · Analyse statique locale. Chaque diagramme affiche au maximum ${maxNodes} éléments et ${maxEdges} liens. L’inventaire reprend toutes les étapes analysées. Les résultats restent à confirmer par une revue et des tests d’exécution.`,
    '',
  )
  return lines.join('\n')
}

export function appDiagram(app: CanvasApp) {
  const lines = ['flowchart LR']
  const all = [...app.sources, ...app.collections]
  const pages = app.pages.slice(0, Math.min(maxNodes, Math.max(40, maxNodes - all.length)))
  const sources = all.slice(0, maxNodes - pages.length)
  const ids = new Map(pages.map((page, i) => [page.name, 'p' + i]))
  const links = new Set<string>()
  for (const [i, page] of pages.entries()) {
    lines.push(`  p${i}["${label(page.name) || page.kind}"]`)
    for (const to of page.destinations) if (ids.has(to)) links.add(`  p${i} --> ${ids.get(to)}`)
  }
  for (const [i, source] of sources.entries()) {
    lines.push(`  s${i}[("${label(source.name) || 'Source'} · ${source.kind}")]`)
    for (const u of source.usages) if (ids.has(u.page)) links.add(`  ${ids.get(u.page)} -.-> s${i}`)
  }
  lines.push(...Array.from(links).slice(0, maxEdges))
  if (app.pages.length + all.length > maxNodes || links.size > maxEdges)
    lines.push('  partial["Aperçu partiel"]')
  return lines.join('\n')
}

function appSection(app: CanvasApp) {
  const lines = [
    `### Application · ${md(app.name)} · ${app.score}/100`,
    '',
    `Qualité ${app.scores.quality} · Performance ${app.scores.performance} · Sécurité ${app.scores.security} · Fiabilité ${app.scores.reliability}`,
    '',
    `**${app.formulas} propriétés analysées** · ${app.format}`,
    '',
    'Les flèches indiquent la navigation. Les pointillés relient les écrans aux données.',
    '',
    '```mermaid',
    appDiagram(app),
    '```',
    '',
    '#### Écrans et composants',
    '',
    ...app.pages.map(
      (p) =>
        `- ${p.kind} · **${md(p.name)}** · ${p.controls.map((c) => md(c.name) + ' (' + md(c.type) + ')').join(', ') || 'Aucun contrôle'}`,
    ),
    ...(app.collections.length
      ? [
          '',
          '#### Collections locales',
          '',
          ...app.collections.map(
            (c) =>
              `- **${md(c.name)}** · ${c.columns.map((col) => md(col.logicalName) + ' (' + md(col.type) + ')').join(', ') || 'Structure inconnue'}`,
          ),
        ]
      : []),
    '',
    '#### Recommandations',
    '',
    recommendations(app.findings),
  ]
  return lines.join('\n')
}

function dataSection(app: Pick<CanvasApp, 'name' | 'sources'>) {
  const lines = [`### Sources de ${md(app.name)}`, '']
  if (!app.sources.length) lines.push('Aucune source identifiable.', '')
  for (const s of app.sources) {
    lines.push(
      `#### ${md(s.name)} · ${s.kind} · ${s.inferred ? 'déduite' : 'déclarée'}`,
      '',
      '| Colonne | Nom technique | Type | Configuration | Origine | Relation |',
      '| --- | --- | --- | --- | --- | --- |',
      ...s.columns.map(
        (c) =>
          `| ${md(c.name)} | ${md(c.logicalName)} | ${c.type}${c.primary ? ' · clé' : ''}${c.required ? ' · obligatoire' : ''} | ${originLabels[c.origin]}${c.estimated ? ' (estimée)' : ''} | ${c.inferred ? 'Formule' : 'Métadonnées'} | ${md(c.target || '—')} |`,
      ),
      '',
      ...s.usages.map(
        (u) =>
          '- ' + u.mode + ' · ' + [u.page, u.control, u.property].filter(Boolean).map(md).join(' › '),
      ),
      '',
    )
  }
  lines.push(
    '#### Constats sur les données',
    '',
    recommendations(app.sources.flatMap((s) => s.findings)),
  )
  return lines.join('\n')
}
