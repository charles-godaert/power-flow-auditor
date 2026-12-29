import { literalKinds, revision, type FieldRevision, type Revisions } from './revisions'
import { classifyColumns } from './columns'
import { appRules } from './appRules'
import { delegationChecks } from './delegation'
import { penalties } from './engine'
import { embeddedSecret, safeLabel, sensitiveKey } from './labels'
import type { CanvasApp, CanvasPage, DataSource, Usage } from './model'
import type { SourceIndex } from './sources'

export interface Control {
  name: string
  type: string
  properties: Record<string, string>
  children: Control[]
}
export interface Page extends Control {
  kind: CanvasPage['kind']
}

type Mode = Usage['mode']
const calls = new Map<string, Mode>()
for (const name of [
  'filter',
  'lookup',
  'sort',
  'sortbycolumns',
  'search',
  'first',
  'last',
  'firstn',
  'lastn',
  'refresh',
  'defaults',
  'showcolumns',
  'countrows',
  'distinct',
  'forall',
  'choices',
])
  calls.set(name, 'Lecture')
for (const name of ['patch', 'update', 'updateif', 'collect', 'clearcollect'])
  calls.set(name, 'Écriture')
for (const name of ['remove', 'removeif']) calls.set(name, 'Suppression')

// Une interpolation peut contenir des chaînes, des enregistrements et d’autres
// interpolations. La traiter comme un seul littéral, même si la fin est tronquée.
function interpolationEnd(text: string, start: number) {
  const depths = [0]
  const literal = /\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:""|[^"])*(?:"|$)|'(?:''|[^'])*(?:'|$)/y
  let i = start
  while (i < text.length && depths.length) {
    const level = depths.length - 1
    const ch = text[i]
    if (depths[level] === 0) {
      if ((ch === '"' || ch === '{') && text[i + 1] === ch) i++
      else if (ch === '"') depths.pop()
      else if (ch === '{') depths[level]++
    } else if (ch === '$' && text[i + 1] === '"') {
      if (depths.length >= 80) throw new RangeError()
      depths.push(0)
      i++
    } else if (ch === '{') depths[level]++
    else if (ch === '}') depths[level]--
    else if (ch === '"' || ch === "'" || ch === '/') {
      literal.lastIndex = i
      if (literal.test(text)) i = literal.lastIndex - 1
    }
    i++
  }
  return i
}

// Lexer limité aux identifiants, appels et séparateurs utiles. Les commentaires et les
// chaînes ne peuvent pas devenir des noms de sources ni simuler un appel.
function tokenize(text: string, canonical?: string[]) {
  const tokens: string[] = []
  const literals = new Set<string>()
  let secret = false,
    http = false
  const parts =
    /\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:""|[^"])*(?:"|$)|'(?:''|[^'])*(?:'|$)|[\p{L}_][\p{L}\p{M}\p{N}_]*|\d+|[^\s]/gu
  let match
  while ((match = parts.exec(text))) {
    let part = match[0]
    if (part === '$' && text[parts.lastIndex] === '"') {
      parts.lastIndex = interpolationEnd(text, parts.lastIndex + 1)
      part = text.slice(match.index, parts.lastIndex)
    }
    if (part.startsWith('//') || part.startsWith('/*')) continue
    if (tokens.length > 20000) throw new RangeError()
    // Garder les littéraux distincts dans l'empreinte, même si les aperçus les masquent.
    if (canonical && (canonical.length || part !== '=')) canonical.push(part)
    if (part.startsWith('"') || part.startsWith('$"')) {
      const value = part.slice(part.startsWith('$"') ? 2 : 1, -1)
      for (const kind of literalKinds(value)) literals.add(kind)
      if (embeddedSecret.test(value) || (value.trim() && sensitiveKey(identifier(tokens.at(-2)))))
        secret = true
      if (/^http:\/\//i.test(value) && /^(launch|download)$/i.test(tokens.at(-2) ?? '')) http = true
      tokens.push('"')
    } else if (
      part === ']' &&
      tokens.at(-3) === '[' &&
      tokens.at(-2) === '@' &&
      identifier(tokens.at(-1))
    ) {
      tokens.splice(-3, 2)
    } else tokens.push(part)
  }
  return { tokens, secret, http, literals: [...literals] }
}
function reuseCandidate(parts: string[], property: string, component: boolean) {
  // Écarter les constantes simples, liaisons directes et références de style usuelles.
  if (parts.length < 4 || property === 'formulas' || parts.some((p) => p.startsWith('$"'))) return
  const expression = parts.some((t) => t === '(' || /^[+*/&=<>-]$/.test(t))
  if (!expression) return
  // Un événement ou une valeur liée au contrôle ne se transpose pas dans App.Formulas.
  const local =
    component ||
    property.startsWith('on') ||
    parts.some(
      (t, i) =>
        /^(self|parent|thisitem|thisrecord|thiscomponent)$/i.test(t) ||
        (parts[i + 1] === '(' &&
          /^(run|patch|submitform|navigate|set|updatecontext|remove|removeif|collect|clearcollect|clear|notify|launch|refresh|reset|select|update|updateif)$/i.test(
            t,
          )),
    )
  return { stamp: revision(parts), local }
}
function identifier(token?: string) {
  if (!token || token.length > 200) return ''
  if (token.startsWith("'") && token.endsWith("'")) return token.slice(1, -1).replaceAll("''", "'")
  return /^[\p{L}_]/u.test(token) && !/^(true|false|self|parent|thisitem|thisrecord|blank)$/i.test(token)
    ? token
    : ''
}
// Les références globales [@Table] sont équivalentes ici au nom de la table.
function tableName(tokens: string[]) {
  let i = tokens[0] === '=' ? 1 : 0
  while (tokens[i + 1] === '(' && calls.get(tokens[i].toLowerCase()) === 'Lecture') i += 2
  if (/^as$/i.test(tokens[i + 1]) && identifier(tokens[i + 2])) return identifier(tokens[i])
  if (
    tokens[i + 1] === '.' ||
    tokens[i + 1] === '(' ||
    (tokens.length > i + 1 && ![',', ';', ')'].includes(tokens[i + 1]))
  )
    return ''
  return identifier(tokens[i])
}

type Scope = {
  call: string
  argument: number
  depth: number
  source?: DataSource
  alias?: string
  predicate?: Scope
  contextPage?: string
}

// Seule la ligne du prédicat courant permet d'attribuer une opération à sa source.
function columnPosition(tokens: string[], pos: number, row: Scope) {
  if (tokens[pos + 1] !== '.') return pos
  const qualifier = tokens[pos]
  return /^thisrecord$/i.test(qualifier) ||
    (row.alias && identifier(qualifier).toLowerCase() === row.alias)
    ? pos + 2
    : pos
}

// Une fonction scalaire comme Lower ne change pas la ligne en cours.
function rowScope(stack: Scope[], token: string) {
  const name = identifier(token).toLowerCase()
  const current = /^thisrecord$/i.test(token)
  for (let i = stack.length - 1; i >= 0; i--) {
    const row = stack[i]
    if (!row.argument) continue
    if (row.alias && name === row.alias) return row
    if (
      current &&
      /^(filter|lookup|forall|countif|distinct|sort|removeif|updateif|with|addcolumns)$/i.test(row.call)
    )
      return row
  }
}

type Note = (rule: keyof typeof appRules, detail: string, property?: string) => void
type Context = {
  app: CanvasApp
  index: SourceIndex
  pageNames: Map<string, string>
  pending: { name: string; usage: Usage }[]
  copies: Map<DataSource, DataSource>
  delegation?: ReturnType<typeof delegationChecks>
}

export function analyzeApp(app: CanvasApp, pages: Page[], index: SourceIndex, revisions?: Revisions) {
  const forms = new Map<string, DataSource>()
  const pending: { name: string; usage: Usage }[] = []
  const pageNames = new Map(pages.map((p) => [p.name.toLowerCase(), safeLabel(p.name)]))
  const context: Context = { app, index, pageNames, pending, copies: new Map() }
  if (revisions) context.delegation = delegationChecks(index, identifier)
  let controls = 0

  function inspect(node: Control, page: CanvasPage, parent?: DataSource, root = false) {
    const name = safeLabel(node.name)
    const properties = Object.entries(node.properties)
    const changes: FieldRevision[] = []
    if (revisions)
      revisions[app.id + '/' + (app.pages.length - 1) + '/' + (root ? 'root' : page.controls.length)] =
        changes
    app.formulas += properties.length
    if (++controls > 5000 || app.formulas > 50000) throw new RangeError()
    if (!root) page.controls.push({ name, type: safeLabel(node.type), formulas: properties.length })

    function note(rule: keyof typeof appRules, detail: string, property = '') {
      const metadata = appRules[rule]
      const path = [page.name, root ? '' : name, property].filter(Boolean).join(' › ')
      app.findings.push({
        rule,
        path,
        detail,
        location: { page: page.name, control: root ? '' : name, property },
        ...metadata,
      })
      const { category, severity } = metadata
      app.scores[category] = Math.max(0, app.scores[category] - penalties[severity])
    }
    if (
      !root &&
      /^(?:button|label|textinput|gallery|form|icon|dropdown|combobox|image|rectangle|container|checkbox|toggle)\d+(?:_\d+)*$/i.test(
        name,
      )
    )
      note('APP-01', 'Le contrôle porte encore un nom numéroté par défaut.')

    let binding = parent
    // Identifier la table du contrôle avant de parcourir ses enfants (cartes et galeries).
    const bindings = properties.filter(([p]) => /^(items|datasource)$/i.test(p))
    for (const [, formula] of bindings) {
      const { tokens } = tokenize(formula)
      const first = tableName(tokens)
      if (first) {
        binding = index.find(first) ?? index.add(first)
        if (/form/i.test(node.type)) forms.set(node.name.toLowerCase(), binding)
      }
    }
    for (const [rawProperty, formula] of properties) {
      inspectFormula(
        context,
        page,
        root ? '' : name,
        binding,
        note,
        rawProperty,
        formula,
        revisions ? changes : undefined,
      )
    }
    for (const child of node.children) inspect(child, page, binding)
  }

  for (const root of pages) {
    const page: CanvasPage = {
      name: safeLabel(root.name),
      kind: root.kind,
      controls: [],
      destinations: [],
    }
    app.pages.push(page)
    inspect(root, page, undefined, true)
  }
  for (const { name, usage } of pending) {
    const source = forms.get(name)
    if (source) index.record(source, usage)
  }
  for (const source of index.sources) classifyColumns(source)
  for (const [collection, origin] of context.copies) {
    for (const c of origin.columns)
      index.column(collection, c.logicalName, {
        name: c.name,
        type: c.type,
        inferred: true,
        origin: c.origin,
        estimated: c.estimated,
      })
  }
  app.score = Object.values(app.scores).reduce((a, b) => a + b, 0) / 4
}

function inspectFormula(
  { app, index, pageNames, pending, copies, delegation }: Context,
  page: CanvasPage,
  control: string,
  binding: DataSource | undefined,
  note: Note,
  rawProperty: string,
  formula: string,
  changes?: FieldRevision[],
) {
  const property = safeLabel(rawProperty)
  const propertyKey = property.toLowerCase()
  const canonical: string[] | undefined = changes ? [] : undefined
  const { tokens: t, secret, http, literals } = tokenize(formula, canonical)
  const review = !secret && !sensitiveKey(property) && (t[0] === '=' || app.format === 'Controls JSON')
  let field: FieldRevision | undefined
  if (changes) {
    // Réutiliser les jetons qui excluent déjà les chaînes et commentaires Power Fx.
    let preview: string | undefined
    if (review && t.length <= 100) {
      const tokens = t.slice(t[0] === '=' ? 1 : 0).map((token) => {
        if (token === '"') return '«…»'
        if (/^\d+$/.test(token)) return token.length <= 3 ? token : '…'
        return /^[\p{L}_']/u.test(token) ? safeLabel(token) : token
      })
      const text = tokens
        .join(' ')
        .replace(/\s+([,;)\]}.])/g, '$1')
        .replace(/([(\[{.])\s+/g, '$1')
        .replace(/([\p{L}\d_]) \(/gu, '$1(')
      if (text !== '«…»' && text.length <= 240)
        preview = text
          .replace(/([<>!]) =/g, '$1=')
          .replaceAll('< >', '<>')
          .replaceAll('& &', '&&')
          .replaceAll('| |', '||')
    }
    const names = new Set<string>(),
      assignments = new Set<string>()
    if (!secret && !sensitiveKey(property))
      for (let i = 0; i < t.length; i++) {
        const symbol = identifier(t[i])
        if (!symbol || t[i + 1] === ':') continue
        const label = safeLabel(symbol)
        if (label === '[masqué]') continue
        const fn = t[i - 1] === '(' ? (t[i - 2] ?? '') : ''
        const collect = /^(ClearCollect|Collect|Clear)$/i.test(fn)
        const dest = collect ? index.find(symbol) : undefined
        if (/^Set$/i.test(fn) || (collect && (!dest || dest.inferred || dest.kind === 'Collection')))
          assignments.add(label)
        else names.add(label)
      }
    if (secret) literals.push('Valeur sensible possible')
    field = {
      name: property,
      stamp: revision(formula),
      preview,
      names: [...names],
      assignments: [...assignments],
      literals,
    }
    // Ne pas recommander la mutualisation d’un paramètre sensible, même court.
    if (
      review &&
      canonical &&
      !canonical.some(
        (part) => part.startsWith('"') && /(?:token|secret|password|api[_-]?key)\s*[:=]/i.test(part),
      )
    ) {
      const reuse = reuseCandidate(canonical, propertyKey, page.kind === 'Composant')
      if (reuse) field.reuse = reuse
    }
    changes.push(field)
  }
  const usage = (mode: Mode): Usage => ({ page: page.name, control, property, mode })
  const columns = new Map<DataSource, Set<string>>()
  function column(source: DataSource, key: string) {
    if (!key) return
    index.column(source, key)
    if (!columns.has(source)) columns.set(source, new Set())
    columns.get(source)!.add(safeLabel(key))
  }
  const touches = new Map<DataSource, Mode>()
  const mark = (source: DataSource, mode: Mode) => {
    if (!touches.has(source) || mode === 'Suppression' || mode === 'Écriture') touches.set(source, mode)
  }
  if (secret)
    note('APP-04', 'Une valeur littérale évoque une clé ou un jeton. Sa valeur est masquée.', property)
  if (http) note('APP-08', 'Une formule ouvre une adresse HTTP.', property)
  if (propertyKey === 'datafield' && binding) {
    const field = /^\s*=?\s*"([^"]{1,200})"\s*$/.exec(formula)?.[1]
    if (field) {
      column(binding, field)
      mark(binding, 'Liaison')
    }
  }
  const stack: Scope[] = []
  const records: (string | undefined)[] = []
  let repeated = false,
    copied = false,
    unhandled = false,
    removeAll = false,
    navigate = false
  for (let i = 0; i < t.length; i++) {
    const token = t[i]
    if (token === ')') {
      stack.pop()
      continue
    }
    const scope = stack.at(-1)
    if (token === '{') {
      // UpdateContext écrit sur l'écran courant, Navigate sur sa destination.
      const local =
        scope &&
        scope.depth === records.length &&
        ((scope.call === 'updatecontext' && scope.argument === 0) ||
          (scope.call === 'navigate' && scope.argument === 2))
      records.push(local ? scope.contextPage : undefined)
    } else if (token === '}') records.pop()
    if (token === ',' || token === ';') {
      if (scope && scope.depth === records.length) scope.argument++
      continue
    }
    const predicate =
      scope?.source &&
      ((scope.call === 'filter' && scope.argument > 0) ||
        (scope.call === 'lookup' && scope.argument === 1))
        ? scope
        : scope?.predicate
    if (token === '(') {
      const call = (t[i - 1] ?? '').toLowerCase()
      const first = identifier(t[i + 1])
      if (field && review && delegation && t[i - 2] !== '.') {
        delegation.table(field, call, t, i + 1)
        if (predicate?.source) {
          const pos = columnPosition(t, i + 1, predicate)
          const arg = identifier(t[pos])
          if (arg && [',', ';', ')'].includes(t[pos + 1]))
            delegation.predicate(field, predicate.source, call, arg)
        }
      }
      const mode = calls.get(call)
      let source: DataSource | undefined
      let contextPage = call === 'updatecontext' ? page.name : undefined
      if (call === 'run' && t[i - 2] === '.' && identifier(t[i - 3])) {
        app.calls ??= []
        if (app.calls.length >= 15000) throw new RangeError()
        app.calls.push({ name: safeLabel(identifier(t[i - 3])), page: page.name, control, property })
      }
      if (call === 'navigate') {
        navigate = true
        const target = [',', ';', ')'].includes(t[i + 2])
          ? pageNames.get(first.toLowerCase())
          : undefined
        contextPage = target
        if (target && !page.destinations.includes(target)) page.destinations.push(target)
        if (
          !target &&
          first &&
          field &&
          review &&
          (field.unresolved?.length ?? 0) < 100 &&
          [',', ';', ')'].includes(t[i + 2]) &&
          t[i - 2] !== '.' &&
          !stack.some((s) => s.call === 'with' || s.call === 'forall')
        ) {
          const label = safeLabel(first)
          if (label !== '[masqué]' && !field.unresolved?.includes(label))
            (field.unresolved ??= []).push(label)
        }
      }
      if (call === 'submitform' && first)
        pending.push({ name: first.toLowerCase(), usage: usage('Écriture') })
      if (mode && first && t[i + 2] !== '(' && t[i + 2] !== '.') {
        const collection = call === 'clearcollect' || call === 'collect'
        source = index.find(first) ?? index.add(first, collection ? 'Collection' : 'Indéterminée')
        if (collection && source.inferred) source.kind = 'Collection'
        mark(source, mode)
        if (call === 'clearcollect' && [',', ';'].includes(t[i + 2])) {
          const from = identifier(t[i + 3])
          if (from && t[i + 4] !== '(' && t[i + 4] !== '.') {
            const origin = index.find(from) ?? index.add(from)
            mark(origin, 'Lecture')
            copied ||= origin.kind !== 'Collection'
            if (source.kind === 'Collection' && origin !== source) copies.set(source, origin)
          }
        }
        if (source.kind !== 'Collection') {
          if (call === 'removeif' && /^true$/i.test(t[i + 3]) && t[i + 4] === ')') removeAll = true
          if (mode !== 'Lecture' && !stack.some((s) => s.call === 'iferror')) unhandled = true
          if (
            stack.some((s) => s.call === 'forall') &&
            /^(lookup|patch|remove|update|filter)$/.test(call)
          )
            repeated = true
        }
      }
      if (stack.length >= 80) throw new RangeError()
      // Les parenthèses et les opérateurs logiques conservent la portée du filtre.
      const logical = /^(and|or|not|[,(;!&|])$/.test(call)
      const alias = /^as$/i.test(t[i + 2]) ? identifier(t[i + 3]).toLowerCase() : undefined
      stack.push({
        call,
        source,
        alias,
        predicate: logical ? predicate : undefined,
        argument: 0,
        depth: records.length,
        contextPage,
      })
      continue
    }
    const key = identifier(token)
    const localPage = records.at(-1)
    if (localPage && field && review && key && t[i + 1] === ':') {
      const label = safeLabel(key)
      if (label !== '[masqué]') (field.contexts ??= []).push({ page: localPage, name: label })
    }
    if (predicate?.source && field && review && t[i - 1] !== '.') {
      const pos = columnPosition(t, i, predicate)
      const arg = identifier(t[pos])
      if (arg && t[pos + 1] !== '.')
        for (const operator of [t[i - 1], t[pos + 1]])
          if (/^(in|exactin|!|<|>)$/i.test(operator))
            delegation?.predicate(field, predicate.source, operator.toLowerCase(), arg)
    }
    if (/^as$/i.test(t[i - 1])) continue
    if (t[i - 1] !== '.' && t[i + 1] === '.') {
      const row = rowScope(stack, token)
      if (row) {
        if (row.source) column(row.source, identifier(t[i + 2]))
        continue
      }
    }
    if (key && t[i - 1] !== '.' && t[i + 1] !== '(' && t[i + 1] !== ':') {
      const source = index.find(key)
      if (source) {
        mark(source, propertyKey === 'datasource' ? 'Liaison' : 'Lecture')
        if (t[i + 1] === '.') column(source, identifier(t[i + 2]))
      }
    }
    if (/^this(item|record)$/i.test(token) && t[i + 1] === '.') {
      const source = /^thisitem$/i.test(token) ? binding : (scope?.source ?? binding)
      if (source) {
        column(source, identifier(t[i + 2]))
        mark(source, 'Lecture')
      }
    }
    if (scope?.source && scope.argument && key && t[i - 1] !== '.' && t[i + 1] !== '(') {
      if (
        (t[i + 1] === ':' &&
          ['patch', 'update', 'updateif', 'collect', 'clearcollect'].includes(scope.call)) ||
        (['filter', 'lookup', 'sort', 'showcolumns', 'distinct', 'removeif'].includes(scope.call) &&
          [',', ';', '('].includes(t[i - 1]) &&
          ['=', '<', '>', ',', ';', ')', '.'].includes(t[i + 1]))
      )
        column(scope.source, key)
    }
  }
  if (copied)
    note(
      'APP-02',
      'ClearCollect charge directement une table. Sur une grande source, la collection peut être incomplète.',
      property,
    )
  if (repeated) note('APP-03', 'Un accès aux données se trouve dans une boucle ForAll.', property)
  if (removeAll) note('APP-06', 'RemoveIf utilise une condition toujours vraie sur la source.', property)
  else if (unhandled && !t.some((token, i) => /^errors$/i.test(token) && t[i + 1] === '('))
    note(
      'APP-05',
      'Une opération de modification apparaît sans IfError englobant ni contrôle Errors dans cette propriété.',
      property,
    )
  if (navigate && propertyKey === 'onstart')
    note('APP-07', 'OnStart contient un appel à Navigate.', property)
  for (const [source, mode] of touches) {
    const fields = columns.get(source)
    index.record(source, { ...usage(mode), ...(fields && { columns: [...fields] }) })
  }
}
