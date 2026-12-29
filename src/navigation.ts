import { createContext, useContext, useLayoutEffect, useRef, useState } from 'react'
import type { Category, Severity } from './core/model'
import type { Destination } from './core/explore'

export type Scope = Destination['scope'] | 'compare' | 'overview'
export type Tab = 'findings' | 'list' | 'docs' | 'screens'
export type View = {
  scope: Scope
  target?: Destination
  tab?: Tab
  overview?: 'summary' | 'fx' | 'review' | 'deploy'
  recipe?: boolean
  review?: 'none' | 'unresolved' | 'delegation' | 'duplicates' | 'fixed' | 'unused'
  graph?: boolean
  graphKind?: string
  graphQuery?: string
  zoom?: number
  mapLists?: {
    usedBy?: boolean
    uses?: boolean
    direct?: number
    indirect?: number
    outgoing?: number
  }
  fxApp?: string
  reviewApp?: string
  fxQuery?: string
  overviewLists?: Record<string, number>
  inventoryOpen?: boolean
  sourceKind?: string
  selected?: string
  axis?: Category | ''
  severity?: Severity | ''
  query?: string
  tipLimit?: number
  tipActions?: Record<string, number>
  limit?: number
  steps?: number
  page?: number
  maskSchema?: boolean
  standard?: boolean
  unknown?: boolean
  checks?: boolean
  grid?: boolean
  columns?: string
}
type Position = 'keep' | 'section' | 'target'
type Entry = {
  view: View
  y: number
  expanded: number[]
  inventory: number
  issue?: number
  link?: number
  table?: [number, number]
  graph?: [number, number]
}
type Controls = {
  view: View
  go: (target: Destination) => void
  edit: (patch: Partial<View>) => void
  visit: (next: View, position?: Position) => void
}
export const Navigation = createContext<Controls | null>(null)
export function useView() {
  const controls = useContext(Navigation)
  if (!controls) throw new Error('Navigation du rapport indisponible.')
  return controls
}

const reportLinks = () =>
  Array.from(
    document.querySelectorAll<HTMLElement>(
      '.report :is(.vitem, .field-jump, .tip-actions button, .access-row)',
    ),
  )
const newEntry = (view: View): Entry => ({ view, y: 0, expanded: [], inventory: 0 })
function capture(entry: Entry) {
  entry.y = window.scrollY
  const issues = Array.from(document.querySelectorAll<HTMLDetailsElement>('.report details.issue'))
  entry.expanded = issues.flatMap((el, i) => (el.open ? [i] : []))
  entry.issue = issues.findIndex((el) => el.contains(document.activeElement))
  entry.link = reportLinks().findIndex((el) => el === document.activeElement)
  const table = document.querySelector('.report .data-scroll')
  const graph = document.querySelector('.graph-area')
  if (graph) entry.graph = [graph.scrollLeft, graph.scrollTop]
  if (table) entry.table = [table.scrollLeft, table.scrollTop]
  entry.inventory = document.querySelector('.report .inventory')?.scrollTop ?? 0
}
function restore(entry: Entry) {
  document.querySelectorAll<HTMLDetailsElement>('.report details.issue').forEach((el, i) => {
    el.open = entry.expanded.includes(i)
    if (i === entry.issue)
      el.querySelector<HTMLElement>('.detail button')?.focus({ preventScroll: true })
  })
  const inventory = document.querySelector('.report .inventory')
  if (inventory) inventory.scrollTop = entry.inventory
  if (entry.link !== undefined && entry.link >= 0)
    reportLinks()[entry.link]?.focus({ preventScroll: true })
  if (entry.graph) document.querySelector('.graph-area')?.scrollTo(...entry.graph)
  if (entry.table) document.querySelector('.report .data-scroll')?.scrollTo(...entry.table)
  window.scrollTo(0, entry.y)
}

// Seul un repère opaque entre dans l'historique du navigateur. Les libellés,
// filtres et emplacements restent en mémoire pendant cet audit.
export function useReportNavigation(first: Scope) {
  const [session] = useState(() => Math.random().toString(36).slice(2))
  const entries = useRef([newEntry({ scope: first })])
  const index = useRef(0)
  const last = useRef(new Map<Scope, View>())
  const [view, setView] = useState<View>(entries.current[0].view)
  const [revision, redraw] = useState(0)
  const position = useRef<Position | 'restore'>('keep')
  const native = useRef(true)
  function show(i: number, mode: typeof position.current) {
    index.current = i
    const next = entries.current[i].view
    last.current.set(next.scope, next)
    position.current = mode
    setView(next)
    redraw((n) => n + 1)
  }
  function move(i: number) {
    if (!entries.current[i] || i === index.current) return
    capture(entries.current[index.current])
    show(i, 'restore')
  }
  useLayoutEffect(() => {
    const previous = history.scrollRestoration
    try {
      history.replaceState({ session, index: 0 }, '')
      history.scrollRestoration = 'manual'
    } catch {
      native.current = false
    }
    function pop(e: PopStateEvent) {
      if (e.state?.session === session) move(e.state.index)
      else if (e.state?.session) {
        // Une entrée d’un audit terminé ne doit jamais rouvrir ses données.
        history.replaceState({ session, index: 0 }, '')
        move(0)
        if (index.current === 0) {
          entries.current.splice(1)
          redraw((n) => n + 1)
        }
      }
    }
    window.addEventListener('popstate', pop)
    return () => {
      history.scrollRestoration = previous
      window.removeEventListener('popstate', pop)
    }
  }, [session])

  useLayoutEffect(() => {
    const mode = position.current
    if (mode === 'restore') return restore(entries.current[index.current])
    if (mode === 'keep') return
    const el =
      mode === 'target'
        ? (document.querySelector<HTMLElement>('.report .highlight') ??
          document.querySelector<HTMLElement>('.report .source-detail, .report .map-view') ??
          document.querySelector<HTMLElement>('.report .doc-select'))
        : document.querySelector<HTMLElement>('.scope-nav')
    if (!el) return
    if (mode === 'section' && el.getBoundingClientRect().top >= 0) return
    el.tabIndex = -1
    el.focus({ preventScroll: true })
    el.scrollIntoView({ block: el.classList.contains('highlight') ? 'center' : 'start' })
  }, [revision])

  function edit(patch: Partial<View>) {
    const entry = entries.current[index.current]
    if (entry.view !== view) return
    entry.view = { ...entry.view, ...patch }
    last.current.set(view.scope, entry.view)
    setView(entry.view)
  }
  function visit(next: View, mode: Position = 'keep') {
    const i = index.current
    capture(entries.current[i])
    last.current.set(view.scope, view)
    entries.current.splice(i + 1, Infinity, newEntry(next))
    if (native.current)
      try {
        history.pushState({ session, index: i + 1 }, '')
      } catch {
        native.current = false
      }
    show(i + 1, mode)
  }
  function switchScope(scope: Scope) {
    if (scope !== view.scope) visit(last.current.get(scope) ?? { scope }, 'section')
  }
  function go(target: Destination) {
    const { scope, id } = target
    visit(
      {
        scope,
        target,
        selected: id,
        tab: scope === 'apps' ? 'screens' : scope === 'flows' ? 'docs' : undefined,
      },
      'target',
    )
  }
  function step(delta: number) {
    if (native.current) history.go(delta)
    else move(index.current + delta)
  }
  return {
    view,
    edit,
    visit,
    go,
    switchScope,
    step,
    previous: entries.current[index.current - 1]?.view,
    next: entries.current[index.current + 1]?.view,
  }
}
