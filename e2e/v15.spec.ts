import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { unzipSync, strFromU8 } from 'fflate'

async function demo(page: Page) {
  await page.getByText('Essayer la démo').click()
  await expect(page.locator('.scope.overview')).toBeVisible()
}
const exporter = (page: Page) => page.getByRole('button', { name: 'Exporter', exact: true })
async function word(page: Page) {
  await exporter(page).click()
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: /Documentation Word/ }).click()
  const file = await pending
  expect(file.suggestedFilename()).toBe('Documentation-Commandes-clients.docx')
  return unzipSync(await readFile(await file.path()))
}
test('Word hors ligne avec schémas, signets, XML valide et état de déploiement', async ({
  page,
  context,
}) => {
  const external: string[] = []
  page.on('request', (req) => {
    const url = new URL(req.url())
    if (url.protocol.startsWith('http') && url.hostname !== 'localhost') external.push(url.origin)
  })
  await page.goto('/')
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller)
  await context.setOffline(true)
  await page.reload()
  await demo(page)
  await page.getByRole('button', { name: 'Mise en production' }).click()
  await page.locator('.vcheck input').first().check()
  const parts = await word(page)
  await expect(exporter(page)).toBeFocused()
  await expect(page.getByRole('status').filter({ hasText: 'Documentation Word prête' })).toBeVisible()
  const body = strFromU8(parts['word/document.xml'])
  expect(body).toContain('1 vérification sur 5')
  expect(body).not.toMatch(/CLE_FICTIVE|depot\.example|@body\(/i)
  const xml = Object.entries(parts)
    .filter(([name]) => !name.endsWith('.png'))
    .map(([name, data]) => [name, strFromU8(data)])
  const invalid = await page.evaluate(
    (files) =>
      files
        .filter(([, text]) =>
          new DOMParser().parseFromString(text, 'application/xml').querySelector('parsererror'),
        )
        .map(([name]) => name),
    xml,
  )
  expect(invalid).toEqual([])
  expect(Object.keys(parts).filter((k) => k.endsWith('.png'))).toHaveLength(5)
  for (let i = 1; i <= 5; i++) {
    expect(body).toContain('r:embed="image' + i + '"')
    expect(strFromU8(parts['word/_rels/document.xml.rels'])).toContain(
      'Target="media/schema' + i + '.png"',
    )
    const bytes = Buffer.from(parts['word/media/schema' + i + '.png'])
    expect(bytes.readUInt32BE(16)).toBe(1890)
    expect(bytes.readUInt32BE(20)).toBeGreaterThan(100)
  }
  expect(external).toEqual([])
})

test('pistes discrètes, filtres, raccourcis et retour sur mobile en thème sombre', async ({ page }) => {
  await page.goto('/')
  await demo(page)
  await page.getByLabel('Activer le thème sombre').click()
  await page.locator('.scope.flows').click()
  const tips = page.locator('.tips-toggle')
  await expect(tips).toHaveText(/1 piste d’optimisation/)
  await expect(tips).toHaveAttribute('aria-expanded', 'false')
  await page.getByLabel('Axe', { exact: true }).selectOption('security')
  await expect(tips).toHaveCount(0)
  await page.getByLabel('Axe', { exact: true }).selectOption('performance')
  await page.getByLabel('Gravité', { exact: true }).selectOption('warning')
  await expect(tips).toHaveCount(0)
  await page.getByLabel('Gravité', { exact: true }).selectOption('')
  await page.getByLabel('Rechercher un constat').fill('colonnes')
  await tips.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.flow-tips')).toContainText('Un seul champ')
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 750 })
    await exporter(page).click()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    expect(await page.locator('.menu').evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0)
    await page.keyboard.press('Escape')
    await expect(exporter(page)).toBeFocused()
  }
  await page.locator('.tip-actions button').first().click()
  await expect(page.locator('.inventory .highlight')).toContainText(/Retrouver.la.commande/i)
  await page.goBack()
  await expect(tips).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByLabel('Rechercher un constat')).toHaveValue('colonnes')
  await page.getByLabel('Rechercher un constat').fill('introuvable')
  await expect(tips).toHaveCount(0)
})

test('Word reste exploitable si le navigateur refuse le rendu des images', async ({ page }) => {
  await page.goto('/')
  await demo(page)
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.toBlob = () => {
      throw new Error('Dessin indisponible')
    }
  })
  const parts = await word(page)
  await expect(page.getByRole('alert')).toContainText('Schémas indisponibles')
  expect(Object.keys(parts).some((k) => k.endsWith('.png'))).toBe(false)
  const body = strFromU8(parts['word/document.xml'])
  expect(body).toContain('Confirmer_la_notification')
  expect(body).toContain('Schéma indisponible')
  expect(body).toContain('Suivi de la livraison')
})

test('les lectures lourdes forment une seule piste même avec des noms longs', async ({ page }) => {
  const actions: Record<string, object> = {}
  let last = ''
  for (let i = 1; i <= 6; i++) {
    const name = 'Lire_les_demandes_de_la_région_' + i + '_et_les_informations_de_contact'
    actions[name] = {
      type: 'OpenApiConnection',
      inputs: {
        host: { apiId: 'shared_sharepointonline', operationId: 'GetItems' },
        parameters: { table: 'Demandes' + i, $top: 1000 },
      },
      runAfter: last ? { [last]: ['Succeeded'] } : {},
    }
    last = name
  }
  await page.setViewportSize({ width: 320, height: 740 })
  await page.goto('/')
  await page.getByLabel('Fichier à auditer').setInputFiles({
    name: 'Lectures.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ triggers: { Début: { type: 'Request' } }, actions })),
  })
  await page.locator('.scope.flows').click()
  const tips = page.locator('.flow-tips')
  await tips.getByRole('button', { name: /1 piste/ }).click()
  await expect(tips).toContainText('Paralléliser')
  await expect(tips.locator('.tip-actions button[title]')).toHaveCount(4)
  const search = page.getByLabel('Rechercher un constat')
  await search.fill('région 6')
  await expect(tips.getByRole('button', { name: /région 6/ })).toBeVisible()
  await search.fill('branches parallèles')
  await tips.getByRole('button', { name: /Voir la suite/ }).click()
  await expect(tips.locator('.tip-actions button[title]')).toHaveCount(6)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await tips.getByRole('button', { name: /région 6/ }).click()
  await expect(page.locator('.inventory .highlight')).toContainText('région 6')
  await page.goBack()
  await expect(tips.locator('.tip-actions button[title]')).toHaveCount(6)
  await expect(search).toHaveValue('branches parallèles')
})

test('un échec du ZIP ne laisse pas une erreur après un export Word réussi', async ({ page }) => {
  await page.goto('/')
  await demo(page)
  await page.evaluate(() => {
    const WorkerClass = window.Worker
    window.Worker = class extends WorkerClass {
      constructor(url: URL | string, options?: WorkerOptions) {
        if (String(url).includes('llm.worker')) throw new Error('Indisponible')
        super(url, options)
      }
    }
  })
  await exporter(page).click()
  await page.getByRole('button', { name: 'Export LLM' }).click()
  await expect(page.locator('.export-status[role=alert]')).toBeVisible()
  await word(page)
  await expect(page.locator('.export-status[role=alert]')).toHaveCount(0)
  await expect(page.locator('.export-toast')).toContainText('Documentation Word prête')
})
