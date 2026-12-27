import { useState } from 'react'
import { ArrowRight, Database, PanelsTopLeft } from 'lucide-react'
import { DiagramView } from './Documentation'
import { appDiagram } from './core/documentation'
import type { CanvasApp } from './core/model'
import './canvas.css'

export interface CanvasProps {
  apps: CanvasApp[]
  app: CanvasApp
  change: (id: string) => void
  choose: (index: number) => void
}

export function AppPicker({ apps, app, change }: Omit<CanvasProps, 'choose'>) {
  return (
    <>
      <PanelsTopLeft size={20} />
      <select
        value={app.id}
        aria-label="Application Power Apps"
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
}: CanvasProps & { findings: () => void }) {
  const pages = app.pages
  const screens = pages.filter((p) => p.kind === 'Écran').length
  const [pageIndex, go] = useState(
    Math.max(
      0,
      pages.findIndex((p) => p.kind === 'Écran'),
    ),
  )
  const page = pages[pageIndex]
  const sources = app.sources
  return (
    <div className="documentation apps">
      <div className="doc-select">
        <AppPicker app={app} apps={apps} change={change} />
        <span>{app.score}/100</span>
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
          <ol className="inventory">
            {page.controls.map((c, i) => (
              <li key={i}>
                <span>{i + 1}</span>
                <div>
                  <strong>{c.name}</strong>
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
