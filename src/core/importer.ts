import { decode, zipIndex } from './archive'
import { readCanvas, hasCanvasSource } from './canvas'
import { analyzeFlow, safeLabel } from './engine'
import type { Audit } from './model'

const MiB = 1024 * 1024
export const MAX_FILE_BYTES = 50 * MiB
const MAX_JSON = 8 * MiB
const MAX_JSON_TOTAL = 32 * MiB
const MAX_FLOWS = 500
const MAX_STEPS = 20_000
const invalidJson = 'JSON illisible. Vérifiez le fichier de définition du flux.'
const tooMany = 'Limite de 500 définitions dépassée. Répartissez les flux entre plusieurs solutions.'
const tooLarge = 'Chaque définition JSON est limitée à 8 Mio.'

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

function label(path: string) {
  const stem = path
    .split(/[/\\]/)
    .pop()!
    .replace(/\.(zip|json|msapp|pa\.yaml)$/i, '')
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

  const budget = { remaining: 64 * MiB }
  let attemptedApps = 0
  let invalidApps = 0
  function canvas(archive: () => ReturnType<typeof zipIndex>, name: string) {
    if (++attemptedApps > 25) throw new Error('Limite de 25 applications dépassée.')
    try {
      const { app, warnings } = readCanvas(archive(), name, 'app-' + attemptedApps, budget)
      audit.apps ??= []
      audit.apps.push(app)
      audit.warnings.push(...warnings.map((w) => app.name + ' · ' + w))
    } catch {
      invalidApps++
    }
  }

  if (/\.pa\.yaml$/i.test(filename)) {
    canvas(() => [{ path: 'Src/Page.pa.yaml', size: bytes.length, read: () => bytes }], audit.name)
  } else if (/\.msapp$/i.test(filename)) {
    const entries = zipIndex(bytes)
    canvas(() => entries, audit.name)
  } else if (/\.json$/i.test(filename)) {
    if (bytes.length > MAX_JSON) throw new Error(tooLarge)
    parse(bytes, audit.name, true)
  } else if (/\.zip$/i.test(filename)) {
    const entries = zipIndex(bytes)
    const manifest = entries.find((entry) => /(^|\/)solution\.xml$/i.test(entry.path))
    if (manifest && manifest.size <= 2 * MiB) {
      const name = solutionName(manifest.read())
      if (name) audit.name = safeLabel(name) || audit.name
    }
    const archives = entries.filter((e) => /\.msapp$/i.test(e.path))
    if (archives.reduce((n, e) => n + e.size, 0) > MAX_FILE_BYTES)
      throw new Error('Les applications .msapp dépassent la limite cumulée de 50 Mio.')
    for (const file of archives)
      canvas(() => zipIndex(file.read()), label(file.path.replace(/_DocumentUri\.msapp$/i, '.msapp')))
    if (!archives.length && hasCanvasSource(entries)) canvas(() => entries, audit.name)

    const json = entries.filter((entry) => /\.json$/i.test(entry.path))
    const workflows = json.filter((entry) =>
      /(^|\/)((workflows|flows)\/[^/]+|definition)\.json$/i.test(entry.path),
    )
    // Exports manuels avec des fichiers JSON seuls, jamais les autres composants
    // d'une solution dont les flux sont déjà identifiables.
    const files =
      workflows.length || manifest || attemptedApps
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
    throw new Error(
      'Sélectionnez une solution .zip, un flux .json ou une application .msapp ou .pa.yaml.',
    )
  }
  if (!audit.flows.length && !audit.apps?.length) {
    if (invalidApps)
      throw new Error(
        'Application canevas illisible ou limites dépassées. Réenregistrez le fichier .msapp dans Power Apps Studio ou vérifiez les sources Src/*.pa.yaml.',
      )
    throw new Error(
      skipped
        ? 'Aucune définition de flux lisible. Vérifiez le format JSON et les limites de 2 000 étapes et 32 niveaux par flux.'
        : 'Aucun flux cloud ni application canevas détectés. Choisissez un fichier .msapp ou une solution ZIP contenant ces composants.',
    )
  }
  if (!audit.flows.length && audit.apps?.length === 1 && !/\.zip$/i.test(filename))
    audit.name = audit.apps[0].name
  if (invalidApps)
    audit.warnings.push(
      `${invalidApps} application(s) ignorée(s) · export illisible ou limites dépassées. Le score est partiel.`,
    )
  if (skipped)
    audit.warnings.push(
      (skipped === 1 ? '1 définition ignorée' : skipped + ' définitions ignorées') +
        ' (format illisible ou limites dépassées). Le score porte uniquement sur les éléments analysés.',
    )
  return audit
}
