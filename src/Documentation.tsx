import { useEffect, useState } from 'react'
import { Download, ZoomIn, ZoomOut, LoaderCircle, FileCode, Waypoints } from 'lucide-react'
import { diagram } from './core/documentation'
import type { Flow } from './core/model'
import { download } from './catalog'

interface Props {
  flow: Flow
  flows: Flow[]
  change: (id: string) => void
}

function DiagramView({ flow }: { flow: Flow }) {
  const [graph, setGraph] = useState<{ url: string; svg: string; width: number } | null>(null)
  const [error, setError] = useState(false)
  const [scale, zoom] = useState(100)
  const source = diagram(flow)
  useEffect(() => {
    let released = false,
      url = ''
    import('./render')
      .then((mod) => mod.render(source))
      .then((output) => {
        if (released) return
        url = URL.createObjectURL(new Blob([output.svg], { type: 'image/svg+xml' }))
        setGraph({ ...output, url })
      })
      .catch(() => {
        if (!released) setError(true)
      })
    return () => {
      released = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [source])
  return (
    <>
      <div className="bar">
        <div>
          <button
            className="icon-btn"
            disabled={scale <= 25}
            aria-label="Réduire"
            onClick={() => zoom(scale - 25)}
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
            onClick={() => zoom(scale + 25)}
          >
            <ZoomIn />
          </button>
        </div>
        <div>
          <button className="link" onClick={() => download(source, 'flux.mmd')}>
            <FileCode />
            Mermaid
          </button>
          <button
            className="link"
            disabled={!graph}
            onClick={() => graph && download(graph.svg, 'flux.svg', 'image/svg+xml')}
          >
            <Download />
            SVG
          </button>
        </div>
      </div>
      <div className="canvas" tabIndex={0} role="region" aria-label="Diagramme du flux">
        {error ? (
          <p role="alert">Rendu impossible. Téléchargez le code Mermaid pour examiner le graphe.</p>
        ) : graph ? (
          <img
            alt={'Diagramme de ' + flow.name}
            src={graph.url}
            style={{ width: Math.min(16000, (graph.width * scale) / 100) }}
          />
        ) : (
          <LoaderCircle className="spin" />
        )}
      </div>
      <p className="caption">
        Les flèches indiquent les dépendances. Les pointillés marquent l’entrée dans une branche ou un
        bloc. L’aperçu affiche jusqu’à 60 étapes et 110 liens.
      </p>
    </>
  )
}

export default function Documentation({ flow, flows, change }: Props) {
  const [limit, more] = useState(50)
  const byId = new Map(flow.steps.map((s) => [s.id, s.name]))
  return (
    <div className="documentation">
      <div className="doc-select">
        <Waypoints size={20} />
        <select
          aria-label="Flux à documenter"
          value={flow.id}
          onChange={(e) => {
            change(e.target.value)
            more(50)
          }}
        >
          {flows.map((f) => (
            <option value={f.id} key={f.id}>
              {f.name}
            </option>
          ))}
        </select>
        <span>{flow.score}/100</span>
      </div>
      <div className="doc-grid">
        <div>
          <h3>Diagramme du flux</h3>
          <DiagramView key={flow.id} flow={flow} />
        </div>
        <div>
          <h3>Inventaire · {flow.steps.length} étapes</h3>
          <ol className="inventory">
            {flow.steps.slice(0, limit).map((s, i) => (
              <li key={s.id}>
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
                      Bloc · {byId.get(s.parentId)} {s.branch && ' · ' + s.branch}
                    </p>
                  )}
                  {s.after.map((item) => (
                    <p key={item.id}>
                      Après {byId.get(item.id)} ({item.statuses.join(', ')})
                    </p>
                  ))}
                </div>
              </li>
            ))}
          </ol>
          {flow.steps.length > limit && (
            <button className="link" onClick={() => more(limit + 50)}>
              Afficher plus d’étapes
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
