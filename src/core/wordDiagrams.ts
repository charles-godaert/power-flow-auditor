import { sourceLabel, type Explorer } from './explore'
import type { CanvasApp, Flow, Step } from './model'

export type Diagram = { png: Uint8Array; width: number; height: number; caption: string }

const width = 630
const scale = 3
const navy = '#102744'
const blue = '#145ECB'
const teal = '#00786F'
const pale = '#EFF4FA'
const mint = '#E5F5F2'
const muted = '#405873'
const white = '#FFFFFF'

// Coordonnées en pixels de mise en page. Seule l'image PNG est suréchantillonnée.
class Drawing {
  clipped = false
  constructor(private ctx: CanvasRenderingContext2D) {}

  box(x: number, y: number, w: number, h: number, color: string, radius = 7) {
    const c = this.ctx
    c.fillStyle = color
    c.beginPath()
    c.roundRect(x, y, w, h, radius)
    c.fill()
  }

  text(value: string, x: number, y: number, w: number, color: string, size: number, bold = false) {
    const c = this.ctx
    c.fillStyle = color
    c.font = (bold ? '700 ' : '500 ') + size + 'px Inter, sans-serif'
    c.textBaseline = 'middle'
    if (c.measureText(value).width > w) {
      this.clipped = true
      const chars = Array.from(value).slice(0, 100)
      while (chars.length && c.measureText(chars.join('') + '…').width > w) chars.pop()
      value = chars.join('').trimEnd() + '…'
    }
    c.fillText(value, x, y)
  }

  arrow(x: number, y: number, toX: number, toY: number, dotted: boolean, across = false) {
    const c = this.ctx
    c.save()
    c.translate(toX, toY)
    if (across) c.rotate(-Math.PI / 2)
    const dx = across ? toY - y : x - toX
    const dy = across ? x - toX : y - toY
    c.strokeStyle = c.fillStyle = dotted ? teal : blue
    c.lineWidth = 1.65
    c.lineJoin = 'round'
    c.setLineDash(dotted ? [3, 2] : [])
    c.beginPath()
    c.moveTo(dx, dy)
    c.lineTo(dx, dy / 2)
    c.lineTo(0, dy / 2)
    c.lineTo(0, -5)
    c.stroke()
    c.beginPath()
    c.moveTo(-4, -6)
    c.lineTo(0, 0)
    c.lineTo(4, -6)
    c.fill()
    c.restore()
  }
}

async function render(
  height: number,
  caption: string,
  draw: (d: Drawing) => void,
): Promise<Diagram | undefined> {
  if (typeof document === 'undefined') return
  const canvas = document.createElement('canvas')
  canvas.width = width * scale
  canvas.height = height * scale
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  try {
    await document.fonts?.ready
    ctx.scale(scale, scale)
    ctx.fillStyle = white
    ctx.fillRect(0, 0, width, height)
    const drawing = new Drawing(ctx)
    draw(drawing)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) return
    const png = new Uint8Array(await blob.arrayBuffer())
    if (drawing.clipped) caption += ' Certains libellés sont abrégés.'
    return { png, width, height, caption }
  } finally {
    canvas.width = 0
  }
}

const statuses = new Map([
  ['Succeeded', 'Succès'],
  ['Failed', 'Échec'],
  ['TimedOut', 'Délai dépassé'],
  ['Skipped', 'Étape ignorée'],
])
function detail(step: Step, numbers: Map<string, number>, parallel: boolean, numbered?: string[]) {
  const links = step.after.map(({ id, statuses: when }) => {
    const states = when.map((s) => statuses.get(s) ?? 'État inconnu').join(' ou ')
    if (numbered) return 'n° ' + numbers.get(id) + (states === 'Succès' ? '' : ' (' + states + ')')
    return step.after.length > 1 ? 'n° ' + numbers.get(id) + ' (' + states + ')' : states
  })
  if (numbered && links.length) return 'Après ' + links.join(', ')
  if (numbered && step.parentId)
    return ['Bloc n° ' + numbers.get(step.parentId), step.branch].filter(Boolean).join(' · ')
  if (numbered) return 'Déclencheurs ' + numbered.map((id) => 'n° ' + numbers.get(id)).join(', ')
  const dependency = links.length > 1 ? 'Après ' + links.join(', ') : links[0]
  if (parallel && dependency && !step.branch) return dependency
  return [
    step.trigger ? 'Déclencheur' : step.branch,
    dependency !== 'Succès' && dependency,
    step.operation || step.type,
  ]
    .filter(Boolean)
    .join(' · ')
}

export function flowLayout(flow: Flow) {
  const triggers = flow.steps.filter((s) => s.trigger).map((s) => s.id)
  const nodes = flow.steps
    .filter((step) => !step.invalidAfter)
    .map((step) => ({
      step,
      from: step.after.length
        ? step.after.map((a) => a.id)
        : step.parentId
          ? [step.parentId]
          : step.trigger
            ? []
            : triggers,
    }))
  // Classer par dépendance réelle, même si les étapes ne sont pas dans l'ordre d'exécution.
  // Une branche qui ne tient pas dans la figure ne doit pas produire de lien artificiel.
  const rows: (typeof nodes)[] = []
  const shown = new Map<string, number>()
  const numbered = new Set<number>()
  while (rows.length < 7) {
    const level = rows.length
    const row = nodes
      .filter(({ from }) =>
        level === 0
          ? !from.length
          : from.every((id) => shown.has(id)) && from.some((id) => shown.get(id) === level - 1),
      )
      .slice(0, 3)
    if (!row.length) break
    // Aligner chaque branche sur ses prédécesseurs sans modifier les numéros d'inventaire.
    // Si deux jonctions se croisent forcément, indiquer les numéros au lieu de confondre les traits.
    const parents = rows.at(-1)
    if (parents && parents.length > 1 && row.length > 1) {
      const positions = (node: (typeof row)[number]) =>
        parents.flatMap(({ step }, i) => (node.from.includes(step.id) ? [i] : []))
      row.sort(
        (a, b) => positions(a)[0] - positions(b)[0] || positions(a).at(-1)! - positions(b).at(-1)!,
      )
      if (row.some((node, i) => i > 0 && positions(row[i - 1]).at(-1)! > positions(node)[0]))
        numbered.add(level)
    }
    for (const { step } of row) shown.set(step.id, level)
    rows.push(row)
  }
  return { rows, shown, nodes, numbered }
}

export async function flowDiagram(flow: Flow): Promise<Diagram | undefined> {
  const { rows, shown, nodes, numbered } = flowLayout(flow)
  if (!rows.length) return
  const numbers = new Map(flow.steps.map((s, i) => [s.id, i + 1]))
  const gap = 18
  const h = Math.min(47, Math.floor((350 - 10 + gap) / rows.length) - gap)
  const height = 10 + rows.length * (h + gap) - gap
  let caption =
    shown.size < flow.steps.length
      ? 'Aperçu partiel, ' +
        shown.size +
        (shown.size === 1 ? ' étape sur ' : ' étapes sur ') +
        flow.steps.length +
        '. '
      : ''
  if (nodes.length < flow.steps.length) caption += 'Les étapes aux dépendances invalides sont omises. '
  caption += 'Les numéros renvoient à l’inventaire.'
  if (numbered.size) caption += ' Les numéros des prérequis remplacent les flèches qui se croiseraient.'
  if (nodes.some(({ step }) => shown.has(step.id) && step.parentId && !step.after.length))
    caption +=
      ' Les pointillés indiquent l’entrée dans un bloc. Une flèche pleine issue du bloc suppose sa fin.'
  if (
    nodes.some(
      ({ step, from }) =>
        shown.has(step.id) && from.some((id) => shown.get(id)! < shown.get(step.id)! - 1),
    )
  )
    caption += ' Les liens entre niveaux non consécutifs sont omis.'

  return render(height, caption, (d) => {
    const centers = new Map<string, number>()
    for (const [level, row] of rows.entries()) {
      const y = 5 + level * (h + gap)
      const w = row.length === 1 ? 394 : (width - 18 * row.length) / row.length
      for (const [index, { step, from }] of row.entries()) {
        const previous = from.filter((id) => shown.get(id) === level - 1)
        const center =
          row.length === 1 && previous.length === 1
            ? Math.max(w / 2 + 9, Math.min(width - w / 2 - 9, centers.get(previous[0])!))
            : ((index + 0.5) * width) / row.length
        centers.set(step.id, center)
        const entry = !!step.parentId && !step.after.length
        if (!numbered.has(level))
          for (const id of previous) d.arrow(centers.get(id)!, y - gap, center, y, entry)
        const x = center - w / 2
        const mid = y + h / 2
        const color = step.trigger ? white : entry ? teal : blue
        d.box(x, y, w, h, step.trigger ? navy : entry ? mint : pale)
        const number = String(numbers.get(step.id)).padStart(2, '0')
        const badge = 12 + number.length * 7
        const offset = 18 + badge
        d.box(x + 9, mid - 12, badge, 24, color, 6)
        d.text(number, x + 15, mid, badge - 6, step.trigger ? navy : white, 11, true)
        d.text(
          step.name.replaceAll('_', ' '),
          x + offset,
          mid - 7,
          w - offset - 7,
          step.trigger ? white : navy,
          row.length === 3 ? 11.5 : 13,
          true,
        )
        d.text(
          detail(step, numbers, row.length > 1, numbered.has(level) ? from : undefined),
          x + offset,
          mid + 8,
          w - offset - 7,
          step.trigger ? '#D1E6FF' : entry ? teal : muted,
          11,
        )
      }
    }
  })
}

type Link = { name: string; label: string; data: boolean }

export async function canvasDiagram(app: CanvasApp): Promise<Diagram | undefined> {
  const pages = new Map(app.pages.map((p) => [p.name, p]))
  const links = new Map<string, Link[]>()
  for (const page of app.pages) {
    const targets = [...new Set(page.destinations)].filter((name) => pages.has(name))
    links.set(
      page.name,
      targets.map((name) => ({ name, label: 'Navigation', data: false })),
    )
  }
  for (const source of [...app.sources, ...app.collections]) {
    const modes = new Map<string, Set<string>>()
    for (const usage of source.usages) {
      if (!modes.has(usage.page)) modes.set(usage.page, new Set())
      modes.get(usage.page)!.add(usage.mode)
    }
    for (const [page, modesUsed] of modes)
      links.get(page)?.push({
        name: sourceLabel(source),
        label: source.kind + ' · ' + [...modesUsed].join(', '),
        data: true,
      })
  }
  return connections(
    links,
    (name) => {
      const page = pages.get(name)!
      const n = page.controls.length
      return page.kind + ' · ' + n + (n > 1 ? ' contrôles' : ' contrôle')
    },
    'Les flèches pleines indiquent la navigation et les pointillés les données utilisées.',
  )
}

export async function architectureDiagram(explorer: Explorer) {
  const links = new Map<string, Link[]>()
  const labels = new Map<string, string>()
  for (const node of explorer.nodes.values()) {
    if (!node.target || (node.kind !== 'Application' && node.kind !== 'Flux')) continue
    const groups = new Map<string, Set<string>>()
    for (const edge of node.outgoing) {
      if (edge.to.kind === 'Paramètre') continue
      const actions = groups.get(edge.to.id) ?? new Set<string>()
      actions.add(edge.action)
      groups.set(edge.to.id, actions)
    }
    const items: Link[] = []
    for (const [id, actions] of groups) {
      const target = explorer.nodes.get(id)!
      const type = target.kind === 'Flux' ? target.subtitle : target.kind
      items.push({
        name: sourceLabel(target),
        label: type + ' · ' + [...actions].join(', '),
        data: target.kind === 'Données',
      })
    }
    labels.set(node.id, node.subtitle)
    links.set(
      node.id,
      items.sort((a, b) => Number(a.data) - Number(b.data)),
    )
  }
  return connections(
    links,
    (id) => labels.get(id)!,
    'Les traits pleins indiquent les appels de flux ou de connecteurs. Les pointillés relient les composants aux données.',
    (id) => explorer.nodes.get(id)!.name,
  )
}

function connections(
  links: Map<string, Link[]>,
  subtitle: (id: string) => string,
  legend: string,
  title: (id: string) => string = (id) => id,
) {
  // Répartir la place entre les composants avant de détailler les usages d’un seul élément.
  const origins = [...links].filter(([, items]) => items.length)
  if (!origins.length) return
  const total = origins.reduce((sum, [, items]) => sum + items.length, 0)
  const visible = origins.slice(0, 7).map(([id, items]) => ({ id, items, count: 0 }))
  let remaining = Math.min(7, total)
  while (remaining)
    for (const origin of visible)
      if (remaining && origin.count < origin.items.length) {
        origin.count++
        remaining--
      }
  const height = Math.min(total, 7) * 48 + visible.length * 6 + 4
  let caption = total > 7 ? 'Aperçu partiel, 7 liens sur ' + total + '. ' : ''
  caption += legend
  return render(height, caption, (d) => {
    let y = 5
    for (const { id, items, count } of visible) {
      const mid = y + count * 24
      d.box(6, mid - 22, 216, 44, navy)
      d.text(title(id), 19, mid - 7, 190, white, 13, true)
      d.text(subtitle(id), 19, mid + 9, 190, '#D1E6FF', 11)
      for (const { name, label, data } of items.slice(0, count)) {
        d.arrow(222, mid, 282, y + 24, data, true)
        d.box(282, y + 3, 342, 42, data ? mint : pale)
        d.text(name, 296, y + 17, 315, navy, 13, true)
        d.text(label, 296, y + 32, 315, data ? teal : blue, 11)
        y += 48
      }
      y += 6
    }
  })
}
