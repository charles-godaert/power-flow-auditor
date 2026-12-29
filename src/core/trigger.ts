import type { Step } from './model'
import type { FieldRevision } from './revisions'

// La récurrence d’un connecteur indique quand chercher un événement.
// Elle ne garantit pas que le flux s’exécute à cette fréquence.
export function triggerTiming(step: Step, fields?: FieldRevision[]) {
  if (!step.trigger) return
  const periodic = /^(Recurrence|SlidingWindow)$/i.test(step.type)
  if (!periodic && !fields?.some((f) => f.name.startsWith('Récurrence'))) return
  const value = fields?.find((f) => f.name === 'Récurrence · Intervalle')?.preview
  const interval =
    value && /^[1-9]\d* (seconde|minute|heure|jour|semaine|mois|an)s?$/.test(value) ? value : undefined
  return { periodic, interval }
}
