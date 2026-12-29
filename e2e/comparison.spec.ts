import { test, expect } from '@playwright/test'

test('les modifications de la solution restent lisibles indépendamment des constats', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByText('Essayer la démo').click()
  await page.getByRole('button', { name: 'Comparer' }).click()
  await page.getByRole('button', { name: 'Essayer avec une version d’exemple' }).click()
  const tabs = page.getByRole('group', { name: 'Contenu de la comparaison' })
  await expect(tabs.getByText(/Composants/)).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.delta')).toHaveCount(4)
  const app = page.locator('.delta').filter({ hasText: 'Suivi des demandes' })
  await app.locator('summary').click()
  await expect(app.locator('.before')).toHaveText('AvantDemandes')
  await expect(app.locator('.after')).toContainText('Filter(Demandes, Traitee = false)')
  const flow = page.locator('.delta').filter({ hasText: 'Synchroniser les commandes' })
  await flow.locator('summary').click()
  await expect(flow.locator('.diff-line').filter({ hasText: 'Intervalle' })).toContainText(
    'Avant4 heuresAprès1 heure',
  )
  await flow.getByText('Toutes_les_heures').click()
  await expect(page.locator('.inventory .highlight')).toContainText('Toutes les heures')
  await page.goBack()
  await expect(flow.locator('.diff-line').first()).toBeVisible()
  await page.locator('.category-counts').getByRole('button', { name: 'Données · 2' }).click()
  await expect(page.locator('.delta')).toHaveCount(2)
  await page.locator('.delta').filter({ hasText: 'Clients' }).locator('summary').click()
  await expect(page.locator('.diff-line .before')).toContainText('Nombre')
  await expect(page.locator('.diff-line .after')).toContainText('Texte')
  await page.setViewportSize({ width: 360, height: 720 })
  await page.getByLabel('Activer le thème sombre').click()
  await expect(page.locator('body').evaluate((e) => e.scrollWidth)).resolves.toBe(360)
  await tabs.getByText(/Constats/).click()
  await expect(page.locator('.compare-view')).toContainText('Constats disparus')
  await expect(page.locator('.delta')).toHaveCount(1)
})
