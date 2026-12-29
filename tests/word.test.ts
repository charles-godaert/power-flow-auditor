import { it, expect, vi } from 'vitest'
import { unzipSync, strFromU8 } from 'fflate'
import { demoZip, demoApp } from '../src/core/demo'
import { importSolution } from '../src/core/importer'
import { explore } from '../src/core/explore'
import { insights } from '../src/core/insights'
import { documentationWord, type WordContext } from '../src/core/word'
import { markdown } from '../src/core/documentation'
import { analyzeFlow } from '../src/core/engine'
import type { Audit } from '../src/core/model'
import type { Revisions } from '../src/core/revisions'

function context(audit: Audit, revisions: Revisions = {}): WordContext {
  const snapshot = { audit, revisions, filename: 'fichier-confidentiel.zip' }
  const explorer = explore(audit)
  return { snapshot, explorer, info: insights(snapshot, explorer), checked: [1] }
}
async function documentParts(c: WordContext) {
  const { file, omitted } = await documentationWord(c, undefined, new Date(2026, 1, 1))
  expect(file.type).toBe('application/vnd.openxmlformats-officedocument.wordprocessingml.document')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const parts = unzipSync(bytes)
  // Les lecteurs bureautiques peuvent refuser un descripteur de données absent du répertoire central.
  const view = new DataView(bytes.buffer)
  let offset = 0
  for (const entry of Object.values(parts)) {
    expect(view.getUint32(offset, true)).toBe(0x04034b50)
    expect(view.getUint16(offset + 6, true) & 8).toBe(0)
    expect(view.getUint32(offset + 22, true)).toBe(entry.length)
    offset +=
      30 +
      view.getUint16(offset + 26, true) +
      view.getUint16(offset + 28, true) +
      view.getUint32(offset + 18, true)
  }
  expect(view.getUint32(offset, true)).toBe(0x02014b50)
  const body = strFromU8(parts['word/document.xml'])
  const contents = Object.values(parts)
    .map((bytes) => strFromU8(bytes))
    .join('')
  expect(contents).not.toMatch(
    /TargetMode="External"|fichier-confidentiel|CLE_FICTIVE|depot\.example|@body\(|@item\(|@variables\(/i,
  )
  return { parts, body, contents, omitted }
}

it('documente une solution complète en texte modifiable, sans dépendre de Canvas', async () => {
  const revisions: Revisions = {}
  const audit = importSolution(demoZip(true), 'démo.zip', revisions)
  const { body, parts, omitted } = await documentParts(context(audit, revisions))
  expect(omitted).toBe(5)
  for (const value of [
    '1 février 2026',
    'Sommaire',
    'Dictionnaire de données',
    'Déploiement',
    'Configuration',
    'Power Automate',
    'Suivi des demandes',
    'Intervalle de 1 heure',
    'Limiter les colonnes récupérées',
    'À faire',
    'Validé',
    'N° 3, 5',
    'colClients',
    'Contrôles',
    'SEC-01',
  ])
    expect(body).toContain(value)
  expect(body).toContain('<w:tblHeader/>')
  const anchors = [...body.matchAll(/w:anchor="([^"]+)"/g)]
  expect(anchors.length).toBe(7)
  for (const match of anchors) expect(body).toContain('w:name="' + match[1] + '"')
  expect(strFromU8(parts['word/footer.xml'])).toContain('NUMPAGES')
  expect(strFromU8(parts['word/_rels/document.xml.rels'])).not.toContain('image')
  for (const flow of audit.flows) for (const step of flow.steps) expect(body).toContain(step.name)
  expect(markdown(audit)).toContain('Limiter les colonnes récupérées')
})
it('échappe les caractères XML, signale le périmètre et omet les chapitres absents', async () => {
  const { body } = await documentParts(
    context({
      name: 'Thé & <test> 🧭\u0000\ud800',
      version: '1.2.3',
      flows: [],
      warnings: ['Export incomplet'],
    }),
  )
  expect(body).toContain('Thé &amp; &lt;test&gt; 🧭')
  expect(body).toContain('Version 1.2.3')
  expect(body).toContain('Export incomplet')
  expect(body).not.toMatch(
    /<test>|\u0000|�|Flux Power Automate|Applications Power Apps|Recommandations|Dictionnaire de données/,
  )
})
it('traite une app seule sans exposer de formule et annule une génération', async () => {
  const revisions: Revisions = {}
  const c = context(importSolution(demoApp(), 'app.msapp', revisions), revisions)
  const { body } = await documentParts(c)
  expect(body).toContain('Applications Power Apps')
  expect(body).not.toMatch(/Flux Power Automate|ClearCollect\(|Navigate\(|RGBA\(/)
  const controller = new AbortController()
  controller.abort()
  await expect(documentationWord(c, controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
})
it('conserve scores et emplacements des lectures lourdes dans les trois rapports', async () => {
  function read(table: string, top: number) {
    return {
      type: 'OpenApiConnection',
      inputs: {
        host: { apiId: 'shared_sharepointonline', operationId: 'GetItems' },
        parameters: { table, $top: top },
      },
    }
  }
  const flow = (n: number) =>
    analyzeFlow(
      {
        triggers: { Début: { type: 'Request' } },
        actions: {
          Clients: read('clients', n),
          Produits: { ...read('produits', 500), runAfter: { Clients: ['Succeeded'] } },
        },
      },
      'Catalogue',
      'flow',
    )!
  const large = flow(500)
  expect(large.scores).toEqual(flow(499).scores)
  expect(flow(499).optimizations).toBeUndefined()
  expect(large.optimizations).toMatchObject([{ kind: 'parallel', stepIds: ['s2', 's3'] }])
  const audit = { flows: [large], name: 'Catalogue', warnings: [] }
  expect(markdown(audit)).toContain('Paralléliser')
  const { body } = await documentParts(context(audit))
  expect(body).toContain('N° 2, 3')
  expect(body).toContain('Paralléliser')
  expect(body).not.toContain('Applications Power Apps')
})

it('distingue deux listes homonymes et ne transforme pas un prérequis manquant en début de flux', async () => {
  const read = (site: string) => ({
    type: 'OpenApiConnection',
    inputs: {
      host: { apiId: 'shared_sharepointonline', operationId: 'GetItems' },
      parameters: { table: 'Demandes', dataset: 'https://demo.invalid/sites/' + site },
    },
  })
  const raw = {
    triggers: { Début: { type: 'Request' } },
    actions: { Nord: read('prive1'), Sud: { ...read('prive2'), runAfter: { Absente: ['Succeeded'] } } },
  }
  const audit = importSolution(new TextEncoder().encode(JSON.stringify(raw)), 'flux.json')
  const { body } = await documentParts(context(audit))
  expect(body).toContain('Demandes · Site 1, Demandes · Site 2')
  expect(body).not.toMatch(/demo\.invalid|prive1|prive2/)
  expect(body.match(/Début du flux/g)).toHaveLength(1)
  expect(markdown(audit).match(/Début du flux/g)).toHaveLength(1)
  expect(markdown(audit)).not.toContain('n0 --> n2')
})

it('interrompt la génération même pendant la préparation finale du document', async () => {
  const controller = new AbortController()
  const read = Blob.prototype.arrayBuffer
  const spy = vi.spyOn(Blob.prototype, 'arrayBuffer').mockImplementationOnce(function (this: Blob) {
    controller.abort()
    return read.call(this)
  })
  try {
    await expect(
      documentationWord(context({ name: 'Annulation', flows: [], warnings: [] }), controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' })
  } finally {
    spy.mockRestore()
  }
})
