import { literalKinds, revision, stepRevisions, type Revisions } from './revisions'
import { references, resolveReads, type ColumnRead } from './references'
import {
  compact,
  email,
  embeddedSecret,
  fields,
  isRecord,
  safeLabel,
  sensitiveKey,
  str,
  type Fields,
} from './labels'
export { safeLabel } from './labels'
import type { Finding, Flow, Optimization, Severity, Step } from './model'
import { flowOptimizations } from './flowOptimizations'
import { parallelReads } from './parallel'

export type Rule = Pick<Finding, 'category' | 'severity' | 'title' | 'recommendation'>

export const penalties: Record<Severity, number> = { critical: 48, warning: 16, info: 4 }
export const rules: Record<string, Rule> = {
  'QUA-01': {
    category: 'quality',
    severity: 'info',
    title: 'Nom d’action générique',
    recommendation:
      'Utilisez un verbe et un objet métier, par exemple « Charger les factures à valider ».',
  },
  'QUA-02': {
    category: 'quality',
    severity: 'warning',
    title: 'Conteneur vide',
    recommendation: 'Ajoutez le traitement attendu ou retirez le bloc s’il est inutile.',
  },
  'QUA-03': {
    category: 'quality',
    severity: 'info',
    title: 'Flux volumineux',
    recommendation:
      'Isolez les traitements réutilisables dans des flux enfants et regroupez les étapes par responsabilité.',
  },
  'PER-01': {
    category: 'performance',
    severity: 'warning',
    title: 'Boucles imbriquées',
    recommendation:
      'Filtrez les collections en amont et vérifiez si une jointure à la source ou une opération Sélectionner peut remplacer la boucle interne.',
  },
  'PER-02': {
    category: 'performance',
    severity: 'warning',
    title: 'Lecture répétée dans une boucle',
    recommendation:
      'Si la donnée reste stable, exécutez la requête avant la boucle et réutilisez sa sortie à chaque itération.',
  },
  'PER-03': {
    category: 'performance',
    severity: 'warning',
    title: 'Lecture sans filtre ni limite explicite',
    recommendation:
      'Ajoutez un filtre côté source ou limitez le nombre de lignes aux besoins du traitement. Vérifiez aussi la pagination.',
  },
  'PER-04': {
    category: 'performance',
    severity: 'info',
    title: 'Requête identique',
    recommendation:
      'Réutilisez le résultat de la première lecture si aucune modification intermédiaire ne justifie une actualisation.',
  },
  'SEC-01': {
    category: 'security',
    severity: 'critical',
    title: 'Secret potentiel codé en dur',
    recommendation:
      'Vérifiez la valeur à la source. Si elle est active, révoquez-la, puis utilisez un coffre de secrets ou une connexion gérée.',
  },
  'SEC-02': {
    category: 'security',
    severity: 'warning',
    title: 'Requête HTTP non chiffrée',
    recommendation: 'Vérifiez que le service accepte HTTPS et remplacez l’adresse HTTP.',
  },
  'SEC-03': {
    category: 'security',
    severity: 'info',
    title: 'Adresse e-mail en dur',
    recommendation:
      'Vérifiez les destinataires de production et placez les adresses qui dépendent de l’environnement dans une variable de solution.',
  },
  'REL-01': {
    category: 'reliability',
    severity: 'warning',
    title: 'Échec sans traitement explicite',
    recommendation:
      'Regroupez les appels dans une étendue et configurez une branche « Exécuter après » en cas d’échec ou d’expiration pour journaliser et signaler l’incident.',
  },
  'REL-02': {
    category: 'reliability',
    severity: 'warning',
    title: 'Dépendance à vérifier',
    recommendation:
      'Vérifiez les actions précédentes et les statuts sélectionnés dans « Exécuter après » pour cette branche.',
  },
  'REL-03': {
    category: 'reliability',
    severity: 'info',
    title: 'Nouvelles tentatives désactivées',
    recommendation:
      'Si l’opération peut être répétée sans créer de doublon, envisagez une stratégie de nouvelle tentative avec délai progressif.',
  },
  'REL-04': {
    category: 'reliability',
    severity: 'info',
    title: 'Boucle Jusqu’à sans borne explicite',
    recommendation:
      'Définissez une durée maximale ou un nombre maximal d’itérations, puis traitez le cas où la condition reste fausse.',
  },
  'REL-05': {
    category: 'reliability',
    severity: 'warning',
    title: 'Définition incomplète',
    recommendation:
      'Vérifiez la présence d’un déclencheur et d’au moins une action dans le flux exporté.',
  },
}

/** Les exports de solution, de package et les champs Dataverse n’ont pas la même enveloppe. */
function unwrap(input: unknown, fallbackName: string) {
  let node = input
  let name = ''
  const parameters = new Set<Fields>()
  for (let depth = 0; depth < 10; depth++) {
    if (typeof node === 'string') {
      try {
        node = JSON.parse(node.replace(/^\uFEFF/, ''))
      } catch {
        return null
      }
    }
    if (!isRecord(node)) return null
    const properties = fields(node.properties)
    if (isRecord(node.parameters)) parameters.add(node.parameters)
    if (isRecord(properties.parameters)) parameters.add(properties.parameters)
    const internal = str(node.name)
    name =
      str(properties.displayName) ||
      str(node.displayName) ||
      name ||
      (/^[{]?[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}[}]?$/i.test(internal) ? '' : internal)
    if (isRecord(node.actions) && isRecord(node.triggers)) {
      return { definition: node, parameters, name: safeLabel(name || fallbackName) }
    }
    node =
      node.definition ??
      properties.definition ??
      node.clientdata ??
      node.clientData ??
      node.workflow ??
      node.value ??
      node.properties
  }
  return null
}

const genericNames = new Set([
  'applytoeach',
  'appliqueràchacun',
  'appliquerachacun',
  'appliqueràchaque',
  'condition',
  'switch',
  'basculer',
  'étendue',
  'scope',
  'dowhile',
  'dountil',
  'jusquà',
  'fairejusquà',
  'compose',
  'composer',
  'message',
  'action',
  'test',
  'nouvelleétape',
  'initializevariable',
  'initialiserunevariable',
  'initialiserlavariable',
  'définirunevariable',
  'définirlavariable',
  'setvariable',
  'sendanemailv2',
  'envoyerunemailv2',
  'envoyeruncourrierv2',
  'getitems',
  'obtenirleséléments',
  'créerunélément',
  'createitem',
  'filterarray',
  'filtreruntableau',
  'parsejson',
  'analyserlejson',
  'listrows',
  'listerleslignes',
  'requêtehttp',
])

function isGeneric(name: string, type: string, operation: string) {
  const label = compact(name.slice(0, 120).replace(/[_\s-]*\d+$/, ''))
  return !label || genericNames.has(label) || label === compact(type) || label === compact(operation)
}

function connectorInfo(action: Fields) {
  const inputs = fields(action.inputs)
  const host = fields(inputs.host)
  const raw = str(host.apiId) || str(host.connectionReferenceName) || str(host.connectionName)
  const connector = /^https?:\/\//i.test(raw)
    ? '[masqué]'
    : raw
        .split('/')
        .pop()
        ?.replace(/^shared_/, '')
        .replace(/_\d+$/, '')
  const operation = str(host.operationId)
  return {
    ...(connector && { connector: safeLabel(connector) }),
    ...(operation && { operation: safeLabel(operation) }),
  }
}

// Les observations ne conservent ni les paramètres, ni les entrées, ni les URL.
// Limiter aussi le parcours d’un JSON très profond, indépendamment de la profondeur des branches.
function inspectValues(root: unknown) {
  let secret = false,
    address = false,
    dynamic = false
  function visit(value: unknown, sensitive: boolean, depth: number) {
    if (depth > 80) throw new RangeError()
    if (Array.isArray(value)) {
      for (const item of value) visit(item, sensitive, depth + 1)
    } else if (isRecord(value)) {
      const namedSecret =
        sensitiveKey(str(value.name)) || /^secure(string|object)$/i.test(str(value.type))
      for (const [key, child] of Object.entries(value)) {
        // Une propriété « password » dans un schéma décrit le type attendu, pas une valeur.
        if (
          key === 'schema' &&
          isRecord(child) &&
          ('properties' in child || 'type' in child || '$schema' in child)
        )
          continue
        visit(
          child,
          sensitive || sensitiveKey(key) || (namedSecret && (key === 'value' || key === 'defaultValue')),
          depth + 1,
        )
      }
    } else if (typeof value === 'string' || typeof value === 'number') {
      const text = String(value).trim()
      if (!text || /^[*•]+$/.test(text)) return
      const expression = /^@[a-z]\w*\s*\(/i.test(text) || text.includes('@{')
      dynamic ||= expression
      address ||= text.includes('@') && email.test(text)
      secret ||= (sensitive && !expression) || embeddedSecret.test(text)
    }
  }
  visit(root, false, 0)
  return { secret, address, dynamic }
}

// Comparer le contenu des requêtes indépendamment de l’ordre des clés JSON.
function requestKey(type: string, inputs: unknown) {
  return JSON.stringify([type, inputs], (_, value) =>
    isRecord(value)
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, value[key]]),
        )
      : value,
  )
}

function parameterHasSecret(parameters: Fields) {
  return Object.entries(parameters).some(([name, parameter]) => {
    const value = isRecord(parameter) ? parameter.value : parameter
    return inspectValues({
      name,
      type: fields(parameter).type,
      defaultValue: fields(parameter).defaultValue,
      value,
    }).secret
  })
}

const listReads =
  /^(?:getitems|getrows|listrows|listrecords|listrecordswithorganization|getfiles|getfileitems|getentities|listrowsinatable)$/i
const requests =
  /^(?:http|httpwebhook|workflow|function|openapiconnection(?:webhook)?|apiconnection(?:webhook)?|serviceprovider)$/i
const validStatus = new Set(['Succeeded', 'Failed', 'Skipped', 'TimedOut'])
const isLoop = (type: string) => /^(?:foreach|until)$/i.test(type)
type Context = {
  parentId?: string
  branch?: string
  path: string
  loops: number
  depth: number
  covered: boolean
}

export function analyzeFlow(
  input: unknown,
  fallbackName: string,
  id: string,
  revisions?: Revisions,
): Flow | null {
  const parsed = unwrap(input, fallbackName)
  if (!parsed) return null
  const { definition, parameters, name } = parsed
  const steps: Step[] = []
  const loops = new Map<string, string>()
  const columnReads = new Map<Step, ColumnRead[]>()
  const referencedActions = new Map<string, Set<string>>()
  const rawActions = new Map<string, Fields>()
  const optimizations: Optimization[] = []
  const missingActions: { stepId: string; name: string }[] = []
  const findings: Finding[] = []
  const scores = { quality: 100, performance: 100, security: 100, reliability: 100 }
  let count = 0,
    edges = 0
  function report(rule: string, path: string, detail: string, stepId?: string) {
    const metadata = rules[rule]!
    findings.push({ rule, path, detail, ...(stepId && { stepId }), ...metadata })
    const { category, severity } = metadata
    scores[category] = Math.max(0, scores[category] - penalties[severity])
  }

  function scanGroup(group: unknown, context: Context, trigger = false) {
    if (!isRecord(group) || context.depth > 32) throw new RangeError()
    const ids = new Map<string, string>()
    const handled = new Set<string>()
    const reads = new Set<string>()
    // Les actions ne sont pas forcément enregistrées dans leur ordre d’exécution.
    for (const [key, action] of Object.entries(group)) {
      if (++count > 2000 || !isRecord(action) || !str(action.type)) throw new RangeError()
      ids.set(key, 's' + count)
      for (const [target, statuses] of Object.entries(fields(action.runAfter))) {
        if (++edges > 10000) throw new RangeError()
        if (
          key !== target &&
          Array.isArray(statuses) &&
          statuses.includes('Failed') &&
          statuses.every((status) => validStatus.has(status))
        )
          handled.add(target)
      }
    }
    if (!trigger) optimizations.push(...parallelReads(group, ids))
    for (const [key, stepId] of ids) {
      const action = fields(group[key])
      rawActions.set(stepId, action)
      const type = str(action.type)
      const { parentId, branch } = context
      const step: Step = {
        id: stepId,
        name: safeLabel(key),
        type: safeLabel(type),
        ...connectorInfo(action),
        ...(parentId && { parentId }),
        ...(branch && { branch }),
        ...(trigger && { trigger }),
        after: [],
      }
      const names = revisions ? new Set<string>() : undefined
      references(step, action, columnReads, loops, names)
      if (names?.size) referencedActions.set(stepId, names)
      if (revisions) revisions[id + '/' + step.id] = stepRevisions(action)
      steps.push(step)
      const ancestors =
        context.path.length > 360
          ? context.path.slice(0, 100) + ' … ' + context.path.slice(-200)
          : context.path
      const path = [ancestors, branch, step.name].filter(Boolean).join(' › ')
      const note = (rule: string, detail: string) => report(rule, path, detail, stepId)
      let broken = action.runAfter !== undefined && !isRecord(action.runAfter)
      for (const [target, raw] of Object.entries(fields(action.runAfter))) {
        const source = ids.get(target)
        if (revisions && !source) {
          const label = safeLabel(target)
          if (label !== '[masqué]') missingActions.push({ stepId, name: label })
        }
        const statuses = Array.isArray(raw) ? raw.filter((s) => validStatus.has(s)) : []
        if (
          !source ||
          source === stepId ||
          !Array.isArray(raw) ||
          !statuses.length ||
          statuses.length !== raw.length
        ) {
          broken = true
        } else {
          step.after.push({ id: source, statuses: [...new Set<string>(statuses)] })
        }
      }
      if (broken) {
        step.invalidAfter = true
        note(
          'REL-02',
          'Une dépendance vise une étape absente de la branche, l’action elle-même ou un statut inconnu.',
        )
      }
      if (!trigger && isGeneric(key, type, step.operation || ''))
        note(
          'QUA-01',
          'Le nom reprend un libellé par défaut ou le type de l’action, sans préciser son rôle dans le flux.',
        )

      const inputs = fields(action.inputs)
      const signals = inspectValues({
        inputs: action.inputs,
        expression: action.expression,
        foreach: action.foreach,
        conditions: action.conditions,
      })
      if (signals.secret)
        note(
          'SEC-01',
          'Un champ sensible ou une signature d’authentification contient une valeur littérale. La valeur est masquée.',
        )
      if (signals.address)
        note('SEC-03', 'Une adresse e-mail figure directement dans la définition de cette étape.')
      if (/^http:\/\//i.test(str(inputs.uri)))
        note('SEC-02', 'L’adresse de destination utilise le protocole HTTP.')

      const covered = context.covered || handled.has(key)
      if (!trigger && requests.test(type)) {
        if (!covered)
          note(
            'REL-01',
            'Aucune étape de cette branche ou d’un bloc parent ne cible explicitement l’état « Échec » de cet appel.',
          )
        if (str(fields(inputs.retryPolicy ?? action.retryPolicy).type).toLowerCase() === 'none')
          note('REL-03', 'La stratégie de nouvelle tentative est explicitement définie sur « Aucune ».')
        const list = listReads.test(step.operation || '')
        const read =
          list ||
          /^(?:[Gg]et|[Ll]ist|[Ss]earch|[Ff]etch|[Rr]ead)[A-Z_]/.test(step.operation || '') ||
          str(inputs.method).toUpperCase() === 'GET'
        if (read && !signals.dynamic) {
          if (context.loops)
            note(
              'PER-02',
              'Les paramètres de lecture ne contiennent pas d’expression dynamique. La même requête peut partir à chaque tour.',
            )
          const fingerprint = requestKey(type, action.inputs)
          if (reads.has(fingerprint))
            note(
              'PER-04',
              'Une autre étape de cette branche effectue une lecture avec les mêmes entrées statiques.',
            )
          reads.add(fingerprint)
        }
        if (
          list &&
          !Object.entries(fields(inputs.parameters ?? inputs.queries)).some(
            ([key, value]) =>
              /^(?:\$?(?:filter|top|countlimit)|fetchxml|filterquery|folderpath|viewid)$/i.test(key) &&
              (typeof value === 'number' ? value > 0 : str(value).trim() !== ''),
          )
        )
          note(
            'PER-03',
            'Aucune restriction de lignes n’a été repérée dans les paramètres de cette opération de liste.',
          )
      }
      const loop = isLoop(type)
      if (loop && context.loops)
        note(
          'PER-01',
          'Cette boucle peut multiplier le nombre d’exécutions par le nombre d’éléments de la boucle extérieure.',
        )
      if (/^until$/i.test(type) && !fields(action.limit).count && !fields(action.limit).timeout)
        note(
          'REL-04',
          'La définition ne précise ni durée limite ni nombre maximal d’itérations pour cette boucle.',
        )

      const child: Context = {
        path,
        parentId: stepId,
        covered,
        loops: context.loops + Number(loop),
        depth: context.depth + 1,
      }
      const previous = steps.length
      if (action.actions !== undefined)
        scanGroup(action.actions, { ...child, branch: /^if$/i.test(type) ? 'Si oui' : undefined })
      if (action.else !== undefined)
        scanGroup(fields(action.else).actions ?? {}, { ...child, branch: 'Si non' })
      let index = 0
      for (const value of Object.values(fields(action.cases))) {
        scanGroup(fields(value).actions ?? {}, { ...child, branch: 'Cas ' + ++index })
      }
      if (action.default !== undefined)
        scanGroup(fields(action.default).actions ?? {}, { ...child, branch: 'Par défaut' })
      if (previous === steps.length && (loop || /^(?:scope|if|switch)$/i.test(type)))
        note('QUA-02', 'Ce bloc ne contient aucune action à exécuter.')
    }
  }

  const context = { path: '', loops: 0, depth: 0, covered: false }
  try {
    if ([...parameters].some(parameterHasSecret))
      report(
        'SEC-01',
        name,
        'Un paramètre sensible du flux contient une valeur littérale. La valeur est masquée.',
      )
    scanGroup(definition.triggers, context, true)
    const triggers = steps.length
    scanGroup(definition.actions, context)
    if (!triggers || steps.length === triggers)
      report('REL-05', name, 'Il manque un déclencheur ou une action dans cette définition.')
    if (steps.length - triggers > 50)
      report('QUA-03', name, 'Le flux comporte plus de 50 actions, y compris les actions imbriquées.')
  } catch (error) {
    if (error instanceof RangeError) return null
    throw error
  }
  const score = Object.values(scores).reduce((sum, value) => sum + value, 0) / 4
  resolveReads(steps, columnReads, loops)
  optimizations.push(...flowOptimizations(steps, rawActions))
  if (revisions) {
    try {
      revisions[id] = [{ name: 'Définition', stamp: revision([definition, ...parameters]) }]
      // Une expression peut lire une étape d'une autre branche. Attendre la fin
      // du parcours, contrairement à runAfter qui vise seulement le bloc courant.
      const defined = new Set(steps.map((s) => s.name.toLowerCase()))
      for (const [stepId, names] of referencedActions)
        for (const name of names)
          if (!defined.has(name.toLowerCase())) missingActions.push({ stepId, name })
      if (missingActions.length) revisions[id][0].missingActions = missingActions
      const settings = new Map<string, unknown[]>()
      for (const group of parameters)
        for (const [key, value] of Object.entries(group)) {
          const list = settings.get(key) ?? []
          list.push(value)
          settings.set(key, list)
        }
      for (const [key, values] of settings)
        revisions[id].push({
          name: 'Paramètre · ' + safeLabel(key),
          stamp: revision(values),
          literals: literalKinds(values),
        })
    } catch {
      return null
    }
  }
  return { id, name, steps, findings, scores, score, ...(optimizations.length && { optimizations }) }
}
