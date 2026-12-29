import { test, expect, type Page } from '@playwright/test'
import { strToU8, unzipSync, zipSync } from 'fflate'
import { demoZip, demoApp } from '../src/core/demo'

async function demo(page: Page) {
  await page.goto('/')
  await page.getByText('Essayer la démo').click()
  await expect(page.locator('.scope.overview')).toBeVisible()
}

test('retour au clavier sur un constat de la suite et dans l’inventaire déplié', async ({ page }) => {
  await demo(page)
  const list = page.locator('.vblock').first()
  await list.getByRole('button', { name: /Afficher la suite/ }).click()
  const item = list.locator('.vitem').nth(7)
  await item.focus()
  await item.press('Enter')
  await expect(page.locator('.overview-panel')).toHaveCount(0)
  await page.goBack()
  await expect(item).toBeFocused()
  const all = page.locator('.overview-panel details')
  await all.locator('summary').click()
  const first = all.locator('.vitem').first()
  await first.press('Enter')
  await expect(page.locator('.overview-panel')).toHaveCount(0)
  await page.goBack()
  await expect(first).toBeVisible()
  await expect(first).toBeFocused()
})

test('la documentation et les boutons restent dans la page à chaque changement de largeur', async ({
  page,
}) => {
  await demo(page)
  await page.locator('.scope.apps').click()
  await page.getByRole('button', { name: 'Écrans et contrôles' }).click()
  await expect(page.locator('.canvas img')).toBeVisible()
  for (const width of [941, 861, 859, 375, 320, 1131]) {
    await page.setViewportSize({ width, height: 815 })
    await expect
      .poll(() =>
        page
          .locator('.scope-nav, .doc-grid, .canvas, .bar')
          .evaluateAll((nodes) =>
            nodes.filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.className),
          ),
      )
      .toEqual([])
  }
})

test('raccourcis Power Fx limités à l’application sélectionnée, retour et vue globale', async ({
  page,
}) => {
  const files = unzipSync(demoZip(true))
  const other = unzipSync(demoApp())
  other['Properties.json'] = strToU8(JSON.stringify({ Name: 'Autre application' }))
  files['CanvasApps/Autre.msapp'] = zipSync(other)
  await page.goto('/')
  await page.getByLabel('Fichier à auditer').setInputFiles({
    name: 'deux.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(zipSync(files)),
  })
  await page.getByRole('button', { name: 'Power Fx', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Formules répétées · 2' })).toBeVisible()
  const app = page.getByLabel('Filtrer par application')
  await app.selectOption({ label: 'Autre application' })
  await expect(page.getByRole('button', { name: 'Délégation · 1' })).toBeVisible()
  await page.getByRole('button', { name: 'Formules répétées · 1' }).click()
  await expect(page.locator('.reuse-group')).toHaveCount(1)
  await expect(page.locator('.reuse-group')).toContainText('Autre application')
  await page.locator('.reuse-group .vitem').first().click()
  await expect(page.locator('.highlight')).toBeVisible()
  await page.goBack()
  await page.getByRole('button', { name: 'Voir toute la solution' }).click()
  await expect(page.locator('.reuse-group')).toHaveCount(2)
  await page.goBack()
  await expect(app.locator('option:checked')).toHaveText('Autre application')
})

function flow(actions: object) {
  return {
    name: 'Lectures.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ triggers: { Entrée: { type: 'Request' } }, actions })),
  }
}
function read(table: string) {
  return {
    type: 'OpenApiConnection',
    inputs: {
      host: { apiId: 'shared_sharepointonline', operationId: 'GetItems' },
      parameters: { table },
    },
  }
}

test('la recherche exacte reste accessible au-delà des soixante premiers résultats et la carte conserve la liste', async ({
  page,
}) => {
  const actions = Object.fromEntries(
    Array.from({ length: 64 }, (_, i) => ['Montant' + i, read('Table' + i)]),
  )
  await page.goto('/')
  await page
    .getByLabel('Fichier à auditer')
    .setInputFiles(flow({ ...actions, Montant: { type: 'Compose', inputs: 42 } }))
  const search = page.getByLabel('Rechercher dans la solution')
  await search.fill('montant')
  await expect(page.locator('#hit-0 strong')).toHaveText('Montant')
  await search.press('Enter')
  await expect(page.locator('.inventory .highlight')).toContainText('Montant')
  await page.locator('.scope.map').click()
  await page
    .locator('.map-view select')
    .first()
    .selectOption(
      await page.locator('.map-view optgroup[label="Flux"] option').first().getAttribute('value'),
    )
  const neighbors = page.locator('.neighbors .link')
  await neighbors.click()
  await page.locator('.impact .link').last().click()
  const step = page.locator('.access-row').nth(32)
  await step.press('Enter')
  await expect(page.locator('.inventory .highlight')).toBeVisible()
  await page.goBack()
  await expect(neighbors).toHaveAttribute('aria-expanded', 'true')
  await expect(step).toBeFocused()
})

test('la comparaison filtre chaque constat et ouvre la bonne étape du rapport', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Fichier à auditer').setInputFiles(
    flow({
      Lire: read('Demandes'),
      Autre: { type: 'Http', inputs: { method: 'GET', uri: 'http://demo.invalid/' } },
    }),
  )
  await page.getByText('Comparer', { exact: true }).click()
  await page
    .getByLabel('Version précédente', { exact: true })
    .setInputFiles(flow({ Ancienne: read('Archives') }))
  await page
    .locator('.diff-tabs')
    .getByRole('button', { name: /Constats/ })
    .click()
  await page.locator('.delta summary').first().click()
  const paragraphs = page.locator('.delta p')
  await expect(paragraphs.nth(2)).toBeVisible()
  const filter = page.getByLabel('Rechercher dans les différences')
  await filter.fill('Ancienne')
  await expect(paragraphs.first()).toContainText('Disparu')
  await expect(page.locator('.delta .field-jump')).toHaveCount(0)
  await filter.fill('PER-03')
  await expect(paragraphs).toHaveCount(2)
  await expect(
    page.locator('.compare-view [role=status]').filter({ hasText: 'Nouveaux constats' }),
  ).toContainText('Nouveaux constats · 1 · Constats disparus · 1')
  const target = page.getByRole('button', { name: /Voir dans le rapport · PER-03 · .*Lire/ })
  await target.press('Enter')
  await expect(page.locator('.inventory .highlight')).toContainText('Lire')
  await page.goBack()
  await expect(filter).toHaveValue('PER-03')
  await expect(target).toBeFocused()
})
