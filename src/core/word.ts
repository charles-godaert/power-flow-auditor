import type { Snapshot } from './compare'
import type { Explorer } from './explore'
import { locationName, sourceLabel } from './explore'
import type { Entry, Insights } from './insights'
import { dataGroups } from './dataverse'
import { originLabels } from './columns'
import { optimizationTitles, type Flow, type CanvasApp, type DataSource } from './model'
import { condition, priorities, severities } from './documentation'
import { triggerTiming } from './trigger'
import { Docx } from './docx'
import { architectureDiagram, canvasDiagram, flowDiagram, type Diagram } from './wordDiagrams'

export type WordContext = { snapshot: Snapshot; explorer: Explorer; info: Insights; checked: number[] }
const join = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' · ')
const lines = (...parts: (string | undefined)[]) => parts.filter(Boolean).join('\n')
const count = (n: number, name: string) => n + ' ' + name + (n > 1 ? 's' : '')
const unique = (names: string[]) => [...new Set(names)].join(', ')

type Illustrate = (make: () => Promise<Diagram | undefined>) => Promise<void>
async function architecture(
  doc: Docx,
  { snapshot: { audit }, explorer, info }: WordContext,
  illustrate: Illustrate,
) {
  doc.chapter('Architecture', 'Composants et échanges')
  if (audit.warnings.length) {
    doc.heading('Périmètre partiel', 3)
    for (const warning of audit.warnings) doc.text(warning)
  }
  doc.text(
    'Les liens décrivent les références visibles dans l’export. Les appels dynamiques, les droits et la fréquence réelle des échanges restent à vérifier dans l’environnement cible.',
  )
  const components = [...(audit.apps ?? []), ...audit.flows]
  if (components.some((c) => explorer.nodes.get(c.id)!.outgoing.some((l) => l.to.kind !== 'Paramètre')))
    await illustrate(() => architectureDiagram(explorer))
  const calls: string[][] = []
  const rows = components.map((c) => {
    const outgoing = explorer.nodes.get(c.id)!.outgoing
    for (const { to, path } of outgoing)
      if (to.kind === 'Flux') calls.push([c.name, path, lines(to.name, to.target ? '' : to.subtitle)])
    const detail = 'steps' in c ? 'Power Automate' : 'Power Apps'
    const sources = unique(
      outgoing
        .filter((l) => l.to.kind === 'Données' || l.to.kind === 'Connecteur')
        .map((l) => sourceLabel(l.to)),
    )
    return [lines(c.name, detail), sources, c.score + ' / 100']
  })
  if (rows.length) {
    doc.heading('Composants analysés')
    doc.table(['Composant', 'Sources et connecteurs', 'Score'], [40, 44, 16], rows)
  }
  if (calls.length) {
    doc.heading('Appels de flux')
    doc.table(['Appelant', 'Emplacement', 'Flux appelé'], [31, 36, 33], calls)
  }
  if (info.unresolved.length) {
    doc.heading('Références à confirmer')
    entries(doc, info.unresolved)
  }
  if (!rows.length)
    doc.table(
      ['Table de la solution', 'Colonnes'],
      [75, 25],
      (audit.tables ?? []).map((t) => [t.name, String(t.columns.length)]),
    )
}

function application(doc: Docx, app: CanvasApp) {
  const pages = app.pages.map((p) => [
    lines(p.name, p.kind),
    String(p.controls.length),
    unique(p.destinations),
  ])
  if (pages.length) {
    doc.heading('Navigation et composants', 3)
    doc.table(['Élément', 'Contrôles', 'Destinations repérées'], [38, 18, 44], pages)
  }
  const controls = app.pages.flatMap((p) =>
    p.controls.map((c) => [c.name, c.type, p.name, String(c.formulas)]),
  )
  if (controls.length) {
    doc.heading('Contrôles', 3)
    doc.table(['Contrôle', 'Type', 'Écran ou composant', 'Formules'], [32, 26, 28, 14], controls)
  }
  const usages = [...app.sources, ...app.collections].flatMap((s) =>
    s.usages.map((u) => [lines(sourceLabel(s), u.mode), locationName(u), u.columns?.join(', ') ?? '']),
  )
  if (usages.length) {
    doc.heading('Accès aux données', 3)
    doc.table(['Source et opération', 'Emplacement', 'Champs repérés'], [28, 44, 28], usages)
  }
}

function workflow(doc: Docx, flow: Flow, context: WordContext) {
  const ids = new Map(flow.steps.map((s, i) => [s.id, String(i + 1)]))
  // Une écriture peut lire plusieurs sources, y compris d’autres colonnes de sa propre table.
  const accesses = new Map<string, Map<string, { label: string; columns: Set<string> }>>()
  for (const l of context.explorer.nodes.get(flow.id)!.outgoing) {
    if (l.to.kind !== 'Données' || l.target.scope !== 'flows' || !l.target.stepId) continue
    const id = l.target.stepId
    const key = l.action + '/' + l.to.id
    if (!accesses.has(id)) accesses.set(id, new Map())
    const groups = accesses.get(id)!
    if (!groups.has(key))
      groups.set(key, { label: join(l.action, sourceLabel(l.to)), columns: new Set() })
    const access = groups.get(key)!
    for (const column of l.columns) access.columns.add(column)
  }
  const rows = flow.steps.map((s, i) => {
    const after = s.after
      .map((edge) => 'n° ' + ids.get(edge.id) + ' · ' + condition(edge.statuses))
      .join('\n')
    const block = s.parentId ? join('Bloc n° ' + ids.get(s.parentId), s.branch) : ''
    const timing = triggerTiming(s, context.snapshot.revisions[flow.id + '/' + s.id])
    const sources = Array.from(accesses.get(s.id)?.values() ?? [], ({ label, columns }) =>
      join(label, [...columns].join(', ')),
    )
    return [
      String(i + 1),
      lines(s.name, join(s.trigger ? 'Déclencheur' : '', s.type)),
      lines(
        s.table ? undefined : s.connector,
        s.operation,
        ...sources,
        timing?.interval
          ? (timing.periodic ? 'Intervalle de ' : 'Fréquence de vérification · ') + timing.interval
          : '',
      ),
      lines(
        block,
        s.invalidAfter
          ? lines(after, 'Dépendance à vérifier')
          : after || (!block && !s.trigger ? 'Début du flux' : ''),
      ),
    ]
  })
  doc.heading('Inventaire des étapes', 3)
  doc.table(
    ['N°', 'Étape et type', 'Opération et champs', 'Bloc et prérequis'],
    [7, 35, 30, 28],
    rows,
    65,
  )
}

function dictionary(doc: Docx, source: DataSource, group: string) {
  doc.heading(sourceLabel(source))
  doc.text(
    join(
      group,
      source.kind,
      source.logicalName !== source.name ? source.logicalName : '',
      source.inferred ? 'Source déduite' : '',
    ),
    true,
    !!source.columns.length,
  )
  if (!source.columns.length) return doc.text('Aucune colonne identifiable dans l’export.')
  doc.table(
    ['Colonne et nom logique', 'Type', 'Origine', 'Propriétés'],
    [36, 20, 22, 22],
    source.columns.map((c) => [
      lines(c.name, c.logicalName !== c.name ? c.logicalName : ''),
      lines(c.type, c.inferred ? 'Déduit' : ''),
      lines(originLabels[c.origin], c.estimated ? 'Estimée' : ''),
      lines(
        c.primary ? 'Clé primaire' : '',
        c.required ? 'Obligatoire' : '',
        c.target ? 'Vers ' + c.target : '',
      ),
    ]),
  )
}

function entries(doc: Docx, items: Pick<Entry, 'name' | 'detail'>[]) {
  doc.table(
    ['Élément', 'Contexte'],
    [35, 65],
    items.map((e) => [e.name, e.detail]),
  )
}
function configuration(doc: Docx, { info, explorer }: WordContext) {
  const parameters = [...explorer.nodes.values()].filter((n) => n.kind === 'Paramètre')
  if (!parameters.length && !info.connectors.length && !info.fixed.length) return
  doc.chapter('Configuration', 'Connexions et paramètres')
  doc.text(
    'Associer les connexions aux comptes de la cible et vérifier les valeurs propres à chaque environnement. Les valeurs de configuration sont omises.',
  )
  if (info.connectors.length) {
    doc.heading('Connecteurs repérés')
    doc.text(info.connectors.map((c) => c.name).join('  ·  '))
  }
  if (parameters.length) {
    doc.heading('Variables et paramètres')
    doc.table(
      ['Nom', 'Nature', 'Utilisation repérée'],
      [32, 30, 38],
      parameters.map((p) => [p.name, p.subtitle, unique(p.incoming.map((l) => l.from.name))]),
    )
  }
  if (info.fixed.length) {
    doc.heading('Valeurs fixes à revoir')
    entries(doc, info.fixed)
  }
}
function review(doc: Docx, { snapshot: { audit }, info, checked }: WordContext) {
  const items = [...audit.flows, ...(audit.apps ?? []), ...dataGroups(audit).flatMap((g) => g.sources)]
  const issues = items.flatMap((item) => item.findings.map((f) => ({ name: item.name, f })))
  const suggestions = audit.flows.flatMap((flow) => {
    const ids = new Map(flow.steps.map((s, i) => [s.id, String(i + 1)]))
    return (flow.optimizations ?? []).map((o) => [
      lines(
        optimizationTitles[o.kind],
        flow.name,
        'N° ' + o.stepIds.map((id) => ids.get(id)).join(', '),
      ),
      lines(o.detail, o.recommendation),
    ])
  })
  if (
    issues.length ||
    suggestions.length ||
    info.duplicates.length ||
    info.delegation.length ||
    info.unused.length
  ) {
    doc.chapter('Recommandations', 'Priorités et maintenance')
    for (const level of priorities) {
      const rows = issues.filter(({ f }) => f.severity === level)
      if (!rows.length) continue
      doc.heading(severities[level] + (rows.length > 1 ? 's' : '') + ' · ' + rows.length)
      const groups = new Map<string, { name: string; f: (typeof rows)[number]['f']; paths: string[] }>()
      for (const { name, f } of rows) {
        const key = JSON.stringify([name, f.rule, f.title, f.detail, f.recommendation])
        const group = groups.get(key) ?? { name, f, paths: [] }
        if (f.path !== name) group.paths.push(f.path)
        groups.set(key, group)
      }
      doc.table(
        ['Règle et composant', 'Constat', 'Action recommandée'],
        [27, 33, 40],
        Array.from(groups.values(), ({ name, f, paths }) => [
          lines(f.rule, name, paths.join('\n')),
          lines(f.title, f.detail),
          f.recommendation,
        ]),
      )
    }
    if (suggestions.length) {
      doc.heading('Optimisations des flux à tester · Hors score')
      doc.table(['Piste et étapes', 'Vérification proposée'], [36, 64], suggestions)
    }
    if (info.delegation.length) {
      doc.heading('Risques de délégation')
      entries(doc, info.delegation)
    }
    if (info.duplicates.length) {
      doc.heading('Réutilisation des formules Power Fx')
      entries(
        doc,
        info.duplicates.map((d) => ({
          name: d.name,
          detail: lines(d.detail, d.occurrences.map((o) => join(o.detail, o.name)).join('\n')),
        })),
      )
    }
    if (info.unused.length) {
      doc.heading('Usages à confirmer')
      entries(doc, info.unused)
    }
  }
  doc.chapter('Déploiement', 'Vérifications manuelles')
  doc.text(
    'État des vérifications cochées dans l’auditeur au moment de l’export. La validation finale relève de l’équipe qui assure la mise en production.',
  )
  doc.heading(count(checked.length, 'vérification') + ' sur ' + info.checks.length)
  doc.table(
    ['État', 'Vérification', 'Points à contrôler'],
    [16, 31, 53],
    info.checks.map((c, i) => [checked.includes(i) ? 'Validé' : 'À faire', c.title, c.detail]),
  )
  doc.heading('Suivi de la livraison')
  doc.table(
    ['Information', 'À compléter par l’équipe'],
    [37, 63],
    [
      'Environnement cible',
      'Responsable et date',
      'Résultat des tests',
      'Procédure de retour arrière',
      'Décision de mise en production',
    ].map((k) => [k, '']),
  )
}

export async function documentationWord(context: WordContext, signal?: AbortSignal, date = new Date()) {
  const {
    snapshot: { audit },
  } = context
  const apps = audit.apps ?? []
  const doc = new Docx()
  const maxFigures = 40
  let figures = 0,
    omitted = 0
  async function illustrate(make: () => Promise<Diagram | undefined>) {
    signal?.throwIfAborted()
    let diagram: Diagram | undefined
    if (figures < maxFigures) {
      try {
        diagram = await make()
      } catch {
        /* L’inventaire textuel reste disponible. */
      }
    }
    signal?.throwIfAborted()
    if (diagram) {
      doc.figure(diagram)
      figures++
    } else {
      omitted++
      doc.text(
        (figures >= maxFigures
          ? 'Limite de ' + maxFigures + ' schémas atteinte.'
          : 'Schéma indisponible.') + ' Consultez les tableaux de cette section.',
        true,
      )
    }
  }
  signal?.throwIfAborted()
  await architecture(doc, context, illustrate)
  if (apps.length) doc.chapter('Applications Power Apps', 'Navigation et contrôles')
  for (const [index, app] of apps.entries()) {
    signal?.throwIfAborted()
    doc.heading(app.name, 2, index > 0)
    doc.text(
      join(
        count(app.pages.filter((p) => p.kind === 'Écran').length, 'écran'),
        count(app.formulas, 'formule'),
        app.format,
      ),
    )
    if (
      app.pages.some((p) => p.destinations.length) ||
      [...app.sources, ...app.collections].some((s) => s.usages.length)
    )
      await illustrate(() => canvasDiagram(app))
    application(doc, app)
  }
  if (audit.flows.length) doc.chapter('Flux Power Automate', 'Déclencheurs et étapes')
  for (const [index, flow] of audit.flows.entries()) {
    if (index && index % 10 === 0) await new Promise((resolve) => setTimeout(resolve, 0))
    doc.heading(flow.name, 2, index > 0)
    doc.text(
      join(
        count(flow.steps.filter((s) => !s.trigger).length, 'action'),
        count(flow.findings.length, 'constat'),
        'Score de ' + flow.score + ' / 100',
      ),
    )
    if (flow.steps.length) await illustrate(() => flowDiagram(flow))
    workflow(doc, flow, context)
  }
  const sources = [
    ...dataGroups(audit).flatMap((g) => g.sources.map((s) => ({ group: g.name, source: s }))),
    ...apps.flatMap((a) => a.collections.map((source) => ({ group: a.name, source }))),
  ]
  const additional = [...context.explorer.nodes.values()].filter(
    (n) => n.kind === 'Données' && !n.source,
  )
  if (sources.length || additional.length) {
    doc.chapter('Dictionnaire de données', 'Schémas et relations')
    doc.text(
      'Les types déduits et les origines estimées reposent sur les usages visibles. Un champ absent peut être utilisé de façon dynamique.' +
        (apps.some((a) => a.collections.length)
          ? ' Le total des sources en couverture exclut les collections locales.'
          : ''),
    )
    for (const item of sources) dictionary(doc, item.source, item.group)
    if (additional.length) {
      doc.heading('Sources repérées uniquement dans les flux')
      doc.table(
        ['Source', 'Flux', 'Champs repérés'],
        [30, 34, 36],
        additional.map((n) => [
          sourceLabel(n),
          unique(n.incoming.map((l) => l.from.name)),
          [...n.columns].join(', '),
        ]),
      )
    }
  }
  configuration(doc, context)
  review(doc, context)
  signal?.throwIfAborted()
  const sourceCount = [...context.explorer.nodes.values()].filter((n) => n.kind === 'Données').length
  const subtitle = join(
    audit.version ? 'Version ' + audit.version : '',
    date.toLocaleDateString('fr-FR', { dateStyle: 'long' }),
  )
  const file = await doc.build(
    audit.name,
    subtitle,
    [
      [apps.length, apps.length > 1 ? 'Applications' : 'Application'],
      [audit.flows.length, 'Flux'],
      [sourceCount, sourceCount > 1 ? 'Sources' : 'Source'],
      [context.info.findings.length, context.info.findings.length > 1 ? 'Constats' : 'Constat'],
    ],
    signal,
  )
  return { file, omitted }
}
