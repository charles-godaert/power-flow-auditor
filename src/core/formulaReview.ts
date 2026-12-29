import { appFields } from './revisions'
import type { Snapshot } from './compare'
import { adviceFor } from './delegation'
import { locationName } from './explore'
import type { Entry } from './insights'

// Proposer un usage commun uniquement si les propriétés concordent.
function purpose(occurrences: Entry[]) {
  const properties = new Set(
    occurrences.map(({ target }) =>
      target.scope === 'apps' ? target.location?.property.toLowerCase() : undefined,
    ),
  )
  if (properties.size !== 1) return
  switch ([...properties][0]) {
    case 'fill':
      return 'Couleur de fond commune'
    case 'color':
      return 'Couleur de texte commune'
    case 'visible':
      return 'Règle de visibilité'
    case 'displaymode':
      return 'Règle d’activation'
    case 'items':
      return 'Liste de valeurs'
    case 'onselect':
      return 'Action au clic'
    case 'onchange':
      return 'Gestion de la saisie'
    case 'text':
      return 'Texte calculé'
    case 'width':
      return 'Largeur commune'
  }
}

type Suggestion = { name: string; detail: string; preview?: string; occurrences: Entry[] }

export function formulaReview({ audit, revisions }: Snapshot) {
  const duplicates: Suggestion[] = []
  const delegation: Entry[] = []

  for (const app of audit.apps ?? []) {
    const groups = new Map<string, { preview?: string; local: boolean; occurrences: Entry[] }>()
    for (const { field, location, control } of appFields(app, revisions)) {
      const { reuse } = field
      if (!reuse && !field.delegation) continue
      const target = { scope: 'apps' as const, id: app.id, location }
      const name = locationName(location)
      for (const risk of field.delegation ?? []) {
        delegation.push({
          name: risk.label + ' · ' + risk.source + ' (' + risk.kind + ')',
          detail: app.name + ' · ' + name + ' · ' + adviceFor(risk),
          target,
        })
      }
      if (!reuse) continue
      let group = groups.get(reuse.stamp)
      if (!group) {
        group = { preview: field.preview, local: false, occurrences: [] }
        groups.set(reuse.stamp, group)
      }
      group.local ||= reuse.local
      group.occurrences.push({ name, detail: app.name + ' · ' + control.type, target })
    }
    for (const { preview, local, occurrences } of groups.values()) {
      if (occurrences.length < 2) continue
      duplicates.push({
        name:
          (local ? 'Composant' : 'Formule nommée') +
          ' · ' +
          (purpose(occurrences) ?? occurrences[0].name),
        preview,
        detail:
          app.name +
          ' · ' +
          (local
            ? 'Si ces contrôles ont le même rôle, créez un composant avec des entrées pour les valeurs locales et des événements pour les actions.'
            : 'Si ce calcul est commun aux écrans, définissez-le une seule fois dans App.Formulas. Vérifiez les variables locales avant de le partager.'),
        occurrences,
      })
    }
  }
  duplicates.sort((a, b) => b.occurrences.length - a.occurrences.length)
  return { duplicates, delegation }
}
