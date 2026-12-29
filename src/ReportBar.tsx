import { focusSearch } from './Explore'
import { useEffect, useRef, useState } from 'react'
import { ArrowUp, ChevronDown, ChevronLeft, ChevronRight, Search } from 'lucide-react'
import type { Scope, View } from './navigation'

const titles = {
  overview: 'Vue d’ensemble',
  apps: 'Applications',
  flows: 'Flux',
  data: 'Données',
  map: 'Dépendances',
  compare: 'Comparaison',
}
export default function ReportBar({
  view,
  previous,
  next,
  step,
  switchScope,
  available,
  detail,
}: {
  view: View
  previous?: View
  next?: View
  step: (delta: number) => void
  switchScope: (scope: Scope) => void
  available: Scope[]
  detail: string
}) {
  const [pinned, pin] = useState(false)
  const marker = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => pin(entry.boundingClientRect.top < 0))
    observer.observe(marker.current!)
    return () => observer.disconnect()
  }, [])
  function label(view: View) {
    if (view.scope === 'apps' || view.scope === 'flows') {
      const tabs = {
        findings: 'Constats',
        screens: 'Écrans et contrôles',
        docs: 'Documentation',
        list: 'Liste des flux',
      }
      return titles[view.scope] + ' · ' + tabs[view.tab ?? 'findings']
    }
    return titles[view.scope]
  }
  const back = previous ? 'Retour · ' + label(previous) : 'Retour'
  const forward = next ? 'Suivant · ' + label(next) : 'Suivant'
  return (
    <>
      <div ref={marker} className="nav-anchor" />
      <div
        className={'report-bar' + (pinned ? ' pinned' : '')}
        role="navigation"
        aria-label="Navigation dans le rapport"
      >
        <button
          className="icon-btn"
          disabled={!previous}
          onClick={() => step(-1)}
          aria-label={back}
          title={back}
        >
          <ChevronLeft />
        </button>
        <button
          className="icon-btn"
          disabled={!next}
          onClick={() => step(1)}
          aria-label={forward}
          title={forward}
        >
          <ChevronRight />
        </button>
        <div className="section-picker">
          {titles[view.scope]} <ChevronDown size={14} />
          <select
            aria-label="Aller à la rubrique"
            value={view.scope}
            onChange={(e) => switchScope(e.target.value as Scope)}
          >
            {available.map((key) => (
              <option key={key} value={key}>
                {titles[key]}
              </option>
            ))}
          </select>
        </div>
        {detail && (
          <>
            <ChevronRight size={14} />
            <span className="context-name" title={detail}>
              {detail}
            </span>
          </>
        )}
        <div className="bar-utilities">
          <button
            className="icon-btn"
            aria-label="Accéder à la recherche"
            title="Rechercher dans la solution"
            onClick={focusSearch}
          >
            <Search />
          </button>
          <button
            className="icon-btn"
            aria-label="Haut du rapport"
            title="Haut du rapport"
            onClick={() => window.scrollTo(0, 0)}
          >
            <ArrowUp />
          </button>
        </div>
      </div>
    </>
  )
}
