import { readFile } from 'node:fs/promises'
import { zipSync, strToU8 } from 'fflate'
import { expect, test, type BrowserContext, type Page } from '@playwright/test'

const marker = 'VALEUR_FICTIVE_HORS_RAPPORT'

// Observer aussi les requêtes des workers, sans modifier le comportement du cache.
function monitorRequests(context: BrowserContext, baseURL: string) {
  const unexpected: string[] = []
  context.on('request', (request) => {
    const url = new URL(request.url())
    if (url.protocol === 'blob:' || url.protocol === 'data:') return
    // Edge opens its own local downloads panel after an export.
    if (url.protocol === 'edge:' && ['downloads-hub', 'resources', 'fileicon'].includes(url.hostname))
      return
    if (
      url.origin !== new URL(baseURL).origin ||
      request.method() !== 'GET' ||
      url.search ||
      url.href.includes(marker) ||
      Object.values(request.headers()).some((value) => value.includes(marker))
    ) {
      unexpected.push(request.method() + ' ' + request.resourceType())
    }
  })
  return unexpected
}

async function openDemo(page: Page) {
  await page.getByRole('button', { name: 'Essayer la démo' }).click()
  await expect(page.locator('h1')).toContainText('Commandes clients')
}

test('dépôt de ZIP, score, filtres, priorité et thème sombre', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Activer le thème sombre').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  const zip = zipSync({
    'Workflows/Relances.json': strToU8(
      JSON.stringify({
        properties: {
          definition: {
            triggers: { Matin: { type: 'Recurrence' } },
            actions: {
              Lire: { type: 'OpenApiConnection', inputs: { host: { operationId: 'GetItems' } } },
            },
          },
        },
      }),
    ),
  })
  const dataTransfer = await page.evaluateHandle((bytes) => {
    const data = new DataTransfer()
    data.items.add(new File([Uint8Array.from(bytes)], 'Relances.zip', { type: 'application/zip' }))
    return data
  }, Array.from(zip))
  await page.locator('.drop-zone').dispatchEvent('drop', { dataTransfer })
  await expect(page.locator('.dial')).toContainText('92')
  await expect(page.locator('.issue')).toHaveCount(2)
  await page.getByLabel('Axe', { exact: true }).selectOption('performance')
  await expect(page.locator('.issue')).toHaveCount(1)
  await page.locator('.issue summary').click()
  await expect(page.locator('.solution')).toContainText('filtre')
  await page.getByText('Voir le diagramme du flux').click()
  await expect(page.locator('.canvas img')).toBeVisible()
})

async function openDocumentation(page: Page) {
  await page.locator('.scope.flows').click()
  await page.getByRole('button', { name: 'Documentation' }).click()
  const diagram = page.getByAltText(/^Diagramme/).first()
  await expect(diagram).toBeVisible()
  await expect
    .poll(() => diagram.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0)
  // An SVG may load successfully but lose Mermaid's palette during serialization.
  const colors = await diagram.evaluate((image: HTMLImageElement) => {
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    let light = 0,
      dark = 0
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3] < 200) continue
      if (pixels[i] > 200 && pixels[i + 2] > 230) light++
      if (pixels[i] < 80 && pixels[i + 2] < 150) dark++
    }
    return { light, dark }
  })
  expect(colors.light).toBeGreaterThan(1000)
  expect(colors.dark).toBeGreaterThan(50)
}

test('la démo ZIP produit le rapport et le diagramme sans requête distante', async ({
  page,
  context,
  baseURL,
}) => {
  const unexpected = monitorRequests(context, baseURL!)
  await page.goto('/')
  await openDemo(page)
  await openDocumentation(page)
  await page.getByRole('button', { name: 'Nouvel audit' }).click()
  await expect(page.getByRole('button', { name: 'Parcourir les fichiers' })).toBeVisible()
  expect(unexpected).toEqual([])
})

test('le JSON est analysé localement et les valeurs brutes sont absentes du rapport exporté', async ({
  page,
  context,
  baseURL,
}) => {
  const unexpected = monitorRequests(context, baseURL!)
  await page.goto('/')
  const flow = {
    triggers: { Démarrer: { type: 'Request' } },
    actions: {
      Transmettre: {
        type: 'Http',
        inputs: {
          method: 'GET',
          uri: 'https://exemple.invalid/factures',
          headers: { 'X-API-Key': marker },
        },
      },
    },
  }
  await page.getByLabel('Fichier à auditer').setInputFiles({
    name: 'Facturation.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(flow)),
  })
  await expect(page.locator('h1')).toContainText('Facturation')
  await expect(page.locator('body')).not.toContainText(marker)
  await page.getByRole('button', { name: 'Exporter' }).click()
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: /Rapport Markdown/ }).click()
  const download = await pending
  expect(download.suggestedFilename()).toMatch(/\.md$/)
  const markdown = await readFile(await download.path(), 'utf8')
  expect(markdown).toContain('Facturation')
  expect(markdown).toContain('SEC-01')
  expect(markdown).toContain('flowchart TD')
  expect(markdown).not.toContain(marker)
  expect(markdown).not.toContain('exemple.invalid')
  expect(unexpected).toEqual([])
})

test('un fichier endommagé donne une erreur sans bloquer la prochaine analyse', async ({ page }) => {
  await page.goto('/')
  const input = page.getByLabel('Fichier à auditer')
  await input.setInputFiles({
    name: 'Export.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(marker),
  })
  await expect(page.getByRole('alert')).toContainText('ZIP illisible')
  await input.setInputFiles({
    name: 'Flux.json',
    mimeType: 'application/json',
    buffer: Buffer.from(marker),
  })
  await expect(page.getByRole('alert')).toContainText('JSON illisible')
  await expect(page.getByRole('alert')).not.toContainText(marker)
  await openDemo(page)
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('les règles sont filtrables par axe et la fenêtre se ferme au clavier', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /Voir les \d+ règles/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Règles d’audit' })
  await expect(dialog.getByText('QUA-01')).toBeVisible()
  await dialog.getByRole('button', { name: 'Sécurité' }).click()
  await expect(dialog.getByText('QUA-01')).toHaveCount(0)
  await dialog.getByText('SEC-01').click()
  await expect(dialog.getByText(/coffre de secrets/)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
})

test('une fois installée, l’application redémarre et génère le diagramme hors ligne', async ({
  page,
  context,
}) => {
  await page.goto('/')
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller)
  await context.setOffline(true)
  const navigation = await page.reload()
  expect(navigation?.fromServiceWorker()).toBe(true)
  await openDemo(page)
  await openDocumentation(page)
})

test.describe('Affichage mobile', () => {
  test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true })

  test('accueil, rapport et diagramme sans défilement horizontal de la page', async ({ page }) => {
    async function checkWidth() {
      const overflow = await page.evaluate(async () => {
        await document.fonts.ready
        return document.documentElement.scrollWidth - document.documentElement.clientWidth
      })
      expect(overflow).toBeLessThanOrEqual(0)
    }
    await page.goto('/')
    await expect(page.getByRole('button', { name: 'Essayer la démo' })).toBeVisible()
    await checkWidth()
    await openDemo(page)
    await checkWidth()
    await openDocumentation(page)
    await checkWidth()
  })
})

test('Power Apps hors ligne, relations Dataverse et extrait SharePoint privé', async ({
  page,
  context,
  baseURL,
}) => {
  const unexpected = monitorRequests(context, baseURL!)
  await page.goto('/')
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller)
  await context.setOffline(true)
  await page.reload()
  await openDemo(page)
  await expect(page.locator('.dial')).toContainText('91')
  await page.getByRole('button', { name: 'Écrans et contrôles' }).click()
  await expect(page.getByAltText('Diagramme de Suivi des demandes')).toBeVisible()
  await page.getByRole('button', { name: 'Demandes', exact: true }).click()
  await expect(page.getByText('Liste SharePoint')).toBeVisible()
  await expect(page.getByText('Exemples fictifs')).toBeVisible()
  await page.getByLabel('Ouvrir un extrait CSV ou JSON').setInputFiles({
    name: 'demandes.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('ID;Title;Service;Secret\n42;masque;' + marker + ';non_affiche'),
  })
  await expect(page.getByRole('cell', { name: marker })).toBeVisible()
  await expect(page.locator('body')).not.toContainText('non_affiche')
  await expect(page.getByRole('cell', { name: 'masque' })).toHaveCount(0)
  const standard = page.getByLabel('Afficher les colonnes préconfigurées')
  await standard.check()
  await expect(page.getByRole('cell', { name: 'masque' })).toBeVisible()
  await standard.uncheck()
  await expect(page.getByRole('cell', { name: 'masque' })).toHaveCount(0)
  await expect(page.getByRole('cell', { name: marker })).toBeVisible()
  await page.getByRole('button', { name: 'Exporter' }).click()
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Résultats JSON' }).click()
  const json = await readFile(await (await pending).path(), 'utf8')
  expect(json).not.toContain(marker)
  expect(json).not.toContain('Patch(')
  expect(json).toContain('SharePoint')
  await page.getByRole('button', { name: /^Clients Dataverse/ }).click()
  await page.getByRole('button', { name: 'Colonnes et relations' }).click()
  await expect(page.getByText('ID client', { exact: true })).toHaveCount(0)
  await standard.check()
  await expect(page.getByText('ID client', { exact: true })).toBeVisible()
  await standard.uncheck()
  await page.getByRole('button', { name: 'Contacts', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Contacts' })).toBeVisible()
  await page.getByRole('button', { name: /^Demandes SharePoint/ }).click()
  await expect(page.locator('body')).not.toContainText(marker)
  expect(unexpected).toEqual([])
})

test('solution mixte sur mobile, navigation entre application, données et flux', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto('/')
  const { demoApp, demoZip } = await import('../src/core/demo')
  const { unzipSync } = await import('fflate')
  const archive = zipSync({ ...unzipSync(demoZip()), 'CanvasApps/demo.msapp': demoApp() })
  await page
    .getByLabel('Fichier à auditer')
    .setInputFiles({ name: 'Mixte.zip', mimeType: 'application/zip', buffer: Buffer.from(archive) })
  await expect(page.locator('h1')).toHaveText('Commandes clients')
  for (const name of ['Applications', 'Données', 'Flux']) {
    await page
      .locator('.scope-nav')
      .getByRole('button', { name: new RegExp(name) })
      .click()
    if (name === 'Données') {
      await expect(page.locator('.dial')).toHaveCount(0)
      await expect(page.getByText('Exemples fictifs')).toBeVisible()
      await expect(page.getByRole('columnheader')).toHaveCount(3)
      await page.getByLabel('Afficher les colonnes préconfigurées').check()
      await expect(page.getByRole('columnheader')).toHaveCount(5)
    } else {
      const isApp = name === 'Applications'
      const issues = await page.locator('.issue b').allTextContents()
      expect(issues.length).toBeGreaterThan(0)
      expect(issues.every((id) => id.startsWith('APP-') === isApp)).toBe(true)
      await page.getByRole('button', { name: isApp ? 'Écrans et contrôles' : 'Documentation' }).click()
      await expect(page.locator('.canvas img')).toBeVisible()
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0)
  }
})

test('les trois rubriques isolent leurs scores, constats et filtres', async ({ page }) => {
  await page.goto('/')
  await openDemo(page)
  await expect(page).toHaveTitle(/Power Platform Auditor/)
  await expect(page.locator('.dial')).toContainText('91')
  await page.getByLabel('Axe', { exact: true }).selectOption('performance')
  await expect(page.locator('.issue')).toHaveCount(1)
  await page.locator('.scope.flows').click()
  await expect(page.getByLabel('Axe', { exact: true })).toHaveValue('')
  await expect(page.locator('.dial')).not.toContainText('91')
  await page.locator('.score-help').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('APP-01')).toHaveCount(0)
  await expect(dialog.getByText('QUA-01')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.locator('.scope.data').click()
  await expect(page.locator('.score-help')).toHaveCount(0)
  await page.getByRole('button', { name: /Constats sur les données/ }).click()
  await expect(page.locator('.data-checks')).toBeVisible()
  await expect(page.locator('.issue')).toHaveCount(0)
})

test('une table entièrement standard reste consultable et ses constats restent hors du score', async ({
  page,
}) => {
  await page.goto('/')
  const archive = zipSync({
    'Src/Page.pa.yaml': strToU8('Screens:\n  Accueil:\n    Properties:\n      Fill: =Color.White'),
    'References/DataSources.json': strToU8(
      JSON.stringify({
        DataSources: [
          {
            Name: 'Contacts',
            Type: 'NativeCDSDataSourceInfo',
            Columns: [{ Name: 'fullname', DisplayName: 'Nom complet', IsCustomAttribute: false }],
          },
          { Name: 'Autre', Columns: [{ Name: 'Champ inconnu' }] },
        ],
      }),
    ),
  })
  await page.getByLabel('Fichier à auditer').setInputFiles({
    name: 'Exemple.msapp',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(archive),
  })
  await expect(page.locator('.scope.flows')).toHaveCount(0)
  await expect(page.locator('.dial')).toContainText('100')
  await page.locator('.scope.data').click()
  await expect(page.getByRole('status')).toContainText('Aucune colonne personnalisée')
  await expect(page.getByRole('columnheader')).toHaveCount(0)
  await page.getByLabel('Afficher les colonnes préconfigurées').check()
  await expect(page.getByRole('columnheader')).toContainText('Nom complet')
  await page.getByRole('button', { name: /^Autre/ }).click()
  await expect(page.getByRole('columnheader')).toHaveCount(0)
  await page.getByLabel('Origine indéterminée').check()
  await expect(page.getByRole('columnheader')).toContainText('Champ inconnu')
  await page.getByRole('button', { name: /Constats sur les données/ }).click()
  await expect(page.getByText('DAT-02')).toBeVisible()
  await page.locator('.scope.apps').click()
  await expect(page.locator('.dial')).toContainText('100')
  await expect(page.getByText('DAT-02')).toHaveCount(0)
})
