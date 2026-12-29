import { siteKey } from './revisions'
import { declaredOrigin } from './columns'
import { fields, safeLabel, str, type Fields } from './labels'
import type { Column, DataSource, Usage } from './model'

// Les métadonnées des connecteurs peuvent contenir plusieurs niveaux de JSON sérialisé.
function unpack(value: unknown): unknown {
  if (typeof value !== 'string' || !/^\s*[[{]/.test(value)) return value
  try {
    return JSON.parse(value)
  } catch {
    return undefined
  }
}

export function columnType(raw: string) {
  if (/date|time/i.test(raw)) return 'Date'
  if (/bool/i.test(raw)) return 'Oui / Non'
  if (/integer|int32|int64|number|money|decimal|double|currency/i.test(raw)) return 'Nombre'
  if (/guid|uniqueidentifier/i.test(raw)) return 'Identifiant'
  if (/lookup|customer|owner|reference/i.test(raw)) return 'Référence'
  if (/choice|picklist|status|state|optionset/i.test(raw)) return 'Choix'
  if (/person|user/i.test(raw)) return 'Personne'
  if (/array|table/i.test(raw)) return 'Liste'
  if (/object|record/i.test(raw)) return 'Objet'
  if (/string|text|memo|varchar/i.test(raw)) return 'Texte'
  return 'Inconnu'
}

function provider(value: string): DataSource['kind'] {
  if (/sharepoint/i.test(value)) return 'SharePoint'
  if (/dataverse|commondataservice|cdsdata|dynamics\.com/i.test(value)) return 'Dataverse'
  if (/^collection(?:datasource(?:info)?)?\b/i.test(value)) return 'Collection'
  return 'Autre'
}

export class SourceIndex {
  readonly sources: DataSource[] = []
  private aliases = new Map<string, DataSource>()
  private columns = new Map<DataSource, Map<string, Column>>()
  private totalColumns = 0
  private totalUsages = 0

  find(name: string) {
    return this.aliases.get(name.toLowerCase())
  }

  add(name: string, kind: DataSource['kind'] = 'Indéterminée', inferred = true, logicalName = '') {
    let source = this.find(name)
    if (!source) {
      if (this.sources.length >= 200) throw new RangeError()
      source = { name: safeLabel(name, 'source'), kind, inferred, columns: [], usages: [], findings: [] }
      this.columns.set(source, new Map())
      this.sources.push(source)
      this.aliases.set(name.toLowerCase(), source)
    }
    if (kind !== 'Autre' && kind !== 'Indéterminée') source.kind = kind
    if (!inferred) source.inferred = false
    if (logicalName && logicalName !== name) {
      source.logicalName = safeLabel(logicalName, 'source')
      this.aliases.set(logicalName.toLowerCase(), source)
    }
    return source
  }

  column(source: DataSource, key: string, metadata?: Partial<Column>) {
    if (!key || key.length > 200 || key.startsWith('{') || /#(Claims|Id)$|@odata\./i.test(key)) return
    const index = this.columns.get(source)!
    const lower = key.toLowerCase()
    const previous = index.get(lower)
    if (previous && (!metadata || !previous.inferred)) return
    if (!previous && ++this.totalColumns > 10000) throw new RangeError()
    const column: Column = {
      type: 'Inconnu',
      origin: 'unknown',
      inferred: !metadata,
      ...metadata,
      logicalName: safeLabel(key),
      name: safeLabel(metadata?.name || key),
    }
    if (previous) Object.assign(previous, column)
    else source.columns.push(column)
    index.set(lower, previous ?? column)
    index.set(column.name.toLowerCase(), previous ?? column)
  }

  record(source: DataSource, usage: Usage) {
    if (++this.totalUsages > 15000) throw new RangeError()
    source.usages.push(usage)
  }

  references(props: Fields) {
    for (const key of ['LocalConnectionReferences', 'LocalDatabaseReferences']) {
      for (const ref of Object.values(fields(unpack(props[key])))) {
        const { id, dataSources } = fields(ref)
        const kind = key === 'LocalDatabaseReferences' ? 'Dataverse' : provider(str(id))
        if (kind === 'Autre') continue
        for (const item of Array.isArray(dataSources) ? dataSources : Object.keys(fields(dataSources))) {
          const name = str(item) || str(fields(item).name)
          if (name) this.add(name, kind, false)
        }
      }
    }
  }

  metadata(input: unknown) {
    const group = unpack(fields(input).DataSources ?? fields(input).dataSources ?? input)
    for (const entry of Array.isArray(group) ? group : [group]) {
      const row = fields(entry)
      const name = str(row.Name) || str(row.name)
      const type = str(row.Type ?? row.type)
      if (!name || /OptionSetInfo|ViewInfo|ServiceInfo|StaticDataSourceInfo|ComponentInfo/i.test(type))
        continue
      const kind = provider(
        [type, row.ApiId, row.ConnectorId, row.DatasetName, row.ConnectorName].map(str).join(' '),
      )
      const source = this.add(name, kind, false, str(row.LogicalName) || str(row.EntitySetName))
      if (source.kind === 'SharePoint')
        source.site = siteKey(row.DatasetName ?? row.DataSetName ?? row.dataset)
      const aliases = [row.EntitySetName, row.TableName]
        .map(str)
        .filter(Boolean)
        .map((n) => safeLabel(n, 'source'))
      if (aliases.length) source.aliases = aliases
      const names = fields(
        unpack(row.NativeCDSDataSourceInfoNameMapping ?? row.ConnectedDataSourceInfoNameMapping),
      )
      const table = fields(unpack(row.TableDefinition))
      const entity = fields(unpack(table.EntityMetadata ?? row.EntityMetadata))
      const targets = new Map<string, string>()
      if (Array.isArray(entity.ManyToOneRelationships))
        for (const item of entity.ManyToOneRelationships) {
          const relationship = fields(item)
          if (str(relationship.ReferencedEntity))
            targets.set(
              str(relationship.ReferencingAttribute),
              safeLabel(str(relationship.ReferencedEntity), 'source'),
            )
        }

      function readSchema(raw: unknown) {
        const schema = fields(unpack(raw))
        return fields(schema.items ?? schema)
      }
      const payload = fields(unpack(row.DataEntityMetadataJson))
      const descriptor = fields(unpack(payload[str(row.TableName)] ?? Object.values(payload)[0]))
      const schema = readSchema(payload.schema ?? descriptor.schema ?? row.Schema ?? table.schema)
      const required = new Set(Array.isArray(schema.required) ? schema.required : [])
      for (const [key, field] of Object.entries(fields(schema.properties))) {
        const item = fields(field)
        const target = str(item['x-ms-lookup-table']) || str(item.lookupTable)
        this.column(source, key, {
          origin: declaredOrigin(item),
          name: str(item.title) || str(names[key]),
          type: columnType([item.format, item['x-ms-format'], item.type].map(str).join(' ')),
          required: required.has(key),
          primary: item['x-ms-keyType'] === 'primary',
          ...(target && { target: safeLabel(target, 'source') }),
        })
      }

      const attributes = entity.Attributes ?? row.Columns ?? row.columns ?? row.Fields
      if (Array.isArray(attributes)) {
        for (const attr of attributes) {
          const a = fields(attr)
          const key = str(a.LogicalName ?? a.logicalName) || str(a.Name) || str(a.name) || str(attr)
          const target = targets.get(key) || (Array.isArray(a.Targets) && str(a.Targets[0]))
          this.column(source, key, {
            origin: declaredOrigin(a),
            name:
              str(names[key]) ||
              str(a.DisplayName ?? a.displayName) ||
              str(fields(fields(a.DisplayName).UserLocalizedLabel).Label),
            type: columnType(str(a.AttributeType ?? a.Type ?? a.type)),
            required:
              a.Required === true ||
              /^(System|Application)Required$/.test(str(fields(a.RequiredLevel).Value)),
            primary: a.IsPrimaryId === true || entity.PrimaryIdAttribute === key,
            ...(target && { target: safeLabel(target, 'source') }),
          })
        }
      } else {
        for (const [key, value] of Object.entries(fields(attributes)))
          this.column(source, key, {
            origin: declaredOrigin(fields(value)),
            name: str(fields(value).DisplayName),
            type: columnType(str(fields(value).Type) || str(value)),
          })
      }
      for (const [key, value] of Object.entries(names)) {
        if (!entity.Attributes) this.column(source, key, { name: str(value) })
      }
    }
  }
}
