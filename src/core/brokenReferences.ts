import { appFields, contextKey } from './revisions'
import type { Snapshot } from './compare'
import { locationName, type Explorer } from './explore'
import type { Entry } from './insights'
import type { Location } from './model'

/** Un signal par cible et emplacement. Une absence dans l'export ne prouve pas une suppression. */
export function brokenReferences({ audit, revisions, filename }: Snapshot, explorer: Explorer): Entry[] {
  const entries: Entry[] = []
  const seen = new Set<string>()
  function add(name: string, detail: string, target: Entry['target']) {
    const location =
      target.scope === 'apps' && target.location
        ? locationName(target.location)
        : target.scope === 'flows'
          ? target.stepId
          : undefined
    const key = JSON.stringify([name.toLowerCase(), target.id, location])
    if (seen.has(key)) return
    seen.add(key)
    entries.push({ name, detail, target })
  }
  for (const flow of audit.flows) {
    const missing = revisions[flow.id]?.[0]?.missingActions
    if (!missing) continue
    const names = new Map(flow.steps.map((s) => [s.id, s.name]))
    for (const { stepId, name } of missing)
      add(
        'Étape introuvable · ' + name,
        flow.name +
          ' › ' +
          names.get(stepId) +
          ' · Vérifiez l’expression et la dépendance « Exécuter après ».',
        { scope: 'flows', id: flow.id, stepId },
      )
  }

  for (const app of audit.apps ?? []) {
    // Navigate accepte aussi une variable ou un contrôle. Les affectations
    // peuvent se trouver sur un autre écran analysé plus tard.
    const known = new Set<string>()
    const candidates: { name: string; location: Location }[] = []
    for (const page of app.pages)
      for (const control of page.controls) known.add(control.name.toLowerCase())
    for (const { field, location, page } of appFields(app, revisions)) {
      for (const name of field.assignments ?? []) known.add(name.toLowerCase())
      for (const local of field.contexts ?? []) known.add(contextKey(local.page, local.name))
      if (page.kind === 'Application' && /^Formulas$/i.test(field.name))
        for (const name of field.names ?? []) known.add(name.toLowerCase())
      for (const name of field.unresolved ?? []) candidates.push({ name, location })
    }
    const hint =
      audit.warnings.length || /\.pa\.yaml$/i.test(filename ?? '')
        ? 'Vérifiez que l’export contient tous les écrans.'
        : 'Vérifiez le nom de l’écran ou la valeur de la variable.'
    for (const { name, location } of candidates)
      if (!known.has(name.toLowerCase()) && !known.has(contextKey(location.page, name)))
        add(
          'Cible de navigation introuvable · ' + name,
          app.name + ' › ' + locationName(location) + ' · ' + hint,
          { scope: 'apps', id: app.id, location },
        )
  }
  for (const node of explorer.nodes.values()) {
    if (node.kind !== 'Flux' || node.target || node.name === '[masqué]') continue
    const ambiguous = node.subtitle === 'Appel ambigu'
    for (const { from, path, target } of node.incoming)
      add(
        (ambiguous ? 'Appel de flux ambigu · ' : 'Flux absent de l’export · ') + node.name,
        from.name +
          ' › ' +
          path +
          ' · ' +
          (ambiguous
            ? 'Plusieurs flux correspondent. Vérifiez le flux appelé.'
            : 'Vérifiez le nom ou la présence du flux dans la solution.'),
        target,
      )
  }
  return entries
}
