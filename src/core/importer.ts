import { includeDataverse } from './dataverse'
import { revision, type Revisions } from './revisions'
import { fileLabel, solutionName } from './solutionName'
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

export function importSolution(bytes: Uint8Array, filename: string, revisions?: Revisions): Audit {
  if (bytes.length > MAX_FILE_BYTES) throw new Error('La taille du fichier ne doit pas dépasser 50 Mio.')
  if (bytes.length === 0) throw new Error('Le fichier est vide.')
  const audit: Audit = { name: fileLabel(filename) || 'Solution', flows: [], warnings: [] }
  let skipped = 0
  let definitions = 0
  let steps = 0
  function parse(data: Uint8Array, fallbackName: string, standalone = false, reference?: string) {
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
      const flow = analyzeFlow(item, fallback, 'flow-' + index, revisions)
      if (!flow) {
        skipped++
        continue
      }
      steps += flow.steps.length
      if (steps > MAX_STEPS)
        throw new Error('Limite de 20 000 étapes dépassée. Importez moins de flux à la fois.')
      if (reference && items.length === 1) flow.reference = reference
      audit.flows.push(flow)
    }
  }

  const budget = { remaining: 64 * MiB }
  let attemptedApps = 0
  let invalidApps = 0
  function canvas(archive: () => ReturnType<typeof zipIndex>, name: string) {
    if (++attemptedApps > 25) throw new Error('Limite de 25 applications dépassée.')
    try {
      const { app, warnings } = readCanvas(archive(), name, 'app-' + attemptedApps, budget, revisions)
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
      const bytes = manifest.read()
      const name = solutionName(bytes)
      if (name) {
        const version = /<Version>\s*(\d{1,8}(?:\.\d{1,8}){1,3})\s*<\/Version>/i.exec(decode(bytes))?.[1]
        if (version) audit.version = version
      }
      if (name) audit.name = safeLabel(name) || audit.name
    }
    const archives = entries.filter((e) => /\.msapp$/i.test(e.path))
    if (archives.reduce((n, e) => n + e.size, 0) > MAX_FILE_BYTES)
      throw new Error('Les applications .msapp dépassent la limite cumulée de 50 Mio.')
    for (const file of archives)
      canvas(
        () => zipIndex(file.read()),
        fileLabel(file.path.replace(/_DocumentUri\.msapp$/i, '.msapp')),
      )
    if (!archives.length && hasCanvasSource(entries)) canvas(() => entries, audit.name)

    includeDataverse(audit, entries, revisions)
    const json = entries.filter((entry) => /\.json$/i.test(entry.path))
    const workflows = json.filter((entry) =>
      /(^|\/)((workflows|flows)\/[^/]+|definition)\.json$/i.test(entry.path),
    )
    // Exports manuels avec des fichiers JSON seuls, jamais les autres composants
    // d'une solution dont les flux sont déjà identifiables.
    const files =
      workflows.length || manifest || attemptedApps
        ? workflows
        : json.filter(
            (entry) =>
              !/(^|\/)(manifest|connectionsMap|apisMap|deploymentsettings|environment[_-]?variable[_-]?values?)\.json$/i.test(
                entry.path,
              ),
          )
    if (files.length > MAX_FLOWS) throw new Error(tooMany)
    if (files.some((file) => file.size > MAX_JSON)) throw new Error(tooLarge)
    if (files.reduce((sum, file) => sum + file.size, 0) > MAX_JSON_TOTAL)
      throw new Error('Les définitions JSON décompressées dépassent la limite cumulée de 32 Mio.')
    for (const file of files) {
      const name = /(^|\/)definition\.json$/i.test(file.path) ? '' : fileLabel(file.path)
      parse(
        file.read(),
        name,
        false,
        /([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})\.json$/i.exec(file.path)?.[1],
      )
    }
  } else {
    throw new Error(
      'Sélectionnez une solution .zip, un flux .json ou une application .msapp ou .pa.yaml.',
    )
  }
  // Lier les sites dans cet audit sans exposer leurs URL ni leurs empreintes.
  const sites = new Map<string, string>()
  function anonymize(item: { site?: string }) {
    if (!item.site) return
    if (!sites.has(item.site)) sites.set(item.site, 'Site ' + (sites.size + 1))
    item.site = sites.get(item.site)
  }
  for (const a of audit.apps ?? [])
    for (const [i, s] of a.sources.entries())
      if (s.kind === 'SharePoint') {
        if (revisions)
          revisions[a.id + '/source/' + i] = [
            { name: 'Site SharePoint', stamp: s.site ?? '' },
            { name: 'Liste SharePoint', stamp: revision(s.aliases ?? []) },
          ]
        anonymize(s)
      }
  for (const f of audit.flows) for (const step of f.steps) if (step.table) anonymize(step.table)
  if (!audit.flows.length && !audit.apps?.length && !audit.tables?.length && !audit.variables?.length) {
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
