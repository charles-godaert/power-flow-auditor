import { revision, type Revisions } from './revisions'
import { decode, type ArchiveEntry } from './archive'
import { classifyColumns } from './columns'
import { dataFindings } from './dataRules'
import { safeLabel } from './labels'
import type { Audit, DataSource, DataGroup } from './model'
import { columnType, SourceIndex } from './sources'
import { xmlTags } from './solutionComponents'

function label(tag: string) {
  return (/\bdescription\s*=\s*(["'])(.{1,512}?)\1/i.exec(tag)?.[2] || '')
    .replaceAll('&amp;', '&')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
}

// Lecture ciblée des Entity/EntityInfo/entity et de leurs attributs, sans DTD.
function readEntities(xml: string, index: SourceIndex, variables: Set<string>, revisions?: Revisions) {
  let table: DataSource | undefined
  let depth = 0,
    attribute: Record<string, string> | undefined
  let cursor = 0
  let variable: string | undefined
  for (const match of xml.matchAll(xmlTags)) {
    const tag = match[0]
    const value = xml.slice(cursor, match.index).trim()
    cursor = match.index + tag.length
    const name = /^<\/?(?:[\w.-]+:)?([\w.-]+)/.exec(tag)?.[1].toLowerCase()
    const close = tag.startsWith('</')
    if (name === 'environmentvariabledefinition' && !close) {
      const key = /\bschemaname\s*=\s*["']([\w]{1,200})["']/i.exec(tag)?.[1]
      variable = key && variables.size < 2000 ? safeLabel(key) : undefined
      if (variable) variables.add(variable)
      if (tag.endsWith('/>')) variable = undefined
    } else if (close && name === 'environmentvariabledefinition') variable = undefined
    else if (
      variable &&
      revisions &&
      close &&
      name &&
      ['defaultvalue', 'type', 'isrequired', 'valueschema'].includes(name)
    ) {
      const key = 'variable/' + variable.toLowerCase()
      const label =
        name === 'defaultvalue'
          ? 'Valeur par défaut'
          : name === 'isrequired'
            ? 'Obligatoire'
            : name === 'valueschema'
              ? 'Schéma'
              : 'Type'
      revisions[key] ??= []
      revisions[key].push({ name: label, stamp: revision(value) })
    }
    if (name === 'entity') {
      if (close) {
        if (--depth <= 0) {
          depth = 0
          table = undefined
          attribute = undefined
        }
      } else if (!tag.endsWith('/>')) {
        depth++
        const key = /\bname=["']([\w]+)["']/i.exec(tag)?.[1]
        if (!table && key) {
          table = index.add(key, 'Dataverse', false, key)
          table.logicalName = safeLabel(key)
        }
      }
      continue
    }
    if (!depth || !name) continue
    if (!table && name === 'name' && close && /^[\w]{1,200}$/.test(value)) {
      table = index.add(value, 'Dataverse', false, value)
      table.logicalName = safeLabel(value)
    }
    if (!table) continue
    if (name === 'attribute' && !close)
      attribute = { physical: /\bphysicalname=["']([\w]+)["']/i.exec(tag)?.[1] || '' }
    if (attribute) {
      if (close && /^(logicalname|name|type|requiredlevel|iscustomattribute|isprimaryid)$/.test(name))
        attribute[name] = value
      if (name === 'displayname' && (!attribute.display || /languagecode=["']1036["']/i.test(tag)))
        attribute.display = label(tag)
      if (name === 'attribute' && (close || tag.endsWith('/>'))) {
        const a = attribute
        const logical = a.logicalname || a.name || a.physical.toLowerCase()
        if (/^[\w]+$/.test(logical))
          index.column(table, logical, {
            name: a.display || logical,
            type: columnType(a.type || ''),
            primary:
              /^(1|true)$/i.test(a.isprimaryid) ||
              logical.toLowerCase() === table.logicalName?.toLowerCase() + 'id',
            required: /^(systemrequired|applicationrequired|required)$/i.test(a.requiredlevel),
            origin: /^(1|true)$/i.test(a.iscustomattribute)
              ? 'custom'
              : /^(0|false)$/i.test(a.iscustomattribute)
                ? 'standard'
                : 'unknown',
          })
        attribute = undefined
      }
    } else if (
      name === 'localizedname' &&
      (table.name === table.logicalName || /languagecode=["']1036["']/i.test(tag)) &&
      label(tag)
    ) {
      table.name = safeLabel(label(tag), 'source')
    } else if (name === 'entitysetname' && close && /^\w+$/.test(value))
      table.aliases = [safeLabel(value, 'source')]
  }
}

export function includeDataverse(audit: Audit, entries: ArchiveEntry[], revisions?: Revisions) {
  const files = entries.filter((e) =>
    /(^|\/)(customizations|entity|environmentvariabledefinition)\.xml$/i.test(e.path),
  )
  if (!files.length) return
  const index = new SourceIndex()
  const variables = new Set<string>()
  try {
    if (files.reduce((n, f) => n + f.size, 0) > 32 * 1024 * 1024) throw new RangeError()
    for (const f of files) readEntities(decode(f.read()), index, variables, revisions)
  } catch {
    audit.warnings.push(
      'Certaines définitions de tables Dataverse sont illisibles ou dépassent les limites. Le schéma peut être incomplet.',
    )
  }
  if (variables.size) audit.variables = [...variables]
  const apps = audit.apps?.flatMap((a) => a.sources) ?? []
  for (const table of index.sources) {
    classifyColumns(table)
    const keys = [table.logicalName, table.name, ...(table.aliases ?? [])]
      .filter((n) => n && n !== '[masqué]')
      .map((n) => n?.toLowerCase())
    const matches = apps.filter(
      (s) =>
        (s.kind === 'Dataverse' || s.kind === 'Indéterminée') &&
        keys.includes((s.logicalName || s.name).toLowerCase()),
    )
    for (const s of matches) {
      s.kind = 'Dataverse'
      s.logicalName = table.logicalName ?? s.logicalName
      s.inferred = false
      s.aliases = [...new Set([...(s.aliases ?? []), ...(table.aliases ?? [])])]
      const existing = new Map(s.columns.map((c) => [c.logicalName.toLowerCase(), c]))
      for (const col of table.columns) {
        const old = existing.get(col.logicalName.toLowerCase())
        if (!old) s.columns.push({ ...col })
        else if (old.inferred) Object.assign(old, col)
      }
      classifyColumns(s)
      s.findings = dataFindings(s)
    }
    if (!matches.length) {
      table.findings = dataFindings(table).filter((f) => f.rule !== 'DAT-03')
      audit.tables ??= []
      audit.tables.push(table)
    }
  }
}

export function dataGroups(audit: Audit): DataGroup[] {
  return [
    ...(audit.apps ?? []),
    ...(audit.tables?.length
      ? [{ id: 'tables', name: 'Tables de la solution', sources: audit.tables }]
      : []),
  ]
}
