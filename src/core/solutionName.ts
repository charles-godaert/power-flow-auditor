import { decode } from './archive'
import { safeLabel } from './labels'

// Le nom d'affichage est facultatif. Seuls ces champs de solution.xml sont
// consultés, sans exécuter de parseur XML ni résoudre de DTD.
export function solutionName(bytes: Uint8Array): string {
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

export function fileLabel(path: string) {
  const stem = path
    .split(/[/\\]/)
    .pop()!
    .replace(/\.(zip|json|msapp|pa\.yaml)$/i, '')
    .replace(/[-_]?[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i, '')
  return stem.trim() ? safeLabel(safeLabel(stem).replaceAll('_', ' ')) : ''
}
