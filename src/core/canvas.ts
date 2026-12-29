import type { Revisions } from './revisions'
import { dataFindings } from './dataRules'
import { parse } from 'yaml'
import { decode, type ArchiveEntry } from './archive'
import { fields, safeLabel, str } from './labels'
import type { CanvasApp } from './model'
import { analyzeApp, type Control, type Page } from './powerfx'
import { SourceIndex } from './sources'

const yaml = /(^|\/)src\/.*\.pa\.yaml$/i
const controls = /(^|\/)(controls|components)\/[^/]+\.json$/i
const metadata = /(^|\/)(properties|(?:references\/)?datasources|datasources\/[^/]+)\.json$/i
export function hasCanvasSource(entries: ArchiveEntry[]) {
  return entries.some((e) => yaml.test(e.path) || controls.test(e.path))
}

function control(name: string, value: unknown, legacy: boolean, depth = 0): Control {
  if (depth > 40) throw new RangeError()
  const item = fields(value)
  const type = legacy
    ? str(fields(item.Template).Name) || str(item.Type)
    : str(item.Control).split('@')[0]
  const properties: Record<string, string> = Object.create(null)
  const children: Control[] = []
  if (legacy && Array.isArray(item.Rules)) {
    for (const raw of item.Rules) {
      const rule = fields(raw)
      if (str(rule.Property) && str(rule.InvariantScript))
        properties[str(rule.Property)] = str(rule.InvariantScript)
    }
  } else {
    for (const [key, formula] of Object.entries(fields(item.Properties)))
      if (typeof formula === 'string') properties[key] = formula
  }
  if (Array.isArray(item.Children)) {
    for (const child of item.Children) {
      if (legacy) children.push(control(str(fields(child).Name), child, true, depth + 1))
      else
        for (const [key, data] of Object.entries(fields(child)))
          children.push(control(key, data, false, depth + 1))
    }
  }
  return { name, type: type || 'Contrôle', properties, children }
}

function readPages(input: unknown, legacy: boolean): Page[] {
  const root = fields(input)
  const pages: Page[] = []
  if (legacy) {
    const parent = fields(root.TopParent)
    if (!str(parent.Name)) return []
    const node = control(str(parent.Name), parent, true)
    const kind = /^(appinfo|app)$/i.test(node.type)
      ? 'Application'
      : /component/i.test(node.type)
        ? 'Composant'
        : 'Écran'
    pages.push({ ...node, kind })
  } else {
    if (root.App && typeof root.App === 'object')
      pages.push({ ...control('App', root.App, false), kind: 'Application' })
    for (const key of ['Screens', 'ComponentDefinitions']) {
      for (const [name, data] of Object.entries(fields(root[key]))) {
        if (data && typeof data === 'object')
          pages.push({ ...control(name, data, false), kind: key === 'Screens' ? 'Écran' : 'Composant' })
      }
    }
  }
  return pages
}

export function readCanvas(
  entries: ArchiveEntry[],
  fallback: string,
  id: string,
  budget: { remaining: number },
  revisions?: Revisions,
) {
  const modern = entries.some((e) => yaml.test(e.path))
  const files = entries.filter((e) => (modern ? yaml : controls).test(e.path) || metadata.test(e.path))
  budget.remaining -= files.reduce((total, file) => total + file.size, 0)
  if (budget.remaining < 0 || files.length > 1000 || files.some((e) => e.size > 16 * 1024 * 1024))
    throw new RangeError()
  const pages: Page[] = []
  const index = new SourceIndex()
  const warnings: string[] = []
  let name = fallback
  let incomplete = false
  let partialSources = false
  for (const entry of files) {
    const isMeta = metadata.test(entry.path)
    let input: unknown
    try {
      const text = decode(entry.read())
      input = yaml.test(entry.path)
        ? parse(text, {
            schema: 'failsafe',
            maxAliasCount: 0,
            logLevel: 'silent',
            resolveKnownTags: false,
          })
        : JSON.parse(text)
    } catch {
      if (isMeta) partialSources = true
      else incomplete = true
      continue
    }
    if (!isMeta) {
      const parsed = readPages(input, !modern)
      if (!parsed.length) incomplete = true
      pages.push(...parsed)
    } else if (/(^|\/)properties\.json$/i.test(entry.path)) {
      const props = fields(input)
      name =
        str(props.DisplayName) ||
        str(props.Name)
          .replace(/\.msapp$/i, '')
          .replaceAll('+', ' ') ||
        name
      index.references(props)
    } else index.metadata(input)
  }
  if (
    !pages.length ||
    !pages.some((p) => p.children.length || Object.keys(p.properties).length || p.kind === 'Écran')
  )
    throw new Error('Aucun écran ni propriété Power Apps lisible.')
  if (incomplete)
    warnings.push('Certaines définitions Power Apps sont illisibles. Le score est partiel.')
  if (!pages.some((p) => p.kind === 'Écran'))
    warnings.push('Aucun écran présent. Seules les propriétés disponibles sont analysées.')
  if (partialSources)
    warnings.push('Certaines métadonnées des sources sont illisibles. Le schéma peut être incomplet.')
  const app: CanvasApp = {
    id,
    name: safeLabel(name),
    format: modern ? 'pa.yaml' : 'Controls JSON',
    pages: [],
    sources: [],
    collections: [],
    formulas: 0,
    findings: [],
    score: 100,
    scores: { quality: 100, performance: 100, security: 100, reliability: 100 },
  }
  analyzeApp(app, pages, index, revisions)
  // Le type d'une référence peut être précisé par un ClearCollect sur un autre écran.
  for (const source of index.sources) {
    if (source.kind === 'Collection') app.collections.push(source)
    else {
      source.findings = dataFindings(source)
      app.sources.push(source)
    }
  }
  if (!app.formulas)
    warnings.push('Aucune formule lisible. Le score ne couvre que la structure de l’application.')
  return { app, warnings }
}
