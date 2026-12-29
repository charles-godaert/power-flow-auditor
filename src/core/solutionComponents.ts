export type Component =
  'applications' | 'flux' | 'variables-environnement' | 'connexions' | 'tables' | 'solution'

const environment = /(?:^|\/)environment[_-]?variable(?:[_-]?(?:definition|value))?s?(?:\/|\.|$)/i
const modern = /(?:^|\/)src\/.*\.pa\.yaml$/i
export function hasCanvasYaml(path: string) {
  return modern.test(path)
}

// Filtrer avant de décompresser, notamment les médias, caches et copies générées par Studio.
export function classify(path: string, app: boolean, hasYaml: boolean): Component | undefined {
  if (/(^|\/)(?:__MACOSX|\.|assets\/|entropy\/|previews?\/|thumbnails?\/|_rels\/)/i.test(path)) return
  if (/\.pa\.yaml$/i.test(path)) return 'applications'
  if (/\.fx\.yaml$/i.test(path)) return hasYaml ? undefined : 'applications'
  if (/(^|\/)(controls|components)\/.*\.json$/i.test(path)) return hasYaml ? undefined : 'applications'
  if (
    /(^|\/)(properties|references\/(?:datasources|connections)|datasources\/[^/]+|connections\/connections)\.json$/i.test(
      path,
    )
  )
    return 'applications'
  if (app) return
  if (
    !/\.(?:xml|json|ya?ml|fx|js|ts|html|css|sql)$/i.test(path) ||
    /(^|\/)\[Content_Types\]\.xml$/i.test(path)
  )
    return
  if (/(^|\/)entity\.xml$/i.test(path)) return 'tables'
  if (environment.test(path)) return 'variables-environnement'
  if (/(^|\/)(?:connection[_-]?references?|connections|connectionsMap|apisMap)(?:\/|\.)/i.test(path))
    return 'connexions'
  if (/(^|\/)(?:(?:workflows|flows)\/|definition\.json$)/i.test(path)) return 'flux'
  if (/(^|\/)canvasapps\//i.test(path)) return 'applications'
  if (/(^|\/)(?:entities|tables|entityrelationships|optionsets|relationships)\//i.test(path))
    return 'tables'
  if (
    /(^|\/)(?:solution|customizations|manifest|deploymentsettings)\.(?:xml|json|ya?ml)$/i.test(path) ||
    /(^|\/)(?:webresources|appmodules|roles|connectors|customapis|plugintypes|pluginassemblies|sdkmessageprocessingsteps|sitemaps|reports|bots|botcomponents|connectionroles|customcontrols|languages|templates)\//i.test(
      path,
    )
  )
    return 'solution'
}

const sections: Record<string, Component> = {
  environmentvariabledefinitions: 'variables-environnement',
  environmentvariabledefinition: 'variables-environnement',
  environmentvariablevalues: 'variables-environnement',
  environmentvariablevalue: 'variables-environnement',
  environmentvariables: 'variables-environnement',
  connectionreferences: 'connexions',
  entities: 'tables',
  entityrelationships: 'tables',
  optionsets: 'tables',
  workflows: 'flux',
  canvasapps: 'applications',
}

export const xmlTags =
  /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<\/?[\w:.-](?:[^<>"']|"[^"]*"|'[^']*')*>/g

// Séparer les blocs XML connus des exports empaquetés sans résoudre d'entités ni
// interpréter les fragments de balisage dans les commentaires, attributs et CDATA.
export function xmlSections(xml: string, group: Component) {
  const result = new Map<Component, string[]>()
  let selected: { tag: string; group: Component } | undefined
  let cursor = 0
  function append(text: string) {
    const key = selected?.group ?? group
    if (!result.has(key)) result.set(key, [])
    result.get(key)!.push(text)
  }
  for (const match of xml.matchAll(xmlTags)) {
    const tag = match[0]
    const before = xml.slice(cursor, match.index)
    if (before && (!/[\r\n]/.test(before) || before.trim())) append(before)
    cursor = match.index + tag.length
    if (tag.startsWith('<!--')) continue
    const name = /^<\/?(?:[\w.-]+:)?([\w.-]+)/.exec(tag)?.[1].toLowerCase()
    const closing = tag.startsWith('</')
    if (
      group === 'solution' &&
      !selected &&
      !closing &&
      name &&
      Object.hasOwn(sections, name) &&
      !tag.endsWith('/>')
    ) {
      selected = { tag: name, group: sections[name] }
    }
    append(tag)
    if (closing && selected?.tag === name) selected = undefined
  }
  append(xml.slice(cursor))
  return [...result].map(([key, parts]) => [key, parts.join('').trim()] as const)
}
