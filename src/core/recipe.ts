import { triggerTiming } from './trigger'
import { appFields } from './revisions'
import type { Change, Detail, Snapshot } from './compare'
import { dataGroups } from './dataverse'
import { sourceLabel, locationName, type Destination } from './explore'
import { md } from './documentation'

export const statuses = ['À tester', 'Réussi', 'Échec', 'Bloqué', 'Non applicable'] as const
export type Result = { status: (typeof statuses)[number]; comment: string }
export type Results = Partial<Record<number, Result>>
export const pending: Result = { status: statuses[0], comment: '' }

type Scenario = {
  action: string
  expected: string
  priority: 'Haute' | 'Normale'
}
export type TestCase = Scenario & {
  component: string
  location: string
  target?: Destination
}

function test(action: string, expected: string, high = false): Scenario {
  return { action, expected, priority: high ? 'Haute' : 'Normale' }
}

// Seuls les aperçus réduits permettent de préciser la consigne. Ne jamais rejouer une formule.
function itemsTest(preview: string) {
  const filter = /^Filter\([\p{L}\d_]+[,;] ([\p{L}\d_]+) = (true|false)\)$/iu.exec(preview)
  if (filter) {
    const [yes, no] = filter[2].toLowerCase() === 'true' ? ['vrai', 'faux'] : ['faux', 'vrai']
    return test(
      'Préparer deux lignes. Régler « ' +
        filter[1] +
        ' » à ' +
        yes +
        ' sur la première et à ' +
        no +
        ' sur la seconde. Ouvrir la liste, inverser les valeurs et actualiser.',
      'Seule la ligne où « ' +
        filter[1] +
        ' » vaut ' +
        yes +
        ' apparaît. Après actualisation, elle disparaît et l’autre est visible.',
    )
  }
  return /\bFilter\(/i.test(preview)
    ? test(
        'Ouvrir la liste avec des lignes qui satisfont le filtre et d’autres qui en sont exclues. Tester aussi un filtre sans résultat.',
        'Seules les lignes attendues apparaissent. La liste se vide quand aucune ligne ne correspond.',
      )
    : test(
        'Ouvrir le contrôle avec des données de test puis une source vide.',
        'Le contenu et l’ordre correspondent aux données attendues. Aucune ancienne ligne ne reste affichée.',
      )
}

function appTests(field: string, preview = ''): Scenario[] {
  if (/^Items$/i.test(field)) return [itemsTest(preview)]
  // Un bouton peut écrire, appeler un flux et changer d’écran lors du même clic.
  const tests: Scenario[] = []
  if (/\b(RemoveIf|Remove)\(/i.test(preview))
    tests.push(
      test(
        'Préparer deux lignes fictives et déclencher la suppression pour une seule.',
        'Seule la ligne ciblée disparaît, y compris après actualisation.',
        true,
      ),
    )
  if (/\b(Patch|SubmitForm|UpdateIf|Update)\(/i.test(preview))
    tests.push(
      test(
        'Enregistrer une modification sur une ligne fictive puis rouvrir cette ligne. Réessayer avec une saisie invalide.',
        'La modification valide est conservée une seule fois. La saisie invalide est signalée sans altérer la ligne.',
        true,
      ),
    )
  if (/\bRun\(/i.test(preview))
    tests.push(
      test(
        'Déclencher une fois l’appel avec des données fictives et consulter l’historique du flux.',
        'Le flux reçoit les paramètres attendus une seule fois et l’application restitue le résultat.',
        true,
      ),
    )
  if (/^(OnStart|StartScreen)$/i.test(field))
    tests.push(
      test(
        'Ouvrir l’application dans une session neuve puis la relancer.',
        'Le bon écran s’ouvre et les données initiales sont disponibles sans doublon.',
        true,
      ),
    )
  if (field === 'Navigation' || /\bNavigate\(/i.test(preview))
    tests.push(
      test(
        'Suivre la navigation depuis cet écran, puis revenir en arrière.',
        'Le bon écran s’ouvre avec le contexte attendu et le retour reste possible.',
      ),
    )
  if (/^(DisplayMode|Visible)$/i.test(field))
    tests.push(
      test(
        'Essayer le contrôle dans les situations où il doit être disponible puis indisponible.',
        'Le contrôle est visible et utilisable uniquement dans les cas prévus.',
      ),
    )
  if (tests.length) return tests
  return [
    test(
      'Ouvrir cet élément et reproduire son usage courant puis un cas sans donnée.',
      'L’affichage et les actions correspondent au comportement prévu, sans erreur de formule.',
    ),
  ]
}

function schedule(interval?: string) {
  return test(
    'Contrôler la planification et comparer deux déclenchements successifs dans l’historique de test.',
    interval
      ? 'L’intervalle prévu est de ' + interval + '. Aucune exécution en double.'
      : 'Les horaires et le fuseau correspondent à la planification prévue, sans exécution en double.',
    true,
  )
}
function polling(interval?: string) {
  return test(
    'Contrôler la fréquence de vérification' +
      (interval ? ' (' + interval + ')' : '') +
      '. Observer un cycle sans événement, puis provoquer un événement éligible dans un environnement de test.',
    'Sans événement, le flux ne démarre pas. L’événement éligible est traité une seule fois après sa détection.',
    true,
  )
}
function flowTest(details: Detail[], timing?: ReturnType<typeof triggerTiming>) {
  const has = (pattern: RegExp) => details.some((d) => pattern.test(d.field))
  if (timing && has(/^(Récurrence|Déclencheur)/))
    return timing.periodic ? schedule(timing.interval) : polling(timing.interval)
  if (has(/^(Condition|Cas|Après)/))
    return test(
      'Exécuter le flux avec un cas pour chaque branche ou état de l’étape précédente.',
      'Chaque cas suit uniquement les étapes prévues, y compris en cas d’erreur.',
      true,
    )
  if (has(/Filtre|Limite de lignes|Pagination|Sélection|Colonnes|Boucle/))
    return test(
      'Essayer un lot vide puis un lot de plusieurs pages avec des lignes repères au début et à la fin.',
      'Les lignes et colonnes attendues sont traitées, sans omission ni doublon.',
      true,
    )
  if (has(/Délai|Nouvelle tentative|Parallélisme/))
    return test(
      'Simuler une indisponibilité temporaire sur une connexion de test puis rétablir le service.',
      'Les délais et reprises sont respectés sans répéter une écriture.',
      true,
    )
  return test(
    'Déclencher le flux avec un exemple valide puis un cas en erreur. Inspecter les entrées et sorties de cette étape.',
    'La sortie attendue est produite une seule fois. Le cas en erreur est traité sans effet indésirable.',
    true,
  )
}

function dataTest(details: Detail[]) {
  const type = details.find((d) => d.field === 'Type')?.after
  const relation = details.find((d) => d.field === 'Relation')
  if (relation && !relation.after)
    return test(
      'Ouvrir une ligne de test précédemment liée, puis enregistrer une nouvelle ligne sans cette relation.',
      'La relation retirée n’est plus requise. Les deux lignes restent consultables sans erreur de liaison.',
      true,
    )
  if (relation)
    return test(
      'Associer un enregistrement de test à une cible existante puis rouvrir le lien.',
      'La relation pointe vers le bon enregistrement après actualisation.',
      true,
    )
  if (details.some((d) => d.field === 'Obligatoire'))
    return test(
      'Saisir une ligne de test avec et sans valeur dans cette colonne.',
      'La règle de saisie obligatoire est respectée et toute erreur est expliquée.',
      true,
    )
  return test(
    type
      ? 'Enregistrer une valeur de type « ' + type + ' » et relire une ligne antérieure au changement.'
      : 'Vérifier la source cible et relire une ligne de référence avec un compte de test.',
    'Les champs attendus sont accessibles et leurs valeurs sont conservées sans perte ni conversion inattendue.',
    !!type,
  )
}
function variableTest() {
  return test(
    'Contrôler le paramètre dans l’environnement de test et lancer un parcours qui l’utilise.',
    'Le parcours utilise la configuration de test et ne contacte pas un autre environnement.',
    true,
  )
}

function changesPlan(changes: Change[], current: Snapshot) {
  const triggers = new Map<string, ReturnType<typeof triggerTiming>>()
  for (const flow of current.audit.flows)
    for (const step of flow.steps)
      if (step.trigger) {
        const id = flow.id + '/' + step.id
        triggers.set(id, triggerTiming(step, current.revisions[id]))
      }
  const plan: TestCase[] = []
  for (const change of changes) {
    const { kind, name, status, target } = change
    const component = [status, kind, name].join(' · ')
    // Une étape peut changer de nombreux paramètres ensemble.
    const groups = new Map<string, Detail[]>()
    if (status === 'Modification') {
      for (const d of change.details) {
        if (d.technical) continue
        const key = kind === 'Application' ? [d.name, d.field].join(' › ') : d.name
        if (!groups.has(key)) groups.set(key, [])
        groups.get(key)!.push(d)
      }
    } else groups.set(name, [])
    for (const [label, details] of groups) {
      const first = details[0]
      const removed =
        status === 'Retrait' ||
        (first &&
          !first.target &&
          ['Action', 'Déclencheur', 'Écran', 'Contrôle', 'Colonne', 'Composant', 'Collection'].includes(
            first.field,
          ) &&
          first.after === undefined)
      const base = { component, location: label === name ? '' : label, target: first?.target ?? target }
      if (!removed && kind === 'Application') {
        for (const scenario of appTests(first?.field ?? '', first?.after))
          plan.push({ ...base, ...scenario })
        continue
      }
      let scenario: Scenario
      if (removed)
        scenario = test(
          'Confirmer le retrait dans les deux exports puis rejouer le parcours qui utilisait cet élément.',
          'Le retrait est volontaire. Le parcours de remplacement fonctionne sans référence manquante.',
          true,
        )
      else if (kind === 'Flux') {
        const t = base.target
        scenario = flowTest(
          details,
          t?.scope === 'flows' && t.stepId ? triggers.get(t.id + '/' + t.stepId) : undefined,
        )
      } else if (kind === 'Données') scenario = dataTest(details)
      else scenario = variableTest()
      plan.push({ ...base, ...scenario })
    }
  }
  return plan
}

function solutionPlan({ audit, revisions }: Snapshot) {
  const plan: TestCase[] = []
  for (const app of audit.apps ?? []) {
    const component = 'Application · ' + app.name
    const start: TestCase = {
      component,
      location: 'Démarrage',
      target: { scope: 'apps', id: app.id },
      ...appTests('OnStart')[0],
    }
    plan.push(start)
    for (const { field, location, page } of appFields(app, revisions)) {
      const target = { scope: 'apps' as const, id: app.id, location }
      if (page.kind === 'Application' && /^OnStart$/i.test(field.name)) {
        start.target = target
        start.location = locationName(location)
      }
      if (!/^(Items|OnSelect|OnChange|OnSuccess|OnVisible|OnCheck|OnUncheck)$/i.test(field.name))
        continue
      for (const scenario of appTests(field.name, field.preview))
        plan.push({ component, location: locationName(location), target, ...scenario })
    }
  }
  for (const flow of audit.flows) {
    const component = 'Flux · ' + flow.name
    const triggers = flow.steps.filter((s) => s.trigger)
    if (!triggers.length)
      plan.push({ component, location: '', target: { scope: 'flows', id: flow.id }, ...flowTest([]) })
    for (const step of triggers) {
      const fields = revisions[flow.id + '/' + step.id]
      const timing = triggerTiming(step, fields)
      plan.push({
        component,
        location: step.name,
        target: { scope: 'flows', id: flow.id, stepId: step.id },
        ...(timing
          ? timing.periodic
            ? schedule(timing.interval)
            : polling(timing.interval)
          : flowTest([])),
      })
    }
  }
  for (const group of dataGroups(audit))
    for (const [index, source] of group.sources.entries())
      plan.push({
        component: source.kind + ' · ' + sourceLabel(source),
        location: group.name,
        target: { scope: 'data', id: group.id, index },
        ...dataTest([]),
      })
  for (const name of audit.variables ?? [])
    plan.push({
      component: 'Variable · ' + name,
      location: '',
      target: { scope: 'map', id: 'param/' + name.toLowerCase() },
      ...variableTest(),
    })
  return plan
}

export function recipe(current: Snapshot, changes?: Change[]) {
  const plan = changes ? changesPlan(changes, current) : solutionPlan(current)
  return plan.sort((a, b) => Number(b.priority === 'Haute') - Number(a.priority === 'Haute'))
}

export function recipeMarkdown(title: string, cases: TestCase[], results: Results) {
  const lines = [
    '# Cahier de recette',
    '',
    md(title),
    '',
    'Scénarios proposés pour un environnement de test, à valider avec des données fictives.',
  ]
  for (const [i, item] of cases.entries()) {
    const { status, comment } = results[i] ?? pending
    lines.push(
      '',
      '## ' + (i + 1) + '. ' + [item.component, item.location].filter(Boolean).map(md).join(' · '),
      '',
      '- Priorité ' + item.priority.toLowerCase() + ' · ' + status,
      '- **Action** — ' + md(item.action),
      '- **Résultat attendu** — ' + md(item.expected),
    )
    if (comment.trim()) lines.push('- **Commentaire** — ' + md(comment))
  }
  return lines.join('\n')
}
