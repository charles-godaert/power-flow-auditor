import { useView } from './navigation'
import { ArrowRight, Network, Database, PanelsTopLeft } from 'lucide-react'
import { DiagramView } from './Documentation'
import { appDiagram } from './core/documentation'
import type { CanvasApp, DataGroup, Location } from './core/model'
import './canvas.css'

export interface CanvasProps<T extends DataGroup = CanvasApp> {
  apps: T[]
  app: T
  change: (id: string) => void
  choose: (index: number) => void
}

export function AppPicker({ apps, app, change }: Omit<CanvasProps<DataGroup>, 'choose'>) {
  return (
    <>
      <PanelsTopLeft size={20} />
      <select
        value={app.id}
        aria-label={apps.some((a) => a.id === 'tables') ? 'Groupe de sources' : 'Application Power Apps'}
        onChange={(e) => change(e.target.value)}
      >
        {apps.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>
    </>
  )
}

export default function CanvasReport({
  apps,
  app,
  change,
  choose,
  findings,
  location,
  impact,
}: CanvasProps & { impact: () => void; location?: Location; findings: () => void }) {
  const pages = app.pages
  const screens = pages.filter((p) => p.kind === 'Écran').length
  const { view, visit } = useView()
  const pageIndex =
    view.page ??
    Math.max(
      0,
      pages.findIndex((p) => (location ? p.name === location.page : p.kind === 'Écran')),
    )
  function go(index: number) {
    if (index !== pageIndex && index >= 0) visit({ ...view, page: index, target: undefined })
  }
  const page = pages[pageIndex]
  const sources = app.sources
  return (
    <div className="documentation apps">
      <div className="doc-select">
        <AppPicker app={app} apps={apps} change={change} />
        <span>{app.score}/100</span>
        <button
          className="link"
          onClick={() => visit({ scope: 'overview', overview: 'fx', fxApp: app.id }, 'section')}
        >
          Power Fx <ArrowRight />
        </button>
        <button className="link" onClick={impact}>
          <Network />
          Voir l’impact
        </button>
        <button className="link" onClick={findings}>
          {app.findings.length} constat{app.findings.length > 1 ? 's' : ''} <ArrowRight />
        </button>
      </div>
      <p className="app-stats">
        {screens} écran{screens > 1 ? 's' : ''} · {pages.reduce((n, p) => n + p.controls.length, 0)}{' '}
        contrôles · {app.formulas} propriétés · {app.format}
      </p>
      <div className="doc-grid">
        <div>
          <h3>Navigation et sources</h3>
          <DiagramView app name={app.name} source={appDiagram(app)} />
        </div>
        <div>
          <h3>Explorer les écrans et composants</h3>
          <select
            className="page-select"
            aria-label="Écran ou composant"
            value={pageIndex}
            onChange={(e) => go(Number(e.target.value))}
          >
            {pages.map((p, i) => (
              <option key={i} value={i}>
                {p.kind} · {p.name}
              </option>
            ))}
          </select>
          <div className="page-links">
            {sources.map(
              (s, i) =>
                s.usages.some((u) => u.page === page.name) && (
                  <button className="chip" key={i} onClick={() => choose(i)}>
                    <Database size={15} />
                    {s.name}
                  </button>
                ),
            )}
            {app.collections.map(
              (collection, i) =>
                collection.usages.some((u) => u.page === page.name) && (
                  <span className="badge info" key={'collection-' + i}>
                    Collection · {collection.name}
                  </span>
                ),
            )}
            {page.destinations.map((dest) => (
              <button
                className="link"
                key={dest}
                onClick={() => go(pages.findIndex((p) => p.name === dest))}
              >
                <ArrowRight />
                {dest}
              </button>
            ))}
          </div>
          {location?.page === page.name && !location.control && (
            <p className="highlight">
              {page.name} · {location.property || page.kind}
            </p>
          )}
          <ol className="inventory">
            {page.controls.map((c, i) => (
              <li
                key={i}
                className={
                  location?.page === page.name && location.control === c.name ? 'highlight' : undefined
                }
              >
                <span>{i + 1}</span>
                <div>
                  <strong>{c.name}</strong>
                  {location?.page === page.name && location.control === c.name && location.property && (
                    <b className="property-tag"> · {location.property}</b>
                  )}
                  <p>
                    {c.type} · {c.formulas} propriété{c.formulas > 1 ? 's' : ''}
                  </p>
                </div>
              </li>
            ))}
          </ol>
          {!page.controls.length && <p>Aucun contrôle sur cet élément.</p>}
        </div>
      </div>
    </div>
  )
}
