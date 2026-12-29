import { revision, type Revisions } from './revisions'
import { decode, type ArchiveEntry } from './archive'
import { classifyColumns } from './columns'
import { dataFindings } from './dataRules'
import { fields, safeLabel, str } from './labels'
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
function readEntities(
  xml: string,
  index: SourceIndex,
  variables: Set<string>,
  revisions?: Revisions,
  fallback?: string,
) {
  let table: DataSource | undefined
  let depth = 0,
    attribute: Record<string, string> | undefined
  let cursor = 0
  let variable: string | undefined
  let current: string | undefined
  let cdata = ''
  for (const match of xml.matchAll(xmlTags)) {
    const tag = match[0]
    const value = cdata || xml.slice(cursor, match.index).trim()
    cdata = tag.startsWith('<![CDATA[') ? tag.slice(9, -3) : ''
    cursor = match.index + tag.length
    const name = /^<\/?(?:[\w.-]+:)?([\w.-]+)/.exec(tag)?.[1].toLowerCase()
    const close = tag.startsWith('</')
    if (name === 'environmentvariablevalue') {
      const key =
        /\b(?:schemaname|environmentvariabledefinitionid)\s*=\s*["']([\w]{1,200})["']/i.exec(tag)?.[1] ??
        fallback
      current =
        !close && !tag.endsWith('/>') && key && variables.size < 2000 ? safeLabel(key) : undefined
      if (current) variables.add(current)
    }
    const owner = variable ?? current
    if (name === 'environmentvariabledefinition' && !close) {
      const key = /\bschemaname\s*=\s*["']([\w]{1,200})["']/i.exec(tag)?.[1]
      variable = key && variables.size < 2000 ? safeLabel(key) : undefined
      if (variable) variables.add(variable)
      if (tag.endsWith('/>')) variable = undefined
    } else if (close && name === 'environmentvariabledefinition') variable = undefined
    else if (
      owner &&
      revisions &&
      close &&
      name &&
      [
        'defaultvalue',
        'type',
        'isrequired',
        'valueschema',
        'value',
        'description',
        'displayname',
      ].includes(name)
    ) {
      const key = 'variable/' + owner.toLowerCase()
      const label =
        name === 'defaultvalue'
          ? 'Valeur par défaut'
          : name === 'isrequired'
            ? 'Obligatoire'
            : name === 'valueschema'
              ? 'Schéma'
              : name === 'value'
                ? 'Valeur actuelle'
                : name === 'description'
                  ? 'Description'
                  : name === 'displayname'
                    ? 'Libellé'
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
            required:
              a.requiredlevel === undefined
                ? undefined
                : /^(systemrequired|applicationrequired|required)$/i.test(a.requiredlevel),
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
  const values = /(^|\/)(environment[_-]?variable[_-]?values?|deploymentsettings)\.json$/i
  const files = entries.filter(
    (e) =>
      values.test(e.path) ||
      /(^|\/)(customizations|entity|environmentvariabledefinition|environmentvariablevalues?)\.xml$/i.test(
        e.path,
      ),
  )
  if (!files.length) return
  const index = new SourceIndex()
  const variables = new Set<string>()
  try {
    if (files.reduce((n, f) => n + f.size, 0) > 32 * 1024 * 1024) throw new RangeError()
    for (const f of files) {
      try {
        const text = decode(f.read())
        const key = /environmentvariabledefinitions\/([\w]+)\//i.exec(f.path)?.[1]
        if (!values.test(f.path)) {
          readEntities(text, index, variables, revisions, key)
          continue
        }
        const data = JSON.parse(text)
        if (/deploymentsettings\.json$/i.test(f.path) && !Array.isArray(data?.EnvironmentVariables))
          continue
        const counts = new Map<string, number>()
        function record(name: string, value: unknown) {
          if (!/^[\w]{1,200}$/.test(name) || variables.size >= 2000 || value === undefined) return
          variables.add(safeLabel(name))
          if (!revisions) return
          const id = 'variable/' + name.toLowerCase()
          const changes = (revisions[id] ??= [])
          const n = counts.get(id) ?? 0
          counts.set(id, n + 1)
          const label = /deploymentsettings\.json$/i.test(f.path)
            ? 'Valeur de déploiement'
            : 'Valeur actuelle'
          changes.push({ name: label + (n ? ' ' + (n + 1) : ''), stamp: revision(value) })
        }
        const list = data?.environmentvariablevalues ?? data?.EnvironmentVariables ?? data
        if (Array.isArray(list))
          for (const item of list)
            record(
              str(item?.SchemaName ?? item?.schemaname) || key || '',
              item?.value ?? item?.Value ?? item,
            )
        else if (key) record(key, list)
        else for (const [name, value] of Object.entries(fields(list))) record(name, value)
      } catch {
        audit.warnings.push('Définition Dataverse ou variable illisible. Analyse partielle.')
      }
    }
  } catch {
    audit.warnings.push(
      'Certaines définitions de tables Dataverse sont illisibles ou dépassent les limites. Le schéma peut être incomplet.',
    )
  }
  if (variables.size)
    audit.variables = [...new Map([...variables].map((v) => [v.toLowerCase(), v])).values()]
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
        else {
          // L’export de la table prévaut sur le schéma mis en cache par Studio.
          if (col.type !== 'Inconnu') old.type = col.type
          if (col.required !== undefined) old.required = col.required
          if (col.name !== col.logicalName) old.name = col.name
          if (col.primary) old.primary = true
          if (col.origin !== 'unknown' && (!col.estimated || old.origin === 'unknown')) {
            old.origin = col.origin
            old.estimated = col.estimated
          }
          old.inferred = false
        }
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
