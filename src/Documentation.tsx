import { useView } from './navigation'
import { useEffect, useRef, useState } from 'react'
import { Download, ZoomIn, ZoomOut, LoaderCircle, FileCode, Network, Waypoints } from 'lucide-react'
import { diagram } from './core/documentation'
import type { Flow } from './core/model'
import { download } from './catalog'

interface Props {
  impact: (id: string) => void
  stepId?: string
  flow: Flow
  flows: Flow[]
  change: (id: string) => void
}

export function DiagramView({
  source,
  name,
  app = false,
}: {
  source: string
  name: string
  app?: boolean
}) {
  const file = app ? 'application' : 'flux'

  const [graph, setGraph] = useState<{ url: string; svg: string; width: number } | null>(null)
  const [error, setError] = useState(false)
  const [fit, setFit] = useState(100)
  const [manual, zoom] = useState<number>()
  const scale = manual ?? fit
  const frame = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = frame.current
    if (!app || !element || !graph) return
    const observer = new ResizeObserver(([entry]) => {
      const percent = Math.floor((100 * entry.contentRect.width) / graph.width)
      setFit(Math.max(25, Math.min(100, percent)))
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [app, graph])
  useEffect(() => {
    let released = false,
      url = ''
    import('./render')
      .then((mod) => mod.render(source))
      .then((output) => {
        if (released) return
        url = URL.createObjectURL(new Blob([output.svg], { type: 'image/svg+xml' }))
        zoom(undefined)
        setError(false)
        setGraph({ ...output, url })
      })
      .catch(() => {
        if (!released) setError(true)
      })
    return () => {
      released = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [source, app])
  return (
    <>
      <div className="bar">
        <div>
          <button
            className="icon-btn"
            disabled={scale <= 25}
            aria-label="Réduire"
            onClick={() => zoom(Math.max(25, scale - 25))}
          >
            <ZoomOut />
          </button>
          <button title="Taille réelle" onClick={() => zoom(100)}>
            {scale} %
          </button>
          <button
            className="icon-btn"
            aria-label="Agrandir"
            disabled={scale >= 250}
            onClick={() => zoom(Math.min(250, scale + 25))}
          >
            <ZoomIn />
          </button>
        </div>
        <div>
          <button className="link" onClick={() => download(source, file + '.mmd')}>
            <FileCode />
            Mermaid
          </button>
          <button
            className="link"
            disabled={!graph}
            onClick={() => graph && download(graph.svg, file + '.svg', 'image/svg+xml')}
          >
            <Download />
            SVG
          </button>
        </div>
      </div>
      <div
        ref={frame}
        className="canvas"
        tabIndex={0}
        role="region"
        aria-label={app ? 'Carte de l’application' : 'Diagramme du flux'}
      >
        {error ? (
          <p role="alert">Rendu impossible. Téléchargez le code Mermaid pour examiner le graphe.</p>
        ) : graph ? (
          <img
            alt={'Diagramme de ' + name}
            src={graph.url}
            style={{ width: Math.min(16000, (graph.width * scale) / 100) }}
          />
        ) : (
          <LoaderCircle className="spin" />
        )}
      </div>
      <p className="caption">
        {app
          ? 'Les flèches indiquent la navigation et les pointillés les sources utilisées.'
          : 'Les flèches indiquent les dépendances. Les pointillés marquent l’entrée dans une branche ou un bloc.'}{' '}
        L’aperçu affiche jusqu’à 60 éléments et 110 liens.
      </p>
    </>
  )
}

export default function Documentation({ flow, flows, change, stepId, impact }: Props) {
  const { view, edit, go } = useView()
  const limit = Math.max(view.steps ?? 50, flow.steps.findIndex((s) => s.id === stepId) + 1)
  const byId = new Map(flow.steps.map((s) => [s.id, s.name]))
  function stepLink(id: string) {
    return (
      <button className="step-link" onClick={() => go({ scope: 'flows', id: flow.id, stepId: id })}>
        {byId.get(id)?.replaceAll('_', ' ')}
      </button>
    )
  }
  return (
    <div className="documentation">
      <div className="doc-select">
        <Waypoints size={20} />
        <select
          aria-label="Flux à documenter"
          value={flow.id}
          onChange={(e) => {
            change(e.target.value)
          }}
        >
          {flows.map((f) => (
            <option value={f.id} key={f.id}>
              {f.name}
            </option>
          ))}
        </select>
        <span>{flow.score}/100</span>
        <button className="link" onClick={() => impact(flow.id)}>
          <Network />
          Voir l’impact
        </button>
      </div>
      <div className="doc-grid">
        <div>
          <h3>Diagramme du flux</h3>
          <DiagramView key={flow.id} source={diagram(flow)} name={flow.name} />
        </div>
        <div>
          <h3>Inventaire · {flow.steps.length} étapes</h3>
          <ol className="inventory">
            {flow.steps.slice(0, limit).map((s, i) => (
              <li key={s.id} className={stepId === s.id ? 'highlight' : undefined}>
                <span>{i + 1}</span>
                <div>
                  <strong>{s.name.replaceAll('_', ' ')}</strong>
                  <p>
                    {[s.trigger ? 'Déclencheur' : '', s.type, s.connector, s.operation]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {s.parentId && (
                    <p>
                      Bloc · {stepLink(s.parentId)} {s.branch && ' · ' + s.branch}
                    </p>
                  )}
                  {s.invalidAfter && <p>Dépendance à vérifier</p>}
                  {s.after.map((item) => (
                    <p key={item.id}>
                      Après {stepLink(item.id)} ({item.statuses.join(', ')})
                    </p>
                  ))}
                </div>
              </li>
            ))}
          </ol>
          {flow.steps.length > limit && (
            <button className="link" onClick={() => edit({ steps: limit + 50 })}>
              Afficher plus d’étapes
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
