import { safeLabel, sensitiveKey } from './labels'
import type { Masking } from './llm'
import { xmlTags, type Component } from './solutionComponents'

const hidden = '[masqué]'
const structure = new Set(
  (
    'actions triggers runAfter properties definition clientdata inputs outputs parameters body headers ' +
    'type kind name displayname expression foreach recurrence interval frequency method uri host apiid ' +
    'operationid retryPolicy statusCode cases default else condition and or equals greater greaterOrEquals ' +
    'select from schema items value defaultValue connectionReferences connectionName authentication ' +
    'App Screens Children Control OnStart OnSelect OnVisible Text DataSource DataSources TableName ' +
    'entityName LogicalName Attributes Columns AttributeType Required TopParent Rules InvariantScript ' +
    'ImportExportXml SolutionManifest UniqueName LocalizedNames LocalizedName Entities Entity fields field ' +
    'environmentvariabledefinitions environmentvariabledefinition environmentvariablevalues ' +
    'environmentvariablevalue connectionreference'
  )
    .toLowerCase()
    .split(' '),
)
const syntax = new Set(
  (
    'true false null self parent thisitem thisrecord as in and or not blank run filter lookup patch ' +
    'collect clearcollect clear update updateif remove removeif submitform navigate back notify if switch ' +
    'launch set updatecontext countrows forall refresh choices showcolumns sort sortbycolumns search ' +
    'text value isblank iserror defaults with user body outputs actions triggerbody triggeroutputs ' +
    'variables parameters item items mul div add sub length first last concat equals coalesce empty'
  ).split(' '),
)
const technical = new Set(
  (
    'OpenApiConnection Request Response Http Recurrence Compose Select Foreach Scope If Switch Until ' +
    'InitializeVariable SetVariable ListRecords UpdateRecord GetItem GetItems SendEmailV2 GET POST ' +
    'DELETE PUT PATCH Minute Hour Day Week Month String Integer Boolean Object Array Button Gallery ' +
    'Label Form TextInput Image Icon Container'
  )
    .toLowerCase()
    .split(' '),
)
type Payload = 'inputs' | 'host' | 'data' | undefined

const nameField = /^(?:name|displayname|logicalname|tablename|entityname|schemaname)$/i
const technicalField = /^(?:type|kind|control|operationid|attributetype|frequency|method)$/i

// Conserver la structure de la formule, jamais ses commentaires ou ses chaînes de texte.
const tokens =
  /\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:""|[^"])*(?:"|$)|'(?:''|[^'])*(?:'|$)|[\p{L}_][\p{L}\p{M}\p{N}_]*|\d+(?:\.\d+)?|[^\s]/gu

// Une instance par export. Ni les noms d'origine ni le dictionnaire ne sont sérialisés.
export class SourceMask {
  private aliases = new Map<string, string>()
  private paths = new Map<string, string>()
  omittedFiles = 0

  constructor(
    private mode: Masking,
    private prefix = 'Ref_',
  ) {}

  path(parts: string[]) {
    return parts.map((part) => {
      if (!this.paths.has(part)) {
        const ext = /\.(?:(?:pa|fx)\.yaml|ya?ml|xml|json|msapp|fx|js|ts|html|css|sql)$/i.exec(part)
        this.paths.set(part, 'source-' + (this.paths.size + 1) + (ext?.[0] ?? ''))
      }
      return this.paths.get(part)!
    })
  }

  name(value: string) {
    if (
      this.mode === 'values' &&
      /^[\p{L}_$][\p{L}\p{M}\p{N}_$ .-]{0,119}$/u.test(value) &&
      !/[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}/i.test(value) &&
      safeLabel(value) !== hidden
    )
      return value
    if (!this.aliases.has(value)) this.aliases.set(value, this.prefix + (this.aliases.size + 1))
    return this.aliases.get(value)!
  }

  private key(value: string) {
    return structure.has(value.toLowerCase()) ? value : this.name(value)
  }

  private formula(value: string, fx: boolean) {
    // Une interpolation Power Fx peut contenir d'autres chaînes entre guillemets.
    if (value.includes('$"')) return hidden
    return value.replace(tokens, (token, offset: number) => {
      if (token.startsWith('//') || token.startsWith('/*')) return ' '
      if (token.startsWith('"')) return '"' + hidden + '"'
      if (token.startsWith("'")) {
        // Les fonctions de référence d'un flux prennent un nom d'étape et non une valeur.
        const reference = /\b(?:body|outputs|actions|items)\($/i.test(
          value.slice(Math.max(0, offset - 10), offset),
        )
        const identifier =
          (fx || reference) && token.endsWith("'")
            ? this.name(token.slice(1, -1).replaceAll("''", "'"))
            : hidden
        return "'" + identifier + "'"
      }
      if (/^[\p{L}_]/u.test(token)) {
        // Items peut être une source Power Fx ou la fonction items() d’un flux.
        const word = token.toLowerCase()
        const call = /^\s*\(/.test(value.slice(offset + token.length))
        if (
          syntax.has(word) &&
          (call || /^(true|false|null|self|parent|thisitem|thisrecord|as|in|and|or|not)$/.test(word))
        )
          return token
        return this.name(token)
      }
      return /^\d/.test(token) ? hidden : token
    })
  }

  private clean(value: unknown, key: string, group: Component, depth = 0, payload?: Payload): unknown {
    if (depth > 80) throw new RangeError()
    if (
      sensitiveKey(key) ||
      /^(?:headers|authentication|credentials|cookie|secret|password)$/i.test(key)
    )
      return hidden
    if (value == null) return value
    // Les corps et paramètres métier peuvent eux aussi contenir « name », « type »…
    const technicalInput =
      (payload === 'inputs' && key === 'method') || (payload === 'host' && key === 'operationId')
    const child: Payload = payload
      ? payload === 'inputs' && key === 'host'
        ? 'host'
        : 'data'
      : key === 'inputs'
        ? 'inputs'
        : /^(body|parameters|defaultValue|value|outputs|examples|metadata)$/i.test(key)
          ? 'data'
          : undefined
    if (Array.isArray(value)) return value.map((v) => this.clean(v, key, group, depth + 1, payload))
    if (typeof value === 'object') {
      const result: Record<string, unknown> = Object.create(null)
      const named = /^(actions|triggers|runAfter|screens|children|components)$/i.test(key)
      for (const [k, item] of Object.entries(value)) {
        const alias = named || child === 'data' ? this.name(k) : this.key(k)
        result[alias] = this.clean(item, named ? '' : k, group, depth + 1, child)
      }
      return result
    }
    if (typeof value !== 'string' || (group !== 'flux' && group !== 'applications')) return hidden
    if (
      /^(?:clientdata|definition|tabledefinition|entitymetadata)$/i.test(key) &&
      /^\s*[\[{]/.test(value)
    )
      return this.clean(JSON.parse(value), key, group, depth + 1, payload)
    if (group === 'flux' && /^@(?:[a-z]+\([^{}]*\)|\{[a-z]+\([^{}]*\)\})$/i.test(value))
      return this.formula(value, false)
    if (child && !(technicalInput && technical.has(value.toLowerCase()))) return hidden
    if (nameField.test(key)) return this.name(value)
    if (technicalField.test(key)) {
      const type = value.replace(/@\d+(?:\.\d+)*$/, '')
      return technical.has(type.toLowerCase()) ? type : this.name(type)
    }
    if (/^(?:Succeeded|Failed|TimedOut|Skipped)$/.test(value)) return value
    if (group === 'applications' && (value.startsWith('=') || /^InvariantScript$/i.test(key)))
      return this.formula(value, true)
    return hidden
  }

  content(text: string, path: string, group: Component) {
    // Ne jamais réutiliser le texte original si un format est inconnu ou illisible.
    if (/\.xml$/i.test(path)) {
      const tags: string[] = []
      for (const [tag] of text.matchAll(xmlTags)) {
        const match = /^<(\/?)(?:[\w.-]+:)?([\w.-]+)/.exec(tag)
        if (match) tags.push('<' + match[1] + this.key(match[2]) + (tag.endsWith('/>') ? '/>' : '>'))
      }
      if (tags.length) return tags.join('')
    } else if (/\.(?:json|ya?ml)$/i.test(path)) {
      try {
        return JSON.stringify(this.clean(JSON.parse(text), '', group))
      } catch {
        // Un YAML atypique, un JSON invalide ou trop profond ne doit pas sortir du worker.
      }
    }
    this.omittedFiles++
    return '[Contenu omis par le masquage]'
  }
}
