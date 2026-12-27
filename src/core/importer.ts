import { inflateSync } from 'fflate'
import { analyzeFlow, safeLabel } from './engine'
import type { Audit } from './model'

const MiB = 1024 * 1024
export const MAX_FILE_BYTES = 50 * MiB
const MAX_JSON = 8 * MiB
const MAX_JSON_TOTAL = 32 * MiB
const MAX_FLOWS = 500
const MAX_STEPS = 20_000
const utf8 = new TextDecoder('utf-8', { fatal: true })

const invalidZip = 'Archive ZIP illisible ou endommagée. Exportez à nouveau la solution.'
const invalidJson = 'JSON illisible. Vérifiez le fichier de définition du flux.'
const tooMany = 'Limite de 500 définitions dépassée. Répartissez les flux entre plusieurs solutions.'
const tooLarge = 'Chaque définition JSON est limitée à 8 Mio.'

function decode(data: Uint8Array) {
  if (data[0] === 0xff && data[1] === 0xfe)
    return new TextDecoder('utf-16le', { fatal: true }).decode(data)
  if (data[0] === 0xfe && data[1] === 0xff)
    return new TextDecoder('utf-16be', { fatal: true }).decode(data)
  return utf8.decode(data)
}

// Le nom d'affichage est facultatif. Seuls ces champs de solution.xml sont
// consultés, sans exécuter de parseur XML ni résoudre de DTD.
function solutionName(bytes: Uint8Array): string {
  let xml: string
  try {
    xml = decode(bytes)
  } catch {
    return ''
  }
  const section = /<LocalizedNames\b[^<>]*>/i.exec(xml)
  const labels = section ? xml.slice(section.index).split(/<\/LocalizedNames>/i, 1)[0] : ''
  let name = ''
  for (const [tag] of labels.matchAll(/<LocalizedName\b[^<>]*>/gi)) {
    const description = /\bdescription\s*=\s*(["'])(.*?)\1/i.exec(tag)?.[2]?.trim()
    if (!description) continue
    if (/\blanguagecode\s*=\s*['"]1036['"]/i.test(tag)) {
      name = description
      break
    }
    if (!name) name = description
  }
  name ||= /<UniqueName>([^<>]+)<\/UniqueName>/i.exec(xml)?.[1]?.trim() ?? ''
  return name
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')
}

// Contrôle d'intégrité des fichiers lus, y compris les entrées non compressées.
const table = Uint32Array.from({ length: 256 }, (_, x) => {
  for (let bit = 0; bit < 8; bit++) x = (x >>> 1) ^ (x & 1 ? 0xedb88320 : 0)
  return x
})
function crc32(data: Uint8Array) {
  let crc = 0xffffffff
  for (const byte of data) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8)
  return ~crc >>> 0
}

// Indexer le répertoire central ZIP avant toute décompression. Les applications,
// médias et autres composants de la solution ne sont jamais décompressés.
function zipIndex(data: Uint8Array) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const u16 = (p: number) => view.getUint16(p, true)
  const u32 = (p: number) => view.getUint32(p, true)
  let end = data.length - 22
  const limit = Math.max(0, end - 65535)
  while (end >= limit && (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== data.length)) end--
  if (end < limit) throw new Error(invalidZip)
  const count = u16(end + 10)
  let cursor = u32(end + 16)
  const directoryOffset = cursor
  if (count === 65535 || cursor === 0xffffffff || u32(end + 4) !== 0 || count !== u16(end + 8)) {
    throw new Error('Choisissez un ZIP standard en un seul fichier, sans ZIP64.')
  }
  if (count > 10_000) throw new Error('Une archive est limitée à 10 000 entrées.')
  if (cursor + u32(end + 12) !== end) throw new Error(invalidZip)

  const entries = []
  const seen = new Set<string>()
  let compressedBytes = 0
  for (let index = 0; index < count; index++) {
    if (cursor + 46 > end || u32(cursor) !== 0x02014b50) throw new Error(invalidZip)
    const pos = cursor
    const nameSize = u16(pos + 28)
    cursor += 46 + nameSize + u16(pos + 30) + u16(pos + 32)
    if (cursor > end || nameSize > 2048) throw new Error(invalidZip)
    let path = new TextDecoder().decode(data.subarray(pos + 46, pos + 46 + nameSize))
    try {
      path = decodeURIComponent(path)
    } catch {
      /* Le caractère % peut être littéral. */
    }
    path = path.replaceAll('\\', '/').replace(/^(\.\/)+/, '')
    if (/^(\/|[a-z]:)|(^|\/)\.\.(\/|$)|\0/i.test(path)) throw new Error(invalidZip)
    if (!/(\.json|(^|\/)solution\.xml)$/i.test(path) || /(^|\/)(__MACOSX|\.)/i.test(path)) continue
    if (seen.has(path)) throw new Error('Le ZIP contient plusieurs fichiers au même emplacement.')
    seen.add(path)
    const size = u32(pos + 24)

    function read() {
      const local = u32(pos + 42)
      const method = u16(pos + 10)
      const compressed = u32(pos + 20)
      if (local + 30 > directoryOffset || u32(local) !== 0x04034b50 || u16(local + 8) !== method)
        throw new Error(invalidZip)
      if ((u16(pos + 8) | u16(local + 6)) & 1)
        throw new Error('Choisissez une archive ZIP sans mot de passe.')
      if (method !== 0 && method !== 8)
        throw new Error('Compression non prise en charge. Utilisez un ZIP standard avec Deflate.')
      const start = local + 30 + u16(local + 26) + u16(local + 28)
      compressedBytes += compressed
      if (start + compressed > directoryOffset || compressedBytes > data.length)
        throw new Error(invalidZip)
      const payload = data.subarray(start, start + compressed)
      let output: Uint8Array
      try {
        // Un octet supplémentaire révèle un dépassement de la taille annoncée.
        output = method === 0 ? payload : inflateSync(payload, { out: new Uint8Array(size + 1) })
      } catch {
        throw new Error(invalidZip)
      }
      if (output.length !== size || crc32(output) !== u32(pos + 16)) throw new Error(invalidZip)
      return output
    }
    entries.push({ path, size, read })
  }
  if (cursor !== end) throw new Error(invalidZip)
  return entries
}

function label(path: string) {
  const stem = path
    .split(/[/\\]/)
    .pop()!
    .replace(/\.(zip|json)$/i, '')
    .replace(/[-_]?[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i, '')
  return stem.trim() ? safeLabel(safeLabel(stem).replaceAll('_', ' ')) : ''
}

export function importSolution(bytes: Uint8Array, filename: string): Audit {
  if (bytes.length > MAX_FILE_BYTES) throw new Error('La taille du fichier ne doit pas dépasser 50 Mio.')
  if (bytes.length === 0) throw new Error('Le fichier est vide.')
  const audit: Audit = { name: label(filename) || 'Solution', flows: [], warnings: [] }
  let skipped = 0
  let definitions = 0
  let steps = 0
  function parse(data: Uint8Array, fallbackName: string, standalone = false) {
    let input: unknown
    try {
      input = JSON.parse(decode(data))
    } catch {
      if (standalone) throw new Error(invalidJson)
      skipped++
      return
    }
    const collection =
      input && typeof input === 'object' && 'value' in input && Array.isArray(input.value)
        ? input.value
        : input
    const items: unknown[] = Array.isArray(collection) ? collection : [collection]
    definitions += items.length
    if (definitions > MAX_FLOWS) throw new Error(tooMany)
    for (const item of items) {
      const index = audit.flows.length + 1
      const fallback = items.length === 1 && fallbackName ? fallbackName : 'Flux ' + index
      const flow = analyzeFlow(item, fallback, 'flow-' + index)
      if (!flow) {
        skipped++
        continue
      }
      steps += flow.steps.length
      if (steps > MAX_STEPS)
        throw new Error('Limite de 20 000 étapes dépassée. Importez moins de flux à la fois.')
      audit.flows.push(flow)
    }
  }

  if (/\.json$/i.test(filename)) {
    if (bytes.length > MAX_JSON) throw new Error(tooLarge)
    parse(bytes, audit.name, true)
  } else if (/\.zip$/i.test(filename)) {
    const entries = zipIndex(bytes)
    const manifest = entries.find((entry) => /(^|\/)solution\.xml$/i.test(entry.path))
    if (manifest && manifest.size <= 2 * MiB) {
      const name = solutionName(manifest.read())
      if (name) audit.name = safeLabel(name) || audit.name
    }
    const json = entries.filter((entry) => /\.json$/i.test(entry.path))
    const workflows = json.filter((entry) =>
      /(^|\/)((workflows|flows)\/[^/]+|definition)\.json$/i.test(entry.path),
    )
    // Exports manuels avec des fichiers JSON seuls, jamais les autres composants
    // d'une solution dont les flux sont déjà identifiables.
    const files =
      workflows.length || manifest
        ? workflows
        : json.filter((entry) => !/(^|\/)(manifest|connectionsMap|apisMap)\.json$/i.test(entry.path))
    if (files.length > MAX_FLOWS) throw new Error(tooMany)
    if (files.some((file) => file.size > MAX_JSON)) throw new Error(tooLarge)
    if (files.reduce((sum, file) => sum + file.size, 0) > MAX_JSON_TOTAL)
      throw new Error('Les définitions JSON décompressées dépassent la limite cumulée de 32 Mio.')
    for (const file of files) {
      const name = /(^|\/)definition\.json$/i.test(file.path) ? '' : label(file.path)
      parse(file.read(), name)
    }
  } else {
    throw new Error('Sélectionnez une solution .zip ou une définition de flux .json.')
  }
  if (!audit.flows.length) {
    throw new Error(
      skipped
        ? 'Aucune définition de flux lisible. Vérifiez le format JSON et les limites de 2 000 étapes et 32 niveaux par flux.'
        : 'Aucun flux cloud détecté. Exportez une solution contenant des flux Power Automate ou ouvrez leur définition JSON.',
    )
  }
  if (skipped)
    audit.warnings.push(
      (skipped === 1 ? '1 définition ignorée' : skipped + ' définitions ignorées') +
        ' (format illisible ou limites dépassées). Le score porte uniquement sur les flux analysés.',
    )
  return audit
}
