import { useEffect, useRef, useState, useMemo } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  Database,
  Network,
  PanelsTopLeft,
  Plug,
  Search,
  SlidersHorizontal,
  Workflow,
} from 'lucide-react'
import {
  impact,
  normalize,
  type Component,
  type Explorer,
  type Destination,
  type Link,
} from './core/explore'
import Graph from './Graph'
import { useView } from './navigation'
import { displayName } from './core/labels'
import './explore.css'

export type Navigate = (target: Destination) => void
const icons = {
  Application: PanelsTopLeft,
  Flux: Workflow,
  Données: Database,
  Paramètre: SlidersHorizontal,
  Connecteur: Plug,
}

export function focusSearch() {
  const input = document.getElementById('solution-search') as HTMLInputElement | null
  input?.focus({ preventScroll: true })
  input?.scrollIntoView({ block: 'nearest' })
  input?.select()
}

export function GlobalSearch({ explorer, go }: { explorer: Explorer; go: Navigate }) {
  const [query, setQuery] = useState('')
  const [active, select] = useState(0)
  const [open, show] = useState(false)
  const ref = useRef<HTMLInputElement>(null)
  const origin = useRef<number | null>(null)
  function leaveSearch() {
    show(false)
    setQuery('')
    select(0)
    ref.current?.blur()
    if (origin.current !== null) window.scrollTo(0, origin.current)
    origin.current = null
  }
  const q = normalize(query)
  const results = useMemo(() => {
    if (!q) return []
    // Un nom exact peut se trouver après des dizaines de correspondances partielles.
    const limit = 60
    const exact = [],
      partial = [],
      other = []
    for (const entry of explorer.search) {
      if (!entry.keywords.includes(q)) continue
      if (entry.nameKey === q || entry.logicalKey === q) {
        exact.push(entry)
        if (exact.length === limit) break
      } else if (entry.nameKey.includes(q) || entry.logicalKey?.includes(q)) {
        if (partial.length < limit) partial.push(entry)
      } else if (other.length < limit) other.push(entry)
    }
    return [...exact, ...partial, ...other].slice(0, limit)
  }, [q, explorer])
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === 'k' &&
        !document.querySelector('dialog[open]')
      ) {
        e.preventDefault()
        focusSearch()
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])
  const visible = open && !!q
  useEffect(() => {
    if (visible) document.getElementById('hit-' + active)?.scrollIntoView({ block: 'nearest' })
  }, [active, visible, results])
  function choose(i: number) {
    leaveSearch()
    go(results[i].target)
  }
  return (
    <div
      className="global-search"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) show(false)
      }}
    >
      <label className="search">
        <Search size={17} />
        <input
          ref={ref}
          id="solution-search"
          type="search"
          role="combobox"
          aria-controls="global-results"
          aria-expanded={visible}
          aria-autocomplete="list"
          aria-activedescendant={visible && results.length ? 'hit-' + active : undefined}
          aria-label="Rechercher dans la solution"
          placeholder="Rechercher dans la solution…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            select(0)
            show(true)
          }}
          onFocus={(e) => {
            const rect = e.currentTarget.getBoundingClientRect()
            origin.current = rect.top < 0 || rect.bottom > window.innerHeight ? window.scrollY : null
            show(true)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault()
              leaveSearch()
              return
            }
            if (!visible || !results.length) return
            if (e.key === 'Enter') {
              e.preventDefault()
              choose(active)
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              select((active + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length)
            }
          }}
        />
        {!query && <kbd>Ctrl K</kbd>}
      </label>
      {visible && (
        <div
          className="card hits"
          id="global-results"
          role="listbox"
          aria-label="Résultats de la recherche"
        >
          {!results.length && <p>Aucun résultat. Essayez un nom de colonne, un écran ou une règle.</p>}
          {results.map((r, i) => (
            <button
              id={'hit-' + i}
              key={i}
              role="option"
              aria-selected={i === active}
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(i)}
            >
              <span>
                <strong>{r.name}</strong>
                <small>{r.label}</small>
              </span>
              <ChevronRight size={16} />
            </button>
          ))}
          {results.length === 60 && <p>60 premiers résultats. Précisez votre recherche.</p>}
        </div>
      )}
    </div>
  )
}

function NodeLabel({ node }: { node: Component }) {
  const Icon = icons[node.kind]
  return (
    <>
      <span className="node-icon" data-kind={node.kind}>
        <Icon size={19} />
      </span>
      <span>
        <strong>{node.kind === 'Données' ? displayName(node.name) : node.name}</strong>
        <small>{node.subtitle}</small>
      </span>
    </>
  )
}
function Neighbors({
  nodes,
  select,
  out = false,
}: {
  nodes: Component[]
  select: (n: Component) => void
  out?: boolean
}) {
  const { view, edit } = useView()
  const key = out ? 'uses' : 'usedBy'
  const all = !!view.mapLists?.[key]
  const unique = [...new Set(nodes)]
  return (
    <div className="neighbors">
      <h4>
        {out ? 'Utilise' : 'Utilisé par'} · {unique.length}
      </h4>
      {!unique.length && <p>Aucun lien détecté</p>}
      {unique.slice(0, all ? undefined : 3).map((n) => (
        <button key={n.id} onClick={() => select(n)}>
          <NodeLabel node={n} />
          <ChevronRight size={15} />
        </button>
      ))}
      {unique.length > 3 && (
        <button
          className="link"
          aria-expanded={all}
          onClick={() => edit({ mapLists: { ...view.mapLists, [key]: !all } })}
        >
          {all ? 'Réduire' : '+ ' + (unique.length - 3) + ' autres'}
        </button>
      )}
    </div>
  )
}
function AccessList({
  links,
  go,
  out = false,
  via = false,
}: {
  links: Link[]
  go: Navigate
  out?: boolean
  via?: boolean
}) {
  const { view, edit } = useView()
  const key = out ? 'outgoing' : via ? 'indirect' : 'direct'
  const limit = view.mapLists?.[key] ?? 30
  return (
    <>
      {links.slice(0, limit).map((e, i) => (
        <button key={i} className="access-row" onClick={() => go(e.target)}>
          <span
            className={
              'access ' +
              (e.action === 'Lecture'
                ? 'read-access'
                : e.action === 'Suppression'
                  ? 'delete-access'
                  : '')
            }
          >
            {e.action}
          </span>
          <span>
            <strong>{out ? e.to.name : e.from.name}</strong>
            <small>{e.path}</small>
          </span>
          <span>
            {e.columns.length
              ? e.columns.slice(0, 4).join(', ') + (e.columns.length > 4 ? '…' : '')
              : out
                ? e.to.kind
                : via
                  ? 'Via ' + e.to.name
                  : e.from.kind}
          </span>
          <ArrowUpRight size={17} />
        </button>
      ))}
      {links.length > limit && (
        <button
          className="link"
          onClick={() => edit({ mapLists: { ...view.mapLists, [key]: limit + 30 } })}
        >
          Afficher plus
        </button>
      )}
    </>
  )
}
export function DependencyMap({
  explorer,
  target,
  go,
  remember,
}: {
  explorer: Explorer
  target?: Destination
  go: Navigate
  remember: Navigate
}) {
  const { view, visit } = useView()
  const nodes = useMemo(() => [...explorer.nodes.values()], [explorer])
  const initial = target?.scope === 'map' ? explorer.nodes.get(target.id) : undefined
  const node =
    initial ??
    nodes.find((n) => n.incoming.length && n.outgoing.length) ??
    nodes.find((n) => n.incoming.length) ??
    nodes[0]
  const column = target?.scope === 'map' ? (target.column ?? '') : ''
  function select(n: Component) {
    if (n === node && !column) return
    remember({ scope: 'map', id: n.id })
  }
  const { direct, indirect } = impact(node, column)
  const labels = new Map(node.source?.columns.map((c) => [c.logicalName, c.name]))
  const selected = node.target
  const outgoing = column
    ? node.outgoing.filter((e) => e.target.scope === 'data' && e.target.column === column)
    : node.outgoing
  const other = node.incoming.length - direct.length
  return (
    <section className="card map-view" aria-label="Cartographie des dépendances">
      <div className="explore-title">
        <Network />
        <div>
          <h2>Carte des dépendances</h2>
          <p>Choisissez un composant ou suivez un lien pour explorer ses usages.</p>
        </div>
      </div>
      <div className="vtools graph-tabs">
        <button
          className="chip"
          aria-pressed={!view.graph}
          onClick={() => view.graph && visit({ ...view, graph: false })}
        >
          Impact par composant
        </button>
        <button
          className="chip"
          aria-pressed={!!view.graph}
          onClick={() => !view.graph && visit({ ...view, graph: true })}
        >
          Vue graphique
        </button>
      </div>
      {view.graph ? (
        <Graph
          nodes={nodes}
          choose={(n) =>
            visit(
              {
                ...view,
                graph: false,
                mapLists: n === node && !column ? view.mapLists : undefined,
                target: { scope: 'map', id: n.id },
              },
              'target',
            )
          }
        />
      ) : (
        <>
          <div className="map-pickers">
            <label>
              Composant
              <select value={node.id} onChange={(e) => select(explorer.nodes.get(e.target.value)!)}>
                {Object.keys(icons).map((kind) => {
                  const list = nodes.filter((n) => n.kind === kind)
                  return (
                    !!list.length && (
                      <optgroup label={kind} key={kind}>
                        {list.map((n) => (
                          <option key={n.id} value={n.id}>
                            {n.name} · {n.subtitle}
                          </option>
                        ))}
                      </optgroup>
                    )
                  )
                })}
              </select>
            </label>
            {node.kind === 'Données' && (
              <label>
                Colonne
                <select
                  disabled={!node.columns.size}
                  value={column}
                  onChange={(e) => {
                    remember({ scope: 'map', id: node.id, column: e.target.value })
                  }}
                >
                  <option value="">
                    {node.columns.size ? 'Toutes les colonnes' : 'Aucune colonne identifiée'}
                  </option>
                  {[...node.columns].map((c) => (
                    <option key={c} value={c}>
                      {labels.has(c) && labels.get(c) !== c ? labels.get(c) + ' · ' : ''}
                      {c}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <div className="network" key={node.id + column}>
            <Neighbors nodes={direct.map((e) => e.from)} select={select} />
            <ArrowRight />
            <div className="focal">
              <NodeLabel node={node} />
              {column && <code>{column}</code>}
              {selected && (
                <button
                  className="link"
                  onClick={() => go(selected.scope === 'data' ? { ...selected, column } : selected)}
                >
                  Ouvrir <ArrowUpRight />
                </button>
              )}
            </div>
            <ArrowRight />
            <Neighbors nodes={outgoing.map((e) => e.to)} out select={select} />
          </div>
          <div className="impact" key={node.id + '-' + column}>
            <h3>Analyse d’impact</h3>
            <p>
              En cas de modification de <strong>{column || node.name}</strong>, vérifiez les usages
              suivants.
            </p>
            <h4>Usages directs · {direct.length}</h4>
            {!direct.length && <p>Aucun usage direct identifié dans les fichiers analysés.</p>}
            <AccessList links={direct} go={go} />
            {!!indirect.length && (
              <>
                <h4>Composants indirectement concernés · {indirect.length}</h4>
                <AccessList links={indirect} go={go} via />
              </>
            )}
            {!!other && (
              <p>Autres accès à la source sans référence explicite à cette colonne · {other}</p>
            )}
            {!!outgoing.length && (
              <>
                <h4>Dépendances de ce composant · {outgoing.length}</h4>
                <AccessList links={outgoing} go={go} out />
              </>
            )}
            <p className="caption">
              Liens repérés dans l’export. Les références dynamiques et les composants externes peuvent
              échapper à l’analyse.
            </p>
          </div>
        </>
      )}
    </section>
  )
}
