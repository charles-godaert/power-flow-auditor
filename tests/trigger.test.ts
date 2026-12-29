import { strFromU8, strToU8, unzipSync } from 'fflate'
import { expect, it } from 'vitest'
import { compare, type Snapshot } from '../src/core/compare'
import { explore } from '../src/core/explore'
import { importSolution } from '../src/core/importer'
import { functionalGuide, insights } from '../src/core/insights'
import { recipe } from '../src/core/recipe'
import { documentationWord } from '../src/core/word'

function snapshot(interval?: number, periodic = false): Snapshot {
  const recurrence = interval === undefined ? undefined : { frequency: 'Minute', interval }
  const sharepoint = (operationId: string, table: string) => ({
    type: 'OpenApiConnection',
    inputs: {
      host: { apiId: 'shared_sharepointonline', operationId },
      parameters: { dataset: 'https://demo.invalid/sites/prive', table },
    },
  })
  const triggers = {
    Départ: periodic
      ? { type: 'Recurrence', recurrence }
      : { ...sharepoint('GetOnDeletedItems', 'Demandes'), recurrence },
  }
  const actions = { Nettoyer: sharepoint('DeleteItem', 'Archives') }
  const filename = 'Synchronisation.json'
  const revisions = {}
  const audit = importSolution(strToU8(JSON.stringify({ triggers, actions })), filename, revisions)
  return { filename, audit, revisions }
}

it('distingue la surveillance d’une suppression et la suppression effective dans les documents et la recette', async () => {
  const current = snapshot(5)
  const explorer = explore(current.audit)
  const info = insights(current, explorer)
  const guide = functionalGuide(current, explorer, info, [])
  expect(guide).toContain('surveille les événements de Demandes')
  expect(guide).toContain('supprime des éléments dans Archives')
  expect(guide).not.toContain('supprime des éléments dans Demandes')
  expect(guide).toContain('Vérification des événements à intervalles de 5 minutes')
  const { file } = await documentationWord({ snapshot: current, explorer, info, checked: [] })
  const body = strFromU8(unzipSync(new Uint8Array(await file.arrayBuffer()))['word/document.xml'])
  expect(body).toContain('Fréquence de vérification · 5 minutes')
  expect(body).toContain('Surveillance · Demandes')
  expect(body).toContain('Suppression · Archives')
  expect(guide + body).not.toMatch(/demo\.invalid|sites\/prive/)
  for (const plan of [recipe(current), recipe(current, compare(snapshot(10), current))]) {
    expect(plan).toContainEqual(
      expect.objectContaining({
        action: expect.stringContaining('fréquence de vérification (5 minutes)'),
        expected: expect.stringContaining('Sans événement'),
      }),
    )
  }
})

it('ne propose pas de vérifier une ancienne planification retirée de la version courante', () => {
  const current = snapshot()
  const cases = recipe(current, compare(snapshot(10, true), current))
  expect(cases[0].action).toContain('Déclencher le flux')
  expect(cases[0].action).not.toContain('planification')
})

it('conserve la planification pour une exécution périodique', () => {
  const current = snapshot(5, true)
  const explorer = explore(current.audit)
  expect(functionalGuide(current, explorer, insights(current, explorer), [])).toContain(
    'Exécution périodique avec un intervalle de 5 minutes',
  )
  expect(recipe(current, compare(snapshot(10, true), current))[0].expected).toContain(
    'L’intervalle prévu est de 5 minutes',
  )
})
