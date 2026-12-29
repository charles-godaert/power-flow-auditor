import { useMemo, useState, useRef } from 'react'
import { Minus, Plus, Scan, ArrowRight } from 'lucide-react'
import { normalize, type Component } from './core/explore'
import { useView } from './navigation'

const lanes = [['Application'], ['Flux'], ['Données'], ['Connecteur', 'Paramètre']]
const titles = ['Applications', 'Flux', 'Données', 'Configuration']
type Point = { x: number; y: number }
const width = 196,
  height = 68,
  dx = 253,
  dy = 99
function layout(nodes: Component[], query: string, kind: string) {
  const q = normalize(query)
  const matches = nodes.filter(
    (n) => (!kind || n.kind === kind) && (!q || normalize(n.name + ' ' + n.subtitle).includes(q)),
  )
  const focused = !!(q || kind)
  const set = new Set(matches.slice(0, 80))
  if (focused)
    for (const n of set) {
      if (set.size >= 80) break
      if (!matches.includes(n)) continue
      for (const e of [...n.incoming, ...n.outgoing]) {
        if (set.size >= 80) break
        set.add(e.from === n ? e.to : e.from)
      }
    }
  const groups = lanes
    .map((lane, i) => ({ name: titles[i], items: [...set].filter((n) => lane.includes(n.kind)) }))
    .filter((g) => g.items.length)
  const max = Math.max(1, ...groups.map((g) => g.items.length))
  const positions = new Map<Component, Point>()
  groups.forEach((g, i) =>
    g.items.forEach((n, j) =>
      positions.set(n, { x: 22 + dx * i, y: 60 + (j + Math.floor((max - g.items.length) / 2)) * dy }),
    ),
  )
  const links = []
  for (const [a, from] of positions) {
    const ends = new Set(a.outgoing.map((e) => e.to))
    for (const b of ends) {
      const to = positions.get(b)
      if (!to) continue
      const direction = Math.sign(to.x - from.x)
      const x = from.x + (direction >= 0 ? width : 0),
        end = to.x + (direction > 0 ? 0 : width)
      const y = from.y + height / 2,
        ey = to.y + height / 2
      const bend = direction ? (end - x) * 0.55 : 45
      // Les relations entre éléments de même type passent à droite des cartes.
      const gap = ey + (y < ey ? -dy / 2 : dy / 2)
      const path =
        end - x > dx
          ? `M${x} ${y} C${x + 26} ${y} ${x + 15} ${gap} ${x + 42} ${gap} H${end - 40} Q${end - 20} ${gap} ${end - 20} ${(gap + ey) / 2} T${end} ${ey}`
          : direction
            ? `M${x} ${y} C${x + bend} ${y} ${end - bend} ${ey} ${end} ${ey}`
            : `M${x} ${y - 10} C${x + bend} ${y - 10} ${end + bend} ${ey + 10} ${end} ${ey + 10}`
      links.push({ a, b, path })
    }
  }
  return {
    groups,
    positions,
    links,
    matches,
    newWidth: groups.length * dx + 8,
    newHeight: max * dy + 61,
  }
}
export default function Graph({
  nodes,
  choose,
}: {
  nodes: Component[]
  choose: (n: Component) => void
}) {
  const { view, edit } = useView()
  const { graphQuery: query = '', graphKind: kind = '', zoom = 1 } = view
  const [active, focus] = useState<Component>()
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null)
  const { groups, positions, links, matches, newWidth, newHeight } = useMemo(
    () => layout(nodes, query, kind),
    [nodes, query, kind],
  )
  const owners = new Set(matches)
  function reset() {
    box.current?.scrollTo(0, 0)
    focus(undefined)
  }
  function scale(value: number) {
    edit({ zoom: Math.min(1.8, Math.max(0.35, value)) })
  }
  return (
    <>
      <div className="vrow graph-tools">
        <input
          className="vinput"
          aria-label="Rechercher sur la carte"
          type="search"
          value={query}
          placeholder="Composant et voisins…"
          onChange={(e) => {
            reset()
            edit({ graphQuery: e.target.value })
          }}
        />
        <select
          value={kind}
          aria-label="Type sur la carte"
          onChange={(e) => {
            reset()
            edit({ graphKind: e.target.value })
          }}
        >
          <option value="">Tous les types</option>
          {lanes
            .flat()
            .filter((k) => nodes.some((n) => n.kind === k))
            .map((k) => (
              <option key={k}>{k}</option>
            ))}
        </select>
        <div className="vtools">
          <button
            className="icon-btn"
            aria-label="Dézoomer"
            disabled={zoom <= 0.35}
            onClick={() => scale(zoom - 0.15)}
          >
            <Minus />
          </button>
          <button
            onClick={() => {
              reset()
              scale(1)
            }}
            title="Réinitialiser le zoom"
          >
            {Math.round(zoom * 100)} %
          </button>
          <button
            className="icon-btn"
            aria-label="Zoomer"
            disabled={zoom >= 1.8}
            onClick={() => scale(zoom + 0.15)}
          >
            <Plus />
          </button>
          <button
            className="icon-btn"
            aria-label="Ajuster la carte"
            onClick={() => {
              reset()
              scale(Math.min(1, box.current!.clientWidth / newWidth, 560 / newHeight))
            }}
          >
            <Scan />
          </button>
        </div>
      </div>
      <div className="graph-note">
        <span>
          {matches.length} résultat{matches.length > 1 ? 's' : ''} · {positions.size} composants visibles
        </span>
        <span>
          Utilise <ArrowRight size={15} /> Sélectionnez une carte pour voir son impact.
        </span>
      </div>
      {positions.size >= 80 && nodes.length > 80 && (
        <p role="status">Vue limitée à 80 composants. Affinez la recherche pour explorer les autres.</p>
      )}
      <div
        className="graph-area"
        ref={box}
        tabIndex={0}
        role="region"
        aria-label="Carte interactive des composants"
        onPointerDown={(e) => {
          if (e.pointerType !== 'mouse' || e.button !== 0) return
          const b = e.currentTarget
          drag.current = {
            x: e.clientX,
            y: e.clientY,
            left: b.scrollLeft,
            top: b.scrollTop,
            moved: false,
          }
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d || !e.buttons) return
          if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 5) {
            d.moved = true
            e.currentTarget.setPointerCapture(e.pointerId)
          }
          if (d.moved) e.currentTarget.scrollTo(d.left + d.x - e.clientX, d.top + d.y - e.clientY)
        }}
        onPointerUp={() => {
          drag.current = null
        }}
        onPointerCancel={() => {
          drag.current = null
        }}
      >
        {!positions.size ? (
          <p>Aucun composant trouvé.</p>
        ) : (
          <div
            style={{
              width: newWidth * zoom,
              height: newHeight * zoom,
              position: 'relative',
              margin: 'auto',
            }}
          >
            <div
              style={{
                width: newWidth,
                height: newHeight,
                transform: 'scale(' + zoom + ')',
                transformOrigin: '0 0',
              }}
            >
              <svg width={newWidth} height={newHeight} aria-hidden="true">
                <defs>
                  <marker id="arrow" refX="8" refY="4" markerWidth="8" markerHeight="8" orient="auto">
                    <path d="M0 0L8 4L0 8Z" fill="var(--brand)" />
                  </marker>
                </defs>
                {links.map(({ a, b, path }, i) => (
                  <path
                    key={i}
                    d={path}
                    fill="none"
                    stroke="var(--brand)"
                    strokeWidth={active === a || active === b ? 2.4 : 1.5}
                    opacity={active ? (active === a || active === b ? 1 : 0.1) : 0.55}
                    markerEnd="url(#arrow)"
                  />
                ))}
              </svg>
              {groups.map((g, i) => (
                <b key={g.name} style={{ position: 'absolute', top: 19, left: 22 + dx * i }}>
                  {g.name} · {g.items.length}
                </b>
              ))}
              {[...positions].map(([n, { x, y }]) => (
                <button
                  key={n.id}
                  style={{ width, height, left: x, top: y }}
                  className="graph-card"
                  data-kind={n.kind}
                  data-match={owners.has(n)}
                  title={n.name + ' · ' + n.subtitle}
                  onMouseEnter={() => focus(n)}
                  onMouseLeave={() => focus(undefined)}
                  onFocus={() => focus(n)}
                  onBlur={() => focus(undefined)}
                  onClick={() => choose(n)}
                >
                  <strong>{n.name}</strong>
                  <small>{n.subtitle}</small>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <p className="caption">
        Déplacez la carte par glissement ou défilement. Les filtres conservent les voisins directs en
        grisé.
      </p>
    </>
  )
}
