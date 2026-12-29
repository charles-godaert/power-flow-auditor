import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { strFromU8, unzipSync } from 'fflate'
import { demoZip } from '../src/core/demo'

async function demo(page: Page) {
  await page.goto('/')
  await page.getByText('Essayer la démo').click()
  await expect(page.locator('.scope.overview')).toBeVisible()
}
async function download(page: Page, name: string) {
  const started = page.waitForEvent('download')
  await page.getByRole('button', { name, exact: true }).click()
  const file = await started
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) }
}
async function mobile(page: Page) {
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 760 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  }
}

test('la revue explique la délégation et ouvre chacune des formules répétées', async ({ page }) => {
  await demo(page)
  await page.getByRole('button', { name: 'Power Fx', exact: true }).click()
  await page.getByRole('button', { name: /Délégation/ }).click()
  await expect(page.locator('.review-body')).toContainText('ClearCollect')
  await page.locator('.review-body .vitem').click()
  await expect(page.locator('.highlight')).toContainText('OnStart')
  await page.goBack()
  await page.getByRole('button', { name: /Formules répétées/ }).click()
  await expect(page.locator('.reuse-group')).toContainText('App.Formulas')
  await expect(page.locator('.reuse-group .vitem')).toHaveCount(2)
  await mobile(page)
  await page.locator('.reuse-group .vitem').last().click()
  await expect(page.locator('.highlight')).toContainText('Retour')
  await expect(page.locator('.highlight')).toContainText('Fill')
  await page.goBack()
  await expect(page.locator('.reuse-group')).toBeVisible()
})

test('une étape absente est localisée dans le flux qui la référence', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Fichier à auditer').setInputFiles({
    name: 'demo.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        triggers: { Entrée: { type: 'Request' } },
        actions: { Calcul: { type: 'Compose', inputs: "@outputs('Lecture')" } },
      }),
    ),
  })
  await page.locator('.scope.overview').click()
  await page.getByRole('button', { name: /À vérifier/ }).click()
  await page.getByRole('button', { name: /Étape introuvable · Lecture/ }).click()
  await expect(page.locator('.inventory .highlight')).toContainText('Calcul')
})

test('recette de la solution et des changements, sauvegarde manuelle et progression indépendante', async ({
  page,
}) => {
  await demo(page)
  await page.getByRole('button', { name: 'Mise en production' }).click()
  await page.getByRole('button', { name: /Ouvrir le cahier/ }).click()
  const first = page.getByLabel('Statut du scénario 1', { exact: true })
  await page
    .locator('.recipe-case')
    .first()
    .getByRole('button', { name: /OnStart/ })
    .click()
  await expect(page.locator('.highlight')).toContainText('OnStart')
  await page.goBack()
  await first.selectOption('Réussi')
  await page.locator('.scope.flows').click()
  await page.locator('.scope.overview').click()
  await expect(first).toHaveValue('Réussi')
  await page.getByText('Comparer', { exact: true }).click()
  await page.getByText('Essayer avec une version d’exemple').click()
  const tab = page.getByRole('button', { name: 'Cahier de recette', exact: true })
  await tab.click()
  await expect(first).toHaveValue('À tester')
  await page.getByLabel('Activer le thème sombre').click()
  await mobile(page)
  const search = page.getByLabel('Rechercher un scénario')
  await search.fill('listedemandes')
  const item = page.locator('.recipe-case')
  await expect(item).toHaveCount(1)
  await expect(item).toContainText('vaut faux')
  await item.locator('summary').click()
  await item.locator('textarea').fill('Brouillon')
  await item.locator('textarea').clear()
  await expect(item.locator('textarea')).toBeVisible()
  await expect(item.locator('textarea')).toBeFocused()
  await item.locator('textarea').fill('Revoir le filtre')
  await item.locator('select').selectOption('Bloqué')
  await item.getByRole('button', { name: /ListeDemandes/ }).click()
  await expect(page.locator('.highlight')).toContainText('Items')
  await page.goBack()
  await expect(item.locator('textarea')).toHaveValue('Revoir le filtre')
  await page.getByLabel('Filtrer par statut').selectOption('Bloqué')
  const markdown = (await download(page, 'Exporter la recette en Markdown')).bytes.toString()
  expect(markdown).toContain('Bloqué')
  expect(markdown).toContain('Revoir le filtre')
  expect(markdown).toContain('1 heure')
  const xlsx = await download(page, 'Exporter la recette en Excel')
  expect(xlsx.name).toMatch(/\.xlsx$/)
  const sheet = strFromU8(unzipSync(xlsx.bytes)['xl/worksheets/sheet1.xml'])
  expect(sheet).toContain('Revoir le filtre')
  expect(sheet).toContain('1 heure')
  expect(
    await page.evaluate(
      (xml) => !new DOMParser().parseFromString(xml, 'application/xml').querySelector('parsererror'),
      sheet,
    ),
  ).toBe(true)
  const input = page.getByLabel('Version précédente', { exact: true })
  await input.setInputFiles({
    name: 'vide.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from('abc'),
  })
  await expect(page.locator('.compare-view [role=alert]')).toBeVisible()
  await expect(item.locator('select')).toHaveValue('Bloqué')
  await input.setInputFiles({
    name: 'autre.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(demoZip(true, true)),
  })
  await expect(page.locator('.versions')).toContainText('autre.zip')
  await tab.click()
  await expect(search).toHaveValue('')
  await expect(page.getByLabel('Filtrer par statut')).toHaveValue('')
  await expect(page.locator('.recipe-progress')).toContainText('0 /')
})

test('masquage du ZIP et du schéma, fichiers cachés par la recherche signalés', async ({ page }) => {
  await demo(page)
  await page.getByRole('button', { name: 'Exporter', exact: true }).click()
  await page.getByText('Choisir les composants du ZIP').click()
  await page.getByLabel('Masquer les valeurs sensibles').check()
  await page.getByLabel('Masquer aussi les noms métier').check()
  await page.setViewportSize({ width: 320, height: 640 })
  await expect(page.getByRole('button', { name: 'Télécharger le ZIP' })).toBeInViewport({ ratio: 1 })
  await expect(
    page.getByRole('dialog').evaluate((el) => el.scrollWidth - el.clientWidth),
  ).resolves.toEqual(0)
  await mobile(page)
  await page.getByLabel('Filtrer les fichiers').fill('MSAPP')
  await expect(page.locator('.zip-footer')).toContainText('4 hors filtre')
  const zip = await download(page, 'Télécharger le ZIP')
  expect(zip.name).toMatch(/^solution-LLM-masque-/)
  const text = Object.values(unzipSync(zip.bytes))
    .map((bytes) => strFromU8(bytes))
    .join('')
  expect(text).toContain('Ref_')
  expect(text).not.toMatch(/Demandes|Clients|Synchroniser|CLE_FICTIVE|example\.invalid/)
  await page.locator('.scope.data').click()
  await page.getByLabel('Masquer les noms dans le TXT').check()
  await page.getByLabel('Afficher les colonnes préconfigurées').check()
  const schema = await download(page, 'Exporter le schéma LLM')
  expect(schema.name).toBe('schema-llm-masque.txt')
  expect(schema.bytes.toString()).not.toMatch(/Demandes|Clients|contactid/)
})

test('les exports de recette et le masquage fonctionnent hors ligne après rechargement', async ({
  page,
  context,
}) => {
  await page.goto('/')
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller)
  await context.setOffline(true)
  await page.reload()
  await page.getByText('Essayer la démo').click()
  await page.getByRole('button', { name: 'Mise en production' }).click()
  await page.getByRole('button', { name: /Ouvrir le cahier/ }).click()
  const file = await download(page, 'Exporter la recette en Excel')
  expect(strFromU8(unzipSync(file.bytes)['xl/worksheets/sheet1.xml'])).toContain('OnStart')
  await page.getByRole('button', { name: 'Exporter', exact: true }).click()
  await page.getByText('Choisir les composants du ZIP').click()
  await page.getByLabel('Masquer les valeurs sensibles').check()
  const zip = await download(page, 'Télécharger le ZIP')
  const flux = strFromU8(unzipSync(zip.bytes)['flux.txt'])
  expect(flux).toContain('[masqué]')
  expect(flux).not.toContain('CLE_FICTIVE')
})
