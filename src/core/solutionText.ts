import { decode, zipIndex } from './archive'
import { fileLabel, solutionName } from './solutionName'
import { safeLabel, fields, isRecord } from './labels'
import { zipSync } from 'fflate'
import { parse } from 'yaml'
import { maxSourceBytes, textBytes, type LlmResult, type ExportChoice, type Masking } from './llm'
import { SourceMask } from './llmMask'
import { classify, hasCanvasYaml, xmlSections, type Component } from './solutionComponents'

const encoder = new TextEncoder()

// En l'absence de manifeste ou de dossier Workflows, reconnaître les flux isolés.
export function isFlowFile(text: string) {
  function definition(value: unknown, depth = 0): boolean {
    if (depth > 10) return false
    if (typeof value === 'string') return definition(JSON.parse(value), depth + 1)
    if (!isRecord(value)) return false
    if (isRecord(value.triggers) && isRecord(value.actions)) return true
    const next =
      value.definition ??
      fields(value.properties).definition ??
      value.clientdata ??
      value.clientData ??
      value.workflow ??
      value.properties
    return next !== undefined && definition(next, depth + 1)
  }
  try {
    const data = JSON.parse(text)
    const group = Array.isArray(data?.value) ? data.value : data
    return Array.isArray(group)
      ? group.length > 0 && group.every((item) => definition(item))
      : definition(group)
  } catch {
    return false
  }
}

// Ne pas sérialiser le résultat de JSON.parse : cela modifierait les grands entiers,
// la notation des nombres, les clés répétées et certains échappements.
function compactJson(text: string, data: Uint8Array) {
  try {
    JSON.parse(text)
  } catch {
    return data
  }
  let quoted = false
  let write = 0
  for (let i = 0; i < data.length; i++) {
    const byte = data[i]
    if (quoted && byte === 92) {
      data[write++] = byte
      data[write++] = data[++i]
      continue
    }
    if (byte === 34) quoted = !quoted
    if (!quoted && (byte === 32 || byte === 10 || byte === 13 || byte === 9)) continue
    data[write++] = byte
  }
  return data.subarray(0, write)
}

function compactYaml(text: string, strict: boolean) {
  try {
    // Conserver les expressions et les chaînes multilignes, supprimer l'indentation
    // de structure et les commentaires YAML, sans interpréter de tags ou d'alias.
    const value = parse(text, {
      schema: 'failsafe',
      maxAliasCount: 0,
      logLevel: strict ? 'error' : 'silent',
      resolveKnownTags: false,
    })
    if (value && typeof value === 'object') return JSON.stringify(value)
  } catch {
    // Les dialectes Power Fx plus anciens peuvent contenir du YAML non standard.
  }
  return text
}

const lineBreak = encoder.encode('\n')
type Block = { header: Uint8Array; data: Uint8Array }

// Un composant reste entier dès qu'il tient dans un TXT. Seuls les composants
// individuellement trop grands sont fractionnés, entre deux caractères UTF-8.
function* blocks(path: string[], data: Uint8Array): Generator<Block> {
  const title = '@@ ' + JSON.stringify(path)
  const header = encoder.encode(title + '\n')
  if (header.length + data.length + 1 <= textBytes) {
    yield { header, data }
    return
  }
  let offset = 0
  let part = 1
  while (offset < data.length) {
    const header = encoder.encode(title + ' #' + part++ + '\n')
    let end = Math.min(data.length, offset + textBytes - header.length - 1)
    while (end < data.length && (data[end] & 192) === 128) end--
    if (end <= offset) throw new RangeError()
    yield { header, data: data.subarray(offset, end) }
    offset = end
  }
}

// Les tableaux ne sont alloués qu'à la taille utile, même pour une petite solution.
class TextGroup {
  private size = 0
  private chunks: Uint8Array[] = []
  private parts: Uint8Array[] = []

  private flush() {
    if (!this.size) return
    const part = new Uint8Array(this.size)
    let offset = 0
    for (const chunk of this.chunks) {
      part.set(chunk, offset)
      offset += chunk.length
    }
    this.parts.push(part)
    this.size = 0
    this.chunks = []
  }

  add(path: string[], bytes: Uint8Array) {
    for (const { header, data } of blocks(path, bytes)) {
      const length = header.length + data.length + 1
      if (this.size + length > textBytes) this.flush()
      this.chunks.push(header, data, lineBreak)
      this.size += length
    }
  }

  finish() {
    this.flush()
    return this.parts
  }
}

function archive(filename: string, entries: Record<string, Uint8Array>): LlmResult {
  return {
    file: new Blob([zipSync(entries, { level: 6 })], { type: 'application/zip' }),
    filename,
    entries: Object.keys(entries),
  }
}

// Utiliser la date civile au clic, y compris si la préparation se termine le lendemain.
export function zipStem(name: string, date: Date) {
  const clean = name
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}\p{M}_-]+/gu, '-')
    .replace(/-+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
  // Réserver de la place pour la date et les suffixes des archives supplémentaires.
  const buffer = new Uint8Array(190)
  const { read } = encoder.encodeInto(clean, buffer)
  const slug = clean.slice(0, read).replace(/[-_]+$/g, '') || 'Export'
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((n) => String(n).padStart(2, '0'))
    .join('-')
  return 'solution-LLM-' + slug + '-' + day
}

function packageGroups(groups: Map<Component, TextGroup>, prefix: string) {
  const main: Record<string, Uint8Array> = {}
  const extra: LlmResult[] = []
  for (const [name, group] of groups) {
    const parts = group.finish()
    if (parts.length === 1) main[name + '.txt'] = parts[0]
    else {
      main[name + '-01.txt'] = parts[0]
      for (let i = 1; i < parts.length; i++) {
        const stem = name + '-' + String(i + 1).padStart(2, '0')
        extra.push(archive(prefix + '-' + stem + '.zip', { [stem + '.txt']: parts[i] }))
      }
    }
  }
  if (!groups.size) throw new Error('Aucun composant à exporter.')
  return [archive(prefix + '.zip', main), ...extra]
}

export function solutionExport(
  data: Uint8Array,
  filename: string,
  name?: string,
  date = new Date(),
  options: { selection?: string[]; catalog?: Map<string, ExportChoice>; masking?: Masking } = {},
): LlmResult[] {
  const groups = new Map<Component, TextGroup>()
  const selected = options.selection ? new Set(options.selection) : null
  const mask = options.masking ? new SourceMask(options.masking) : undefined
  if (data.length > maxSourceBytes) throw new RangeError()
  let budget = maxSourceBytes
  let remaining = 20_000
  const skippedApps: string[] = []
  function add(group: Component, paths: string[], content: string) {
    if (!content.length) return
    const id = JSON.stringify([group, paths[0]])
    if (options.catalog) {
      options.catalog.set(id, { id, group, name: safeLabel(paths[0], 'source') })
      return
    }
    if (selected && !selected.has(id)) return
    if (!groups.has(group)) groups.set(group, new TextGroup())
    const path = paths.at(-1)!
    if (mask) {
      groups.get(group)!.add(mask.path(paths), encoder.encode(mask.content(content, path, group)))
    } else {
      const bytes = encoder.encode(content)
      groups.get(group)!.add(paths, /\.json$/i.test(path) ? compactJson(content, bytes) : bytes)
    }
  }

  function store(bytes: Uint8Array, paths: string[], group: Component) {
    const path = paths[paths.length - 1]
    const text = decode(bytes)
    if (!text.trim()) return
    if (/\.xml$/i.test(path)) {
      for (const [key, section] of xmlSections(text, group)) add(key, paths, section)
    } else {
      add(group, paths, /\.ya?ml$/i.test(path) ? compactYaml(text, !!mask) : text)
    }
  }

  function unpack(bytes: Uint8Array, parent: string[], app: boolean) {
    const entries = zipIndex(bytes, 'export')
    remaining -= entries.length
    if (remaining < 0) throw new RangeError()
    const modern = entries.some((e) => hasCanvasYaml(e.path))
    const manual =
      !app && !entries.some((e) => /(^|\/)(?:solution\.xml|workflows\/|flows\/)|\.msapp$/i.test(e.path))
    // Valider toute l'application avant d'ajouter ses fichiers au ZIP.
    const pending: { paths: string[]; content: Uint8Array; group: Component }[] = []
    for (const entry of entries) {
      const nested = !app && /\.msapp$/i.test(entry.path)
      const group = classify(entry.path, app, modern)
      const candidate =
        manual &&
        !group &&
        /^(?:[^/]+\/)*[^/]+\.json$/i.test(entry.path) &&
        !/(^|\/)(?:\.|assets\/|entropy\/|__MACOSX)/i.test(entry.path)
      if (!nested && !group && !candidate) continue
      budget -= entry.size
      if (budget < 0) throw new RangeError()
      const paths = [...parent, entry.path]
      if (nested) {
        try {
          unpack(entry.read(), paths, true)
        } catch {
          if (budget < 0 || remaining < 0) throw new RangeError()
          skippedApps.push(safeLabel(entry.path.split('/').pop()!))
        }
      } else {
        const content = entry.read()
        if (!group) {
          let raw: string
          try {
            raw = decode(content)
          } catch {
            continue
          }
          if (isFlowFile(raw)) store(content, paths, 'flux')
          continue
        }
        if (
          !name &&
          !app &&
          /(^|\/)solution\.xml$/i.test(entry.path) &&
          content.length <= 2 * 1024 * 1024
        ) {
          const manifest = solutionName(content)
          if (manifest) name = safeLabel(manifest)
        }
        if (app) {
          decode(content)
          pending.push({ paths, content, group })
        } else store(content, paths, group)
      }
    }
    if (
      app &&
      !pending.some(
        (p) =>
          decode(p.content).trim() &&
          /(\.(pa|fx)\.yaml$|(^|\/)(controls|components)\/.*\.json$)/i.test(p.paths.at(-1)!),
      )
    ) {
      if (!parent.length) throw new Error('Application sans source lisible.')
      skippedApps.push(safeLabel(parent.at(-1)!.split('/').pop()!))
      return
    }
    for (const item of pending) store(item.content, item.paths, item.group)
  }
  if (/\.(zip|msapp)$/i.test(filename)) unpack(data, [], /\.msapp$/i.test(filename))
  else if (/\.json$/i.test(filename) && !isFlowFile(decode(data))) throw new Error('JSON non reconnu')
  else store(data, [filename], /\.pa\.yaml$/i.test(filename) ? 'applications' : 'flux')
  if (options.catalog) return []
  const result = packageGroups(groups, zipStem(mask ? 'masque' : name || fileLabel(filename), date))
  if (mask?.omittedFiles) result[0].omittedFiles = mask.omittedFiles
  if (skippedApps.length)
    result[0].skippedApps = mask ? skippedApps.map((_, i) => 'Application ' + (i + 1)) : skippedApps
  return result
}
