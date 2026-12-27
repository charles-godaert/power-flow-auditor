import type { Audit, Category, Finding, Flow, Severity, Step } from './model'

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
const severities: Record<Severity, string> = {
  critical: 'Critique',
  warning: 'Avertissement',
  info: 'Information',
}
const priorities: Severity[] = ['critical', 'warning', 'info']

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

function condition(values: string[]) {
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
    if (step.after.length) {
      for (const dependency of step.after) {
        const when = condition(dependency.statuses)
        connect(dependency.id, step.id, when === 'Succès' ? '' : when)
      }
    } else if (step.parentId) {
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
function md(text: string): string {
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
    const start = step.trigger ? '—' : step.parentId ? 'Entrée dans le bloc' : 'Début du flux'
    return `| ${i + 1} | ${md(step.name)} | ${type} | ${connector || '—'} | ${parent || '—'} | ${after || start} |`
  })
}

function flowSection(flow: Flow, index: number) {
  const lines = [
    `## ${index + 1}. ${md(flow.name)} · ${flow.score}/100`,
    '',
    '### Diagramme des dépendances',
    '',
    'Une flèche pleine indique une dépendance, avec succès attendu sauf indication contraire. Une flèche en pointillés indique l’entrée dans une branche ou un bloc. Une action qui dépend du bloc attend la fin de celui-ci.',
    '',
    '```mermaid',
    diagram(flow),
    '```',
    '',
    '### Inventaire technique',
    '',
    'Les numéros renvoient aux étapes de ce tableau. Ils ne décrivent pas un ordre chronologique.',
    '',
    '| N° | Étape | Type | Connecteur et opération | Bloc et branche | Exécution après |',
    '| --- | --- | --- | --- | --- | --- |',
    ...inventory(flow.steps),
    '',
    '### Recommandations',
    '',
  ]
  if (!flow.findings.length) lines.push('Aucun constat pour les règles appliquées.', '')
  const grouped = new Map<string, Finding[]>()
  for (const issue of flow.findings) {
    const group = grouped.get(issue.rule)
    if (group) group.push(issue)
    else grouped.set(issue.rule, [issue])
  }
  for (const severity of priorities) {
    for (const issues of grouped.values()) {
      const issue = issues[0]
      if (!issue || issue.severity !== severity) continue
      lines.push(
        `#### ${severities[severity]} · ${categories[issue.category]} · ${md(issue.rule)}`,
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
  const { flows, warnings } = audit
  const average = flows.length
    ? Math.round(flows.reduce((sum, f) => sum + f.score, 0) / flows.length)
    : null
  const counts = { critical: 0, warning: 0, info: 0 }
  for (const flow of flows) for (const issue of flow.findings) counts[issue.severity]++
  const lines = [
    `# Audit des flux · ${md(audit.name)}`,
    '',
    `**Score global** — ${average === null ? 'Non calculé' : average + '/100'} · ${flows.length} flux analysé${flows.length > 1 ? 's' : ''}`,
    '',
    `Critiques · ${counts.critical} | Avertissements · ${counts.warning} | Informations · ${counts.info}`,
    '',
    'Le score global est la moyenne arrondie des scores des flux analysés. Chaque flux est évalué sur quatre axes de même poids, chacun noté sur 100.',
    '',
  ]
  if (warnings.length)
    lines.push('## Avertissements à l’import', '', ...warnings.map((w) => '- ' + md(w)), '')
  if (flows.length)
    lines.push(
      '## Synthèse par flux',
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
  lines.push(
    '---',
    '',
    `Power Flow Auditor · Analyse statique locale. Chaque diagramme affiche au maximum ${maxNodes} étapes et ${maxEdges} liens. L’inventaire reprend toutes les étapes analysées. Les résultats restent à confirmer par une revue et des tests d’exécution.`,
    '',
  )
  return lines.join('\n')
}
