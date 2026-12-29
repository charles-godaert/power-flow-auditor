import type { Fields } from './labels'
import type { Column, DataSource } from './model'

// Les noms techniques restent stables lorsqu’une colonne est renommée ou traduite.
const sharePoint = new Set([
  'id',
  'title',
  'created',
  'modified',
  'author',
  'editor',
  'attachments',
  'contenttype',
  'contenttypeid',
  'complianceassetid',
  'guid',
  'uniqueid',
  'fileleafref',
  'fileref',
  'filedirref',
  'fsobjtype',
  'owshiddenversion',
  'appauthor',
  'appeditor',
  'linktitle',
  'linktitlenomenu',
  'docicon',
  'uiversionstring',
  'folderchildcount',
  'itemchildcount',
  'checkoutuser',
  'checkedouttitle',
  'edit',
  'encodedabsurl',
  'htmlfiletype',
  'serverurl',
])
const dataverse = new Set([
  'createdon',
  'createdby',
  'createdonbehalfby',
  'modifiedon',
  'modifiedby',
  'modifiedonbehalfby',
  'ownerid',
  'owningteam',
  'owninguser',
  'owningbusinessunit',
  'organizationid',
  'statecode',
  'statuscode',
  'versionnumber',
  'importsequencenumber',
  'overriddencreatedon',
  'timezoneruleversionnumber',
  'utcconversiontimezonecode',
  'transactioncurrencyid',
  'exchangerate',
  'processid',
  'stageid',
  'traversedpath',
  'entityimage',
  'entityimageid',
  'entityimage_url',
  'entityimage_timestamp',
])

export const originLabels = {
  custom: 'Personnalisée',
  standard: 'Préconfigurée',
  unknown: 'Indéterminée',
}

export function included(c: Column, standard: boolean, unknown: boolean) {
  return c.origin === 'custom' || (c.origin === 'standard' ? standard : unknown)
}

export function declaredOrigin(field: Fields): Column['origin'] {
  // Dataverse représente notamment les images par un champ modifiable et des attributs techniques associés.
  const generated =
    (field.AttributeOf || field.IsLogical === true || field.AttributeType === 'Uniqueidentifier') &&
    field.IsValidForCreate !== true &&
    field.IsValidForUpdate !== true
  if (
    field.IsPrimaryId === true ||
    generated ||
    field.FromBaseType === true ||
    field.fromBaseType === true
  )
    return 'standard'
  const custom =
    field.IsCustomAttribute ??
    field.isCustomAttribute ??
    field.IsCustom ??
    field.isCustom ??
    field['x-ms-is-custom']
  if (typeof custom === 'boolean') return custom ? 'custom' : 'standard'
  if (field.FromBaseType === false || field.fromBaseType === false) return 'custom'
  return 'unknown'
}

export function classifyColumns(source: DataSource) {
  const keys = new Set(source.columns.map((c) => c.logicalName.toLowerCase()))
  for (const column of source.columns) {
    const key = column.logicalName.toLowerCase()
    const base = key.replace(/_(date|state|base)$/, '')
    if (column.primary || (source.kind === 'Dataverse' && base !== key && keys.has(base))) {
      column.origin = 'standard'
      continue
    }
    if (column.origin !== 'unknown') continue
    if (source.kind === 'SharePoint') {
      if (sharePoint.has(key) || key.startsWith('_')) column.origin = 'standard'
      else if (!column.inferred) column.origin = 'custom'
    } else if (source.kind === 'Dataverse') {
      if (dataverse.has(key) || key === source.logicalName?.toLowerCase() + 'id')
        column.origin = 'standard'
      else if (/^[a-z][a-z0-9]{1,14}_[a-z0-9]/.test(key)) column.origin = 'custom'
      else if (!column.inferred && /^[a-z0-9]+$/.test(key)) column.origin = 'standard'
    } else if (source.kind === 'Collection') column.origin = 'custom'
    if (column.origin !== 'unknown') column.estimated = true
  }
}
