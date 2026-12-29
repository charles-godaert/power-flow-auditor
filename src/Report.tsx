import { useState, useMemo } from 'react'
import {
  LayoutDashboard,
  ArrowLeft,
  Network,
  GitCompareArrows,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  ListChecks,
  Workflow,
  PanelsTopLeft,
  Database,
  CheckCircle2,
  BookOpen,
  AlertTriangle,
  Search,
  Lightbulb,
  ArrowUpRight,
  CircleCheckBig,
} from 'lucide-react'
import type { Category, Flow, Severity, Assessment, CanvasApp } from './core/model'
import { optimizationTitles } from './core/model'
import { displayName } from './core/labels'
import { axes, categories, levels, priorities } from './catalog'
import Documentation from './Documentation'
import CanvasReport from './CanvasReport'
import DataReport from './DataReport'
import ExportMenu from './Exports'

import { dataGroups } from './core/dataverse'
import { explore, findingTarget, type Destination } from './core/explore'
import type { Snapshot } from './core/compare'
import { GlobalSearch, DependencyMap, type Navigate } from './Explore'
import Comparison from './Comparison'
import { useRecipe } from './Recipe'
import { Navigation, useReportNavigation, useView, type Tab } from './navigation'
import ReportBar from './ReportBar'
import Overview from './Overview'
import { insights } from './core/insights'
import './workspace.css'

type Props = {
  currentVersion: Snapshot
  file: File | null
  reset: () => void
  rules: (scope: 'apps' | 'flows') => void
}

function Summary({
  label,
  items,
  rules,
  filter,
}: {
  label: string
  items: Assessment[]
  rules: () => void
  filter: (axis: Category) => void
}) {
  const mean = (key?: Category) =>
    Math.round(items.reduce((sum, f) => sum + (key ? f.scores[key] : f.score), 0) / items.length)
  const score = mean()
  const count = priorities.map((key) =>
    items.reduce((sum, flow) => sum + flow.findings.filter((f) => f.severity === key).length, 0),
  )
  const total = count.reduce((sum, n) => sum + n, 0)
  return (
    <section className="card overview">
      <div className="overall">
        <div className={'dial ' + (score >= 90 ? 'green' : score >= 70 ? 'blue' : 'orange')}>
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="52" />
            <circle
              className="arc"
              cx="60"
              cy="60"
              r="52"
              pathLength="100"
              strokeDasharray={score + ' 100'}
            />
          </svg>
          <div>
            {score}
            <span>/100</span>
          </div>
        </div>
        <div>
          <button className="score-help" onClick={rules} title="Comprendre le calcul">
            {label} <CircleHelp size={15} />
          </button>
          <p>
            {total === 0 ? 'Aucun constat' : count[0] ? 'À traiter en priorité' : 'Points à vérifier'}
          </p>
          <div className="counts">
            {priorities.map((key, i) => {
              const { icon: Icon, label } = levels[key]
              return (
                <span
                  className={'badge ' + key}
                  key={key}
                  title={label}
                  aria-label={count[i] + ' · ' + label}
                >
                  <Icon />
                  {count[i]}
                </span>
              )
            })}
          </div>
        </div>
      </div>
      <div className="score-grid">
        {axes.map((key) => {
          const { label, icon: Icon } = categories[key],
            value = mean(key)
          return (
            <button
              key={key}
              className={'meter ' + key}
              onClick={() => filter(key)}
              title={'Filtrer les constats · ' + label}
            >
              <span>
                <Icon />
                {label}
                <strong>{value}</strong>
              </span>
              <i>
                <b style={{ width: value + '%' }} />
              </i>
            </button>
          )
        })}
      </div>
    </section>
  )
}

function FlowList({ flows, open }: { flows: Flow[]; open: (id: string, tab: Tab) => void }) {
  return (
    <div className="flow-list">
      {flows.map((flow) => (
        <div key={flow.id} className="flow-line">
          <Workflow />
          <div>
            <strong>{flow.name}</strong>
            <p>
              {actions([flow])} · {flow.findings.length} constat
              {flow.findings.length > 1 ? 's' : ''}
            </p>
          </div>
          <b>{flow.score}/100</b>
          <div className="row-actions">
            <button className="link" onClick={() => open(flow.id, 'findings')}>
              Constats
              <ChevronRight />
            </button>
            <button className="link" onClick={() => open(flow.id, 'docs')}>
              Documentation
              <ArrowUpRight />
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}

export default function Report({ currentVersion, file, reset, rules }: Props) {
  const { audit } = currentVersion
  const explorer = useMemo(() => explore(audit), [audit])
  const groups = dataGroups(audit)
  const { flows, apps = [] } = audit
  const info = useMemo(() => insights(currentVersion, explorer), [currentVersion, explorer])
  const run = useRecipe()
  const [checked, check] = useState<number[]>([])
  const mixed =
    Number(!!apps.length) +
      Number(!!flows.length) +
      Number(!!audit.tables?.length) +
      Number(!!audit.variables?.length) >
    1
  const nav = useReportNavigation(
    mixed
      ? 'overview'
      : apps.length
        ? 'apps'
        : flows.length
          ? 'flows'
          : groups.length
            ? 'data'
            : 'overview',
  )
  const { view, switchScope, go, visit } = nav
  const { scope, target, selected } = view
  const current = apps.find((a) => a.id === selected) ?? apps[0]
  const group =
    groups.find((a) => a.id === selected) ?? groups.find((a) => a.sources.length) ?? groups[0]
  const source = target?.scope === 'data' ? target.index : 0
  const sources = groups.reduce((n, a) => n + a.sources.length, 0)
  const sections = [
    {
      key: 'overview',
      title: 'Vue d’ensemble',
      sub: 'Bilan et outils',
      count: 0,
      Icon: LayoutDashboard,
    },
    { key: 'apps', title: 'Applications', sub: 'Power Apps', count: apps.length, Icon: PanelsTopLeft },
    { key: 'flows', title: 'Flux', sub: 'Power Automate', count: flows.length, Icon: Workflow },
    { key: 'data', title: 'Données', sub: 'Schémas', count: sources, Icon: Database },
    {
      key: 'map',
      title: 'Dépendances',
      sub: 'Carte et impact',
      count: explorer.dependencies,
      Icon: Network,
    },
  ] as const
  const available = sections.filter(
    (s) => s.key === 'overview' || s.key === 'map' || (s.key === 'data' ? groups.length : s.count),
  )
  const flow = flows.find((f) => f.id === selected) ?? flows[0]
  function contextName() {
    if (scope === 'overview' && view.overview === 'deploy' && view.recipe) return 'Cahier de recette'
    if (scope === 'overview')
      return { summary: 'Synthèse', fx: 'Power Fx', review: 'À vérifier', deploy: 'Mise en production' }[
        view.overview ?? 'summary'
      ]
    if (scope === 'data')
      return view.checks ? 'Constats sur les données' : (group.sources[source]?.name ?? group.name)
    if (scope === 'map') return target ? explorer.nodes.get(target.id)?.name : 'Carte et impact'
    if (scope === 'compare') return 'Versions'
    if (view.tab === 'screens') {
      const location = target?.scope === 'apps' ? target.location : undefined
      const screen =
        view.page !== undefined
          ? current.pages[view.page]
          : current.pages.find((p) => p.kind === 'Écran')
      return [current.name, location?.page ?? screen?.name, location?.control]
        .filter(Boolean)
        .join(' › ')
    }
    if (view.tab === 'docs') {
      const step = target?.scope === 'flows' ? flow.steps.find((s) => s.id === target.stepId) : undefined
      return [flow.name, step?.name.replaceAll('_', ' ')].filter(Boolean).join(' › ')
    }
    return view.tab === 'list' ? 'Liste des flux' : 'Constats'
  }
  function closeComparison() {
    nav.step(-1)
  }
  return (
    <Navigation.Provider value={nav}>
      <main className="report wrap">
        <div className="topline">
          <button className="link" onClick={reset}>
            <ArrowLeft />
            Nouvel audit
          </button>
          {!file && <span className="badge info">Démonstration</span>}
        </div>
        <div className="heading">
          <div>
            <h1>{audit.name}</h1>
            <p>
              {(!!apps.length || !!sources) && (
                <>
                  {apps.length > 0 && (
                    <>
                      {apps.length} application{apps.length > 1 ? 's' : ''} canevas ·{' '}
                    </>
                  )}
                  {sources} source
                  {sources > 1 ? 's' : ''}
                  {flows.length > 0 ? ' · ' : ''}
                </>
              )}
              {flows.length > 0 && (
                <>
                  {flows.length} flux analysé{flows.length > 1 ? 's' : ''} · {actions(flows)}
                </>
              )}
            </p>
          </div>
          <ExportMenu file={file} word={{ snapshot: currentVersion, explorer, info, checked }} />
        </div>
        <div className="report-actions">
          <GlobalSearch explorer={explorer} go={go} />
          <button
            className="button secondary"
            aria-pressed={scope === 'compare'}
            onClick={() => (scope === 'compare' ? closeComparison() : switchScope('compare'))}
          >
            <GitCompareArrows />
            Comparer
          </button>
        </div>
        {audit.warnings.map((w) => (
          <p className="notice" role="alert" key={w}>
            <AlertTriangle size={18} />
            {w}
          </p>
        ))}
        <div className="scope-nav" role="group" aria-label="Rubriques du rapport">
          {available.map(({ key, title, sub, count, Icon }) => (
            <button
              key={key}
              className={'scope ' + key}
              aria-pressed={scope === key}
              onClick={() => switchScope(key)}
            >
              <span className="scope-icon">
                <Icon />
              </span>
              <span>
                {title}
                <small>{sub}</small>
              </span>
              {key !== 'overview' && <b>{count}</b>}
            </button>
          ))}
        </div>
        <ReportBar
          {...nav}
          available={[...available.map((s) => s.key), 'compare']}
          detail={contextName() ?? ''}
        />
        <div hidden={scope !== 'compare'}>
          <Comparison demo={!file} current={currentVersion} go={go} close={closeComparison} />
        </div>
        {scope === 'compare' ? null : scope === 'overview' ? (
          <Overview
            snapshot={currentVersion}
            info={info}
            explorer={explorer}
            run={run}
            checked={checked}
            check={check}
          />
        ) : scope === 'map' ? (
          <DependencyMap
            explorer={explorer}
            target={target}
            remember={(target) =>
              visit({ ...view, scope: 'map', target, graph: false, mapLists: undefined })
            }
            go={go}
          />
        ) : scope === 'data' ? (
          <section className="card workspace data-workspace" aria-label="Analyse des données">
            <DataReport
              key={group.id}
              app={group}
              apps={groups}
              column={
                target?.scope === 'data' && target.id === group.id && target.index === source
                  ? target.column
                  : undefined
              }
              impact={(index, column) => {
                const source = group.sources[index]
                const n = explorer.bySource.get(source)
                if (n) go({ scope: 'map', id: n.id, column })
              }}
              change={(id) => visit({ scope: 'data', selected: id })}
              source={source}
              choose={(index) =>
                visit(
                  {
                    ...view,
                    checks: false,
                    columns: undefined,
                    limit: undefined,
                    target: { scope: 'data', id: group.id, index },
                    query: view.checks ? '' : view.query,
                  },
                  view.checks ? 'target' : 'keep',
                )
              }
            />
          </section>
        ) : (
          <AuditWorkspace
            key={scope}
            target={target}
            go={go}
            apps={apps}
            flows={flows}
            scope={scope}
            initialApp={current}
            rules={() => rules(scope)}
            openData={(index) => go({ scope: 'data', id: current.id, index })}
          />
        )}
        <div className="end-note">
          <CheckCircle2 size={16} />
          Analyse statique locale. Confirmez les résultats par une revue et des tests d’exécution.
        </div>
      </main>
    </Navigation.Provider>
  )
}
interface WorkspaceProps {
  scope: 'apps' | 'flows'
  target?: Destination
  go: Navigate
  apps: CanvasApp[]
  initialApp?: CanvasApp
  flows: Flow[]
  rules: () => void
  openData: (source: number) => void
}
function TipActions({
  flowId,
  actions,
}: {
  flowId: string
  actions: { id: string; name: string; original: string }[]
}) {
  const { go, view, edit } = useView()
  const key = flowId + '/' + actions[0].id
  const limit = view.tipActions?.[key] ?? 4
  const term = view.query?.trim().toLowerCase()
  const match = term
    ? actions.findIndex(
        (a) => a.name.toLowerCase().includes(term) || a.original.toLowerCase().includes(term),
      )
    : -1
  const shown = actions.filter((_, index) => index < limit || index === match)
  return (
    <div className="tip-actions">
      {shown.map((a) => (
        <button
          key={a.id}
          title={a.original}
          className="link"
          onClick={() => go({ scope: 'flows', id: flowId, stepId: a.id })}
        >
          {a.name}
          <ArrowUpRight />
        </button>
      ))}
      {actions.length > shown.length && (
        <button
          className="link"
          onClick={() => edit({ tipActions: { ...view.tipActions, [key]: limit + 10 } })}
        >
          Voir la suite ({actions.length - shown.length})
        </button>
      )}
    </div>
  )
}

function AuditWorkspace({
  target,
  go,
  scope,
  apps,
  flows,
  initialApp,
  rules,
  openData,
}: WorkspaceProps) {
  const isApp = scope === 'apps'
  const items = isApp ? apps : flows
  const { view, edit, visit } = useView()
  const { tab = 'findings', selected = '', axis = '', severity = '', query = '', limit = 40 } = view
  const application = apps.find((a) => a.id === selected) ?? initialApp
  const selection = items.find((item) => item.id === selected)
  const results = useMemo(
    () =>
      items
        .flatMap((f) => f.findings.map((issue) => ({ issue, item: f })))
        .sort((a, b) => priorities.indexOf(a.issue.severity) - priorities.indexOf(b.issue.severity)),
    [items],
  )
  const filtered = useMemo(
    () =>
      results.filter(
        ({ issue, item: f }) =>
          (!axis || issue.category === axis) &&
          (!severity || issue.severity === severity) &&
          (!selected || f.id === selected) &&
          (!query ||
            [issue.path, issue.title, f.name, issue.rule]
              .join(' ')
              .toLowerCase()
              .includes(query.trim().toLowerCase())),
      ),
    [query, axis, severity, selected, results],
  )
  const suggestions = useMemo(() => {
    if (isApp || (axis && axis !== 'performance') || severity) return []
    const term = query.trim().toLowerCase()
    return flows.flatMap((flow) => {
      if (!flow.optimizations?.length || (selected && flow.id !== selected)) return []
      const steps = new Map(flow.steps.map((s) => [s.id, s.name]))
      return flow.optimizations.flatMap((tip) => {
        const title = optimizationTitles[tip.kind]
        const actions = tip.stepIds.map((id) => ({
          id,
          name: displayName(steps.get(id)!),
          original: steps.get(id)!,
        }))
        return !term ||
          [
            flow.name,
            title,
            tip.detail,
            tip.recommendation,
            ...actions.flatMap((a) => [a.name, a.original]),
          ]
            .join(' ')
            .toLowerCase()
            .includes(term)
          ? [{ flow, tip, title, actions }]
          : []
      })
    })
  }, [flows, isApp, axis, severity, selected, query])
  const tipLimit = view.tipLimit ?? 0
  function clear() {
    edit({
      axis: '',
      severity: '',
      query: '',
      selected: '',
      limit: 40,
      target: undefined,
      page: undefined,
      steps: undefined,
    })
  }
  function open(id: string, next: Tab) {
    visit({ scope, selected: id, tab: next })
  }
  const tabs = [
    ['findings', 'Constats', ListChecks, selection?.findings.length ?? results.length],
    ...(isApp
      ? [['screens', 'Écrans et contrôles', PanelsTopLeft, null] as const]
      : [
          ['list', 'Liste des flux', Workflow, flows.length] as const,
          ['docs', 'Documentation', BookOpen, null] as const,
        ]),
  ] as const
  const filtering = Boolean(axis || severity || query || selected)
  return (
    <div className={'audit-workspace ' + scope}>
      <Summary
        items={selection ? [selection] : items}
        rules={rules}
        label={
          isApp
            ? selection
              ? 'Score de l’application'
              : 'Score Power Apps'
            : selection
              ? 'Score du flux'
              : 'Score des flux'
        }
        filter={(key) => {
          if (tab === 'findings') edit({ axis: key, limit: 40 })
          else visit({ scope, selected, tab: 'findings', axis: key })
        }}
      />
      <section className="card workspace">
        <div className="tabs">
          {tabs.map(([key, label, Icon, n]) => (
            <button
              key={key}
              aria-pressed={tab === key}
              onClick={() => {
                if (key !== tab) visit({ ...view, tab: key })
              }}
            >
              <Icon />
              {label}
              {n !== null && <span>{n}</span>}
            </button>
          ))}
        </div>
        {tab === 'screens' && application ? (
          <CanvasReport
            key={application.id}
            impact={() => go({ scope: 'map', id: application.id })}
            location={
              target?.scope === 'apps' && target.id === application.id ? target.location : undefined
            }
            apps={apps}
            app={application}
            change={(id) => open(id, 'screens')}
            choose={openData}
            findings={() => open(application.id, 'findings')}
          />
        ) : tab === 'list' ? (
          <FlowList flows={flows} open={open} />
        ) : tab === 'docs' ? (
          <Documentation
            key={selected}
            impact={(id) => go({ scope: 'map', id })}
            stepId={target?.scope === 'flows' && target.id === selected ? target.stepId : undefined}
            flow={flows.find((f) => f.id === selected) ?? flows[0]}
            flows={flows}
            change={(id) => open(id, 'docs')}
          />
        ) : (
          <>
            <div className="controls">
              <label className="search">
                <Search size={16} />
                <input
                  aria-label="Rechercher un constat"
                  type="search"
                  placeholder="Rechercher un constat, une règle…"
                  value={query}
                  onChange={(e) => {
                    edit({ query: e.target.value, limit: 40 })
                  }}
                />
              </label>
              <select
                aria-label={isApp ? 'Application' : 'Flux'}
                value={selected}
                onChange={(e) => {
                  edit({
                    selected: e.target.value,
                    limit: 40,
                    target: undefined,
                    page: undefined,
                    steps: undefined,
                  })
                }}
              >
                <option value="">{isApp ? 'Toutes les applications' : 'Tous les flux'}</option>
                {items.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Axe"
                value={axis}
                onChange={(e) => {
                  edit({ axis: e.target.value as Category | '', limit: 40 })
                }}
              >
                <option value="">Tous les axes</option>
                {axes.map((key) => (
                  <option key={key} value={key}>
                    {categories[key].label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Gravité"
                value={severity}
                onChange={(e) => {
                  edit({ severity: e.target.value as Severity | '', limit: 40 })
                }}
              >
                <option value="">Toutes les gravités</option>
                {priorities.map((key) => (
                  <option key={key} value={key}>
                    {levels[key].label}
                  </option>
                ))}
              </select>
            </div>
            {filtering && (
              <div className="filtered" role="status">
                {filtered.length} {suggestions.length ? 'constat' : 'résultat'}
                {filtered.length > 1 ? 's' : ''}
                <button className="link" onClick={clear}>
                  Effacer les filtres
                </button>
              </div>
            )}
            {suggestions.length > 0 && (
              <div className="flow-tips">
                <button
                  className="tips-toggle"
                  aria-expanded={!!tipLimit}
                  onClick={() => edit({ tipLimit: tipLimit ? 0 : 6 })}
                >
                  <Lightbulb size={18} />
                  <span>
                    {suggestions.length} piste{suggestions.length > 1 ? 's' : ''} d’optimisation
                  </span>
                  <small>Hors score</small>
                  <ChevronDown size={17} />
                </button>
                {suggestions.slice(0, tipLimit).map(({ flow, tip, title, actions }) => (
                  <article key={flow.id + tip.kind + tip.stepIds[0]}>
                    <small>{flow.name}</small>
                    <h3>{title}</h3>
                    <p>
                      {tip.detail} {tip.recommendation}
                    </p>
                    <TipActions flowId={flow.id} actions={actions} />
                  </article>
                ))}
                {!!tipLimit && suggestions.length > tipLimit && (
                  <button className="link" onClick={() => edit({ tipLimit: tipLimit + 6 })}>
                    Afficher plus de pistes
                  </button>
                )}
              </div>
            )}
            {!filtered.length && suggestions.length ? null : !filtered.length ? (
              <div className="empty">
                {filtering ? (
                  <>
                    <Search />
                    <h3>Aucun résultat pour ces filtres</h3>
                  </>
                ) : (
                  <>
                    <CircleCheckBig />
                    <h3>Aucun constat pour les règles appliquées</h3>
                    <p>Complétez la revue par des tests d’exécution.</p>
                  </>
                )}
              </div>
            ) : (
              <div className="issues">
                {filtered.slice(0, limit).map(({ item: f, issue }, i) => {
                  const { icon: Icon, label } = levels[issue.severity]
                  return (
                    <details className="issue" key={f.id + issue.rule + issue.path + i}>
                      <summary>
                        <div className="issue-text">
                          <strong>{issue.title}</strong>
                          <p>
                            {f.name} <ChevronRight size={13} /> {issue.path}
                          </p>
                        </div>
                        <span className={'topic ' + issue.category}>
                          {categories[issue.category].label}
                        </span>
                        <span className={'badge ' + issue.severity}>
                          <Icon />
                          {label}
                        </span>
                        <ChevronDown size={18} />
                      </summary>
                      <div className="detail">
                        <p>
                          <b>{issue.rule}</b> · {issue.detail}
                        </p>
                        <div className="solution">
                          <Lightbulb size={18} />
                          <div>
                            <strong>Recommandation</strong>
                            <p>{issue.recommendation}</p>
                          </div>
                        </div>
                        <button className="link" onClick={() => go(findingTarget(f.id, issue))}>
                          {isApp
                            ? issue.location?.control
                              ? 'Voir le contrôle'
                              : 'Voir l’écran'
                            : issue.stepId
                              ? 'Voir l’étape'
                              : 'Voir le diagramme du flux'}{' '}
                          <ArrowUpRight />
                        </button>
                      </div>
                    </details>
                  )
                })}
                {filtered.length > limit && (
                  <button className="button secondary more" onClick={() => edit({ limit: limit + 40 })}>
                    Afficher plus de constats
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  )
}

function actions(flows: Flow[]) {
  const n = flows.reduce((sum, f) => sum + f.steps.filter((s) => !s.trigger).length, 0)
  return n + ' action' + (n > 1 ? 's' : '')
}
