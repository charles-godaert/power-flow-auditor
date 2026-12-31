import { test, expect } from '@playwright/test'
import { zipSync, strToU8 } from 'fflate'
import { demoZip } from '../src/core/demo'

test('recherche globale, impact par colonne et accès au contrôle ou à l’étape', async ({ page }) => {
  await page.goto('/')
  await page.getByText('Essayer la démo').click()
  await page.locator('.scope.apps').click()
  await page.locator('.issue').filter({ hasText: 'APP-05' }).locator('summary').click()
  await page.getByRole('button', { name: 'Voir le contrôle' }).click()
  await expect(page.locator('.highlight')).toContainText('Button1')
  await page.locator('.scope.map').click()
  await expect(page.locator('.network')).toBeVisible()
  await page.getByLabel('Activer le thème sombre').click()
  await page.locator('.map-pickers select').first().selectOption('app-1/0')
  await page.getByRole('combobox', { name: 'Colonne', exact: true }).selectOption('Traitee')
  await expect(page.locator('.access-row')).toHaveCount(2)
  await page.locator('.access-row').filter({ hasText: 'Écriture' }).click()
  await expect(page.locator('.highlight')).toContainText('Button1')
  await expect(page.locator('.highlight')).toContainText('OnSelect')
  await page.keyboard.press('Control+k')
  const search = page.getByRole('combobox', { name: 'Rechercher dans la solution' })
  await expect(search).toBeFocused()
  await search.fill('lire les commandes')
  await search.press('Enter')
  await expect(page.locator('.highlight')).toContainText('Lire les commandes')
  await search.fill('reference client')
  await page
    .getByRole('option', { name: /Référence client/ })
    .first()
    .click()
  await expect(page.getByLabel('Rechercher une colonne')).toHaveValue('ppa_reference')
  await page.getByRole('button', { name: 'Impact de Référence client' }).click()
  await expect(page.getByRole('combobox', { name: 'Colonne', exact: true })).toHaveValue('ppa_reference')
})

test('comparaison locale réutilisable et carte sans débordement mobile', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 })
  await page.goto('/')
  await page.getByText('Essayer la démo').click()
  await page.getByRole('button', { name: 'Comparer' }).click()
  await page
    .getByLabel('Version précédente', { exact: true })
    .setInputFiles({ name: 'v1.zip', mimeType: 'application/zip', buffer: Buffer.from(demoZip(false)) })
  await expect(page.locator('.delta')).toHaveCount(4)
  await page.locator('.delta summary').first().click()
  await expect(page.locator('body').evaluate((e) => e.scrollWidth)).resolves.toBe(375)
  await page.getByText('Ouvrir dans le rapport').first().click()
  await expect(page.locator('.page-select')).toBeVisible()
  await page.getByRole('button', { name: 'Comparer' }).click()
  await expect(page.locator('.delta').first()).toBeVisible()
  await page.locator('.scope.map').click()
  await expect(page.locator('.network')).toBeVisible()
  await expect(page.locator('body').evaluate((e) => e.scrollWidth)).resolves.toBe(375)
  for (const width of [320, 375, 520, 768, 900, 1100]) {
    await page.setViewportSize({ width, height: 800 })
    expect(
      await page
        .locator('.scope')
        .evaluateAll((nodes) => nodes.every((e) => e.scrollWidth <= e.clientWidth)),
    ).toBe(true)
  }
})

test('les tables seules sont navigables et le ZIP partiel est signalé', async ({ page }) => {
  await page.goto('/')
  const archive = zipSync({
    'customizations.xml': strToU8(
      '<Entities><Entity><Name>Ventes</Name><attribute PhysicalName="ppa_numero"><Type>nvarchar</Type></attribute></Entity></Entities>',
    ),
    'CanvasApps/Abimee.msapp': strToU8('invalide'),
    'Notes.txt': strToU8('prive'),
  })
  await page
    .getByLabel('Fichier à auditer')
    .setInputFiles({ name: 'Ventes.zip', mimeType: 'application/zip', buffer: Buffer.from(archive) })
  await expect(page.locator('.source-detail')).toContainText('ppa_numero')
  await page.getByRole('button', { name: 'Exporter', exact: true }).click()
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: /Export LLM/ }).click()
  await pending
  await expect(page.locator('.export-toast')).toContainText(
    /Export partiel.*1 fichier TXT.*1 ZIP.*[0-9] o.*Abimee.msapp/,
  )
})
