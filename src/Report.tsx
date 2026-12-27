import { useState, useRef, useEffect, useMemo } from 'react'
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Download,
  FileText,
  FileJson,
  CircleHelp,
  ListChecks,
  Workflow,
  CheckCircle2,
  BookOpen,
  AlertTriangle,
  Search,
  Lightbulb,
  ArrowUpRight,
  CircleCheckBig,
} from 'lucide-react'
import type { Category, Audit, Flow, Severity } from './core/model'
import { axes, categories, levels, priorities, download } from './catalog'
import { markdown } from './core/documentation'
import Documentation from './Documentation'

type Props = { audit: Audit; demo: boolean; reset: () => void; rules: () => void }
type Tab = 'findings' | 'flows' | 'docs'

function ExportMenu({ audit }: { audit: Audit }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    function outside(e: Event) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', escape)
    window.addEventListener('pointerdown', outside)
    return () => {
      window.removeEventListener('keydown', escape)
      window.removeEventListener('pointerdown', outside)
    }
  }, [open])
  return (
    <div
      className="export"
      ref={ref}
      onBlur={(e) => {
        if (!ref.current?.contains(e.relatedTarget)) setOpen(false)
      }}
    >
      <button className="button primary" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Download />
        Exporter
        <ChevronDown />
      </button>
      {open && (
        <div className="menu card">
          <button
            onClick={() => {
              download(markdown(audit), 'audit-flux.md', 'text/markdown')
              setOpen(false)
            }}
          >
            <FileText /> Rapport Markdown
          </button>
          <button
            onClick={() => {
              download(JSON.stringify(audit, null, 2), 'audit-flux.json', 'application/json')
              setOpen(false)
            }}
          >
            <FileJson /> Résultats JSON
          </button>
          <p>Les deux fichiers incluent les noms des flux et des actions. Vérifiez-les avant partage.</p>
        </div>
      )}
    </div>
  )
}

function Summary({
  flows,
  rules,
  filter,
}: {
  flows: Flow[]
  rules: () => void
  filter: (axis: Category) => void
}) {
  const mean = (key?: Category) =>
    Math.round(flows.reduce((sum, f) => sum + (key ? f.scores[key] : f.score), 0) / flows.length)
  const score = mean()
  const count = priorities.map((key) =>
    flows.reduce((sum, flow) => sum + flow.findings.filter((f) => f.severity === key).length, 0),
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
            Score global <CircleHelp size={15} />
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

export default function Report({ audit, demo, reset, rules }: Props) {
  const [tab, selectTab] = useState<Tab>('findings')
  const [flow, selectFlow] = useState('')
  const [axis, setAxis] = useState<Category | ''>('')
  const [severity, setSeverity] = useState<Severity | ''>('')
  const [query, search] = useState('')
  const [limit, more] = useState(40)
  const { flows } = audit
  const results = useMemo(
    () =>
      flows
        .flatMap((f) => f.findings.map((issue) => ({ issue, flow: f })))
        .sort((a, b) => priorities.indexOf(a.issue.severity) - priorities.indexOf(b.issue.severity)),
    [flows],
  )
  const filtered = useMemo(
    () =>
      results.filter(
        ({ issue, flow: f }) =>
          (!axis || issue.category === axis) &&
          (!severity || issue.severity === severity) &&
          (!flow || f.id === flow) &&
          (!query ||
            [issue.path, issue.title, f.name, issue.rule]
              .join(' ')
              .toLowerCase()
              .includes(query.trim().toLowerCase())),
      ),
    [query, axis, severity, flow, results],
  )
  function clear() {
    setAxis('')
    setSeverity('')
    search('')
    selectFlow('')
    more(40)
  }
  function open(id: string, next: Tab) {
    clear()
    selectFlow(id)
    selectTab(next)
  }
  const tabs = [
    ['findings', 'Constats', ListChecks, results.length],
    ['flows', 'Flux', Workflow, flows.length],
    ['docs', 'Documentation', BookOpen, null],
  ] as const
  const filtering = Boolean(axis || severity || query || flow)
  return (
    <main className="report wrap">
      <div className="topline">
        <button className="link" onClick={reset}>
          <ArrowLeft />
          Nouvel audit
        </button>
        {demo && <span className="badge info">Démonstration</span>}
      </div>
      <div className="heading">
        <div>
          <h1>{audit.name}</h1>
          <p>
            {flows.length} flux analysé{flows.length > 1 ? 's' : ''} · {actions(flows)}
          </p>
        </div>
        <ExportMenu audit={audit} />
      </div>
      {audit.warnings.map((w) => (
        <p className="notice" role="alert" key={w}>
          <AlertTriangle size={18} />
          {w}
        </p>
      ))}
      <Summary
        flows={flows}
        rules={rules}
        filter={(key) => {
          open('', 'findings')
          setAxis(key)
        }}
      />
      <section className="card workspace">
        <div className="tabs">
          {tabs.map(([key, label, Icon, n]) => (
            <button key={key} aria-pressed={tab === key} onClick={() => selectTab(key)}>
              <Icon />
              {label}
              {n !== null && <span>{n}</span>}
            </button>
          ))}
        </div>
        {tab === 'flows' ? (
          <FlowList flows={flows} open={open} />
        ) : tab === 'docs' ? (
          <Documentation
            flow={flows.find((f) => f.id === flow) ?? flows[0]}
            flows={flows}
            change={selectFlow}
          />
        ) : (
          <>
            <div className="controls">
              <label className="search">
                <Search size={16} />
                <input
                  aria-label="Rechercher un constat"
                  type="search"
                  placeholder="Rechercher une action, une règle…"
                  value={query}
                  onChange={(e) => {
                    search(e.target.value)
                    more(40)
                  }}
                />
              </label>
              <select
                aria-label="Flux"
                value={flow}
                onChange={(e) => {
                  selectFlow(e.target.value)
                  more(40)
                }}
              >
                <option value="">Tous les flux</option>
                {flows.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Axe"
                value={axis}
                onChange={(e) => {
                  setAxis(e.target.value as Category | '')
                  more(40)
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
                  setSeverity(e.target.value as Severity | '')
                  more(40)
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
                {filtered.length} résultat{filtered.length > 1 ? 's' : ''}
                <button className="link" onClick={clear}>
                  Effacer les filtres
                </button>
              </div>
            )}
            {!filtered.length ? (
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
                {filtered.slice(0, limit).map(({ flow: f, issue }, i) => {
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
                        <button className="link" onClick={() => open(f.id, 'docs')}>
                          Voir le diagramme du flux <ArrowUpRight />
                        </button>
                      </div>
                    </details>
                  )
                })}
                {filtered.length > limit && (
                  <button className="button secondary more" onClick={() => more((n) => n + 40)}>
                    Afficher plus de constats
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </section>
      <div className="end-note">
        <CheckCircle2 size={16} />
        Analyse statique locale. Confirmez les résultats par une revue et des tests d’exécution.
      </div>
    </main>
  )
}
function actions(flows: Flow[]) {
  const n = flows.reduce((sum, f) => sum + f.steps.filter((s) => !s.trigger).length, 0)
  return n + ' action' + (n > 1 ? 's' : '')
}
