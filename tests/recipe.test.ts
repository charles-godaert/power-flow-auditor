import { strFromU8, strToU8, unzipSync } from 'fflate'
import { expect, it } from 'vitest'
import { compare, type Snapshot } from '../src/core/compare'
import { demoZip } from '../src/core/demo'
import { importSolution } from '../src/core/importer'
import { recipe, recipeMarkdown, type Results } from '../src/core/recipe'
import { recipeExcel } from '../src/core/recipeExcel'

function snapshot(bytes: Uint8Array, filename = 'démo.zip'): Snapshot {
  const revisions = {}
  return { filename, audit: importSolution(bytes, filename, revisions), revisions }
}
const current = snapshot(demoZip(true))
const previous = snapshot(demoZip(true, true))
const changes = compare(previous, current)

it('cible les changements fonctionnels de la démo et préserve le lien vers chaque propriété', () => {
  const cases = recipe(current, changes)
  expect(cases[0].priority).toBe('Haute')
  expect(cases.filter((c) => c.expected.includes('1 heure'))).toHaveLength(1)
  expect(cases.find((c) => c.location.includes('ListeDemandes'))).toMatchObject({
    expected: expect.stringMatching(/Traitee.*faux/),
    target: {
      scope: 'apps',
      location: { page: 'Accueil', control: 'ListeDemandes', property: 'Items' },
    },
  })
  expect(cases.some((c) => c.action.includes('Texte'))).toBe(true)
  expect(cases.some((c) => c.location.includes('Lire_les_commandes'))).toBe(true)
  expect(cases.some((c) => c.location.includes('Retour'))).toBe(false)
  expect(recipe(current, [])).toEqual([])
  expect(
    recipe(current, [
      { ...changes[0], details: [{ name: 'Origine', field: 'Origine', technical: true }] },
    ]),
  ).toEqual([])
})

it('propose une recette autonome et distingue les retraits des composants encore accessibles', () => {
  const full = recipe(current)
  expect(full.some((c) => c.location.includes('Retour'))).toBe(true)
  expect(full.some((c) => c.expected.includes('1 heure'))).toBe(true)
  expect(full.some((c) => c.component.includes('Appliquer les remises'))).toBe(true)
  const removed = recipe(current, [{ ...changes[0], status: 'Retrait', target: undefined }])
  expect(removed).toHaveLength(1)
  expect(removed[0].target).toBeUndefined()
  expect(removed[0].action).toContain('Confirmer le retrait')
  const added = recipe(current, [{ ...changes[0], status: 'Ajout' }])
  expect(added[0].target).toEqual(changes[0].target)
  expect(added[0].action).not.toContain('retrait')
})

it('traite les données comme du texte dans Excel et Markdown et ne reprend pas les littéraux ou expressions', async () => {
  const app = snapshot(
    strToU8('Screens:\n  Accueil:\n    Properties:\n      OnVisible: =Notify("TRES_PRIVE")'),
    'demo.pa.yaml',
  )
  const plan = recipe(app)
  const results: Results = { 0: { status: 'Échec', comment: '=1+1 <note> & contrôle | #1' } }
  const md = recipeMarkdown('V2', plan, results)
  expect(md).toContain('Échec')
  expect(md).toContain('&lt;note&gt;')
  const file = recipeExcel('V2', plan, results)
  const parts = unzipSync(new Uint8Array(await file.arrayBuffer()))
  const sheet = strFromU8(parts['xl/worksheets/sheet1.xml'])
  expect(sheet).toContain('=1+1 &lt;note&gt; &amp; contrôle')
  expect(sheet).toContain('t="inlineStr"')
  expect(sheet).toContain('Échec')
  expect(sheet).not.toContain('<f>')
  expect(sheet + md).not.toMatch(/TRES_PRIVE|Notify\(|<note>/)
})

it('couvre les différents effets du clic et situe la propriété de démarrage', () => {
  const plan = recipe(current)
  const button = plan.filter((c) => c.location.includes('Button1'))
  expect(button).toHaveLength(3)
  expect(button.map((c) => c.action).join(' ')).toMatch(/Enregistrer.*flux.*navigation/)
  expect(plan[0].target).toMatchObject({ scope: 'apps', location: { property: 'OnStart' } })
})
it('demande de tester le retrait de la relation, sans tenter de recréer le lien', () => {
  const plan = recipe(current, [
    {
      ...changes[0],
      kind: 'Données',
      status: 'Modification',
      details: [{ name: 'Client', field: 'Relation', before: 'clientid' }],
    },
  ])
  expect(plan[0].action).toContain('sans cette relation')
  expect(plan[0].expected).toContain('retirée')
})
