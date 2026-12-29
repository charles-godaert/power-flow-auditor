import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { unzipSync, strFromU8 } from 'fflate'
async function demo(page: Page) {
  await page.goto('/')
  await page.getByText('Essayer la démo').click()
  await expect(page.locator('.scope.overview')).toHaveAttribute('aria-pressed', 'true')
}
async function download(page: Page, name: string) {
  const event = page.waitForEvent('download')
  await page.getByRole('button', { name, exact: true }).click()
  return readFile(await (await event).path())
}
test('synthèse, Power Fx, navigation et fiche de production', async ({ page }) => {
  await demo(page)
  await expect(page.locator('.vstats')).toContainText('SharePoint')
  await page.getByRole('button', { name: 'Power Fx', exact: true }).click()
  const query = page.getByLabel('Rechercher dans Power Fx')
  await query.fill('ClearCollect')
  await page.locator('.fx-row').first().click()
  await expect(page.locator('.highlight')).toContainText('OnStart')
  await page.goBack()
  await expect(query).toHaveValue('ClearCollect')
  await query.fill('Traitee')
  await expect(page.locator('.fx-row').first()).toBeVisible()
  await page.getByRole('button', { name: /À vérifier/ }).click()
  await expect(page.locator('.overview-panel')).toContainText('Valeurs en dur')
  await page.getByRole('button', { name: 'Mise en production' }).click()
  await page.locator('.vcheck input').first().check()
  await page.locator('.scope.data').click()
  await page.locator('.scope.overview').click()
  await expect(page.locator('.vcheck input').first()).toBeChecked()
  const md = (await download(page, 'Documentation fonctionnelle')).toString()
  expect(md).toContain('[x] Confirmer')
  expect(md).toContain('Suivi des demandes')
  expect(md).toContain('Flux · Synchroniser')
  expect(md).toContain('SharePoint')
})
test('graphe, zoom, filtrage, impact et retour', async ({ page }) => {
  await demo(page)
  await page.locator('.scope.map').click()
  await page.getByText('Vue graphique', { exact: true }).click()
  await page.getByLabel('Zoomer', { exact: true }).click()
  await expect(page.locator('.graph-tools')).toContainText('115 %')
  await page.getByLabel('Ajuster la carte').click()
  await page.getByLabel('Type sur la carte').selectOption('Données')
  await page.getByLabel('Rechercher sur la carte').fill('demandes')
  await page.locator('.graph-card[data-match=true]').click()
  await expect(page.locator('.focal')).toContainText('Demandes')
  await page.goBack()
  await expect(page.getByLabel('Rechercher sur la carte')).toHaveValue('demandes')
})
test('ZIP à la carte, une seule source fictive, aucun autre contenu', async ({ page }) => {
  await demo(page)
  await page.getByRole('button', { name: 'Exporter', exact: true }).click()
  await page.getByText('Choisir les composants du ZIP').click()
  await page.getByText('Tout décocher', { exact: true }).click()
  await expect(page.getByText('Télécharger le ZIP')).toBeDisabled()
  await page.getByLabel('Workflows/Remises.json').check()
  const file = unzipSync(await download(page, 'Télécharger le ZIP'))
  expect(Object.keys(file)).toEqual(['flux.txt'])
  const text = strFromU8(file['flux.txt'])
  expect(text).toContain('Workflows/Remises.json')
  expect(text).not.toMatch(/Synchroniser.json|Expedition.json|APP-0/)
})
test('comparaison filtrée, exports complets et conservation des résultats sur erreur', async ({
  page,
}) => {
  await demo(page)
  await page.getByText('Comparer', { exact: true }).click()
  await page.getByText('Essayer avec une version d’exemple').click()
  await page.getByText('Tout déplier').click()
  await expect(page.locator('.delta[open]')).toHaveCount(4)
  await page.getByText('Tout replier').click()
  await expect(page.locator('.delta[open]')).toHaveCount(0)
  await page.getByLabel('Rechercher dans les différences').fill('intervalle')
  await expect(page.locator('.delta')).toHaveCount(1)
  await page
    .getByLabel('Version précédente', { exact: true })
    .setInputFiles({ name: 'invalide.zip', mimeType: 'application/zip', buffer: Buffer.from('abc') })
  await expect(page.locator('.compare-view [role=alert]')).toBeVisible()
  await expect(page.locator('.delta')).toHaveCount(1)
  const diff = JSON.parse((await download(page, 'JSON')).toString())
  expect(diff.changes).toHaveLength(4)
  const md = (await download(page, 'Markdown')).toString()
  expect(md).toContain('4 heures → 1 heure')
  expect(md).toContain('Clients')
})
test('nouvel audit, retour navigateur et recherche de source sans sélection fantôme', async ({
  page,
}) => {
  await demo(page)
  for (const name of ['flows', 'map', 'data']) await page.locator('.scope.' + name).click()
  await page.getByText('Nouvel audit').click()
  await page.getByText('Essayer la démo').click()
  await expect(page.locator('.scope.overview')).toBeVisible()
  await page.goBack()
  await page.locator('.scope.flows').click()
  await page.goBack()
  await expect(page.locator('.scope.overview')).toHaveAttribute('aria-pressed', 'true')
  await page.locator('.scope.data').click()
  const q = page.getByLabel('Rechercher une source')
  await q.fill('Clients')
  await expect(page.locator('.data-title')).toContainText('Clients')
  await q.fill('Zzzzz')
  await expect(page.locator('.source-detail')).toHaveCount(0)
})
test('un fichier JSON étranger ne peut pas être téléchargé comme un flux', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Fichier à auditer').setInputFiles({
    name: 'autre.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"name":"exemple"}'),
  })
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Export LLM' })).toHaveCount(0)
})
test('les nouvelles vues tiennent sur mobile et tablette en thème sombre', async ({ page }) => {
  await demo(page)
  await page.getByLabel('Activer le thème sombre').click()
  const check = async () => {
    for (const width of [320, 375, 520, 768, 960, 1160]) {
      await page.setViewportSize({ width, height: 720 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    }
  }
  await check()
  for (const name of [/Power Fx/, /À vérifier/, /Mise en production/]) {
    await page.locator('.overview-tabs').getByRole('button', { name }).click()
    await check()
  }
  await page.locator('.scope.map').click()
  await page.getByText('Vue graphique', { exact: true }).click()
  await check()
  await page.getByText('Comparer', { exact: true }).click()
  await page.getByText('Essayer avec une version d’exemple').click()
  await page.getByText('Tout déplier').click()
  await check()
})
