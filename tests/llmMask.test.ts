import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { demoZip } from '../src/core/demo'
import type { ExportChoice, Masking } from '../src/core/llm'
import { solutionExport } from '../src/core/solutionText'

async function read(data: Uint8Array, masking?: Masking, selection?: string[]) {
  const [result] = solutionExport(data, 'ProjetInterne.zip', 'ProjetInterne', new Date(2026, 8, 7), {
    masking,
    selection,
  })
  const files = unzipSync(new Uint8Array(await result.file.arrayBuffer()))
  const text = Object.values(files)
    .map((bytes) => strFromU8(bytes))
    .join('\n')
  return { result, text }
}

describe('Masquage local du ZIP LLM', () => {
  it('conserve le ZIP brut par défaut et conserve la logique en masquant les valeurs', async () => {
    const data = demoZip(true)
    const raw = await read(data)
    expect(raw.text).toContain('CLE_FICTIVE_DE_DEMONSTRATION')
    expect(raw.result.filename).toContain('ProjetInterne')
    const { result, text } = await read(data, 'values')
    expect(result.filename).toBe('solution-LLM-masque-2026-09-07.zip')
    expect(text).not.toMatch(
      /CLE_FICTIVE|example\.invalid|Workflows\/|CanvasApps\/|Src\/|Demandes\.msapp/,
    )
    expect(text).toContain('source-')
    expect(text).toContain('ListRecords')
    expect(text).toContain('Filter(Demandes')
    expect(text).toContain('Patch(Demandes')
    expect(text).toContain('[masqué]')
    expect(result.omittedFiles).toBeUndefined()
    expect((await read(data)).text).toBe(raw.text)
  })

  it('emploie les mêmes alias dans les formules et les références sans modifier la sélection', async () => {
    const data = demoZip(true)
    const catalog = new Map<string, ExportChoice>()
    solutionExport(data, 'test.zip', undefined, undefined, { catalog })
    const choice = [...catalog.values()].find((c) => c.group === 'applications')!
    const { result, text } = await read(data, 'names', [choice.id])
    expect(result.entries).toEqual(['applications.txt'])
    expect(text).not.toMatch(
      /Demandes|Clients|Accueil|Button1|FicheClient|Appliquer les remises|ListRecords/i,
    )
    const source = /Filter\((Ref_\d+),/.exec(text)?.[1]
    expect(source).toBeDefined()
    expect(text).toContain('Patch(' + source + ',')
    expect(text).toContain('"Name":"' + source + '"')
  })

  it('occulte les littéraux imbriqués, la configuration, les chemins et les commentaires', async () => {
    const flow = {
      actions: {
        Envoi: {
          type: 'Http',
          inputs: {
            headers: { Authorization: 'Bearer confidentiel', Cookie: 'session=confidentiel' },
            uri: 'https://confidentiel.invalid/api?sig=confidentiel',
            body: "@concat('confidentiel', triggerBody()?['Champ'])",
            customKey: 'confidentiel',
            pin: 56789,
          },
        },
      },
      triggers: {},
    }
    const data = zipSync({
      'Workflows/confidentiel.json': strToU8(JSON.stringify({ clientdata: JSON.stringify(flow) })),
      'environment_variable_values.json': strToU8('{"new_SITE":"confidentiel"}'),
      'Connections/secret.yaml': strToU8('service: confidentiel'),
      'customizations.xml': strToU8(
        '<Entities><Entity name="confidentiel"><Value><![CDATA[confidentiel]]></Value></Entity></Entities>',
      ),
      'CanvasApps/confidentiel.msapp': zipSync({
        'Src/confidentiel.pa.yaml': strToU8(
          'Screens:\n  Accueil:\n    Properties:\n      OnVisible: |-\n        =Set(cle, "confidentiel"); /* confidentiel */\n        Launch("https://confidentiel.invalid") // confidentiel',
        ),
      }),
    })
    for (const mode of ['values', 'names'] as const) {
      const { result, text } = await read(data, mode)
      expect(result.omittedFiles).toBeUndefined()
      expect(text).not.toMatch(/confidentiel|56789/)
      expect(text).toContain('@concat(')
      expect(text).toContain('Launch(')
      expect(text).toContain('<Entities>')
    }
  })

  it('signale les omissions et ne réinjecte jamais de texte brut en repli', async () => {
    const data = zipSync({
      'WebResources/code.js': strToU8('let valeur = "confidentiel"'),
      'Workflows/flux.json': strToU8('{"clé":"confidentiel"'),
      'CanvasApps/confidentiel.msapp': strToU8('illisible'),
      'Src/secret.pa.yaml': strToU8('--- [confidentiel'),
    })
    const { result, text } = await read(data, 'values')
    expect(result.omittedFiles).toBe(3)
    expect(result.skippedApps).toEqual(['Application 1'])
    expect(text).toContain('Contenu omis')
    expect(text).not.toMatch(/confidentiel|Workflows|secret|WebResources/)
  })
})

it('distingue les noms d’étapes des données homonymes dans un corps HTTP', async () => {
  const flow = {
    triggers: {},
    actions: {
      Body: { type: 'Compose', inputs: 'usage interne' },
      Suite: {
        type: 'Http',
        inputs: {
          body: { name: 'Alice Durand', type: 'Dossier privé', password: true, ref: "@outputs('Body')" },
        },
      },
    },
  }
  const data = zipSync({ 'Workflows/demo.json': strToU8(JSON.stringify(flow)) })
  for (const mode of ['values', 'names'] as const) {
    const { text } = await read(data, mode)
    expect(text).not.toMatch(/Alice Durand|Dossier privé|true/)
    const { actions } = JSON.parse(text.split('\n')[1])
    expect(text).toContain("@outputs('" + Object.keys(actions)[0] + "')")
  }
})

it('limite les valeurs techniques aux paramètres du connecteur, même pour les clés homonymes', async () => {
  const flow = {
    triggers: {},
    actions: {
      Envoi: {
        type: 'Http',
        inputs: {
          method: 'POST',
          host: { operationId: 'GetItems' },
          body: { type: 'Image', method: 'DELETE', host: { operationId: 'SendEmailV2' } },
        },
      },
    },
  }
  const data = zipSync({ 'Workflows/demo.json': strToU8(JSON.stringify(flow)) })
  for (const mode of ['values', 'names'] as const) {
    const { text } = await read(data, mode)
    expect(text).toContain('GetItems')
    expect(text).toContain('POST')
    expect(text).not.toMatch(/Image|DELETE|SendEmailV2/)
  }
})
it('conserve les alias des sources homonymes de fonctions et des noms avec apostrophe', async () => {
  const app = zipSync({
    'Src/Accueil.pa.yaml': strToU8(`Screens:
  Accueil:
    Properties:
      Items: =Filter(Items, Actif)
      OnVisible: =ClearCollect(cache, 'L''équipe')`),
    'References/DataSources.json': strToU8(
      JSON.stringify({ DataSources: [{ Name: 'Items' }, { Name: "L'équipe" }] }),
    ),
  })
  const { text } = await read(zipSync({ 'CanvasApps/App.msapp': app }), 'names')
  const sources = [...text.matchAll(/"Name":"(Ref_\d+)"/g)].map((m) => m[1])
  expect(sources).toHaveLength(2)
  expect(text).toContain('Filter(' + sources[0] + ',')
  expect(text).toContain("'" + sources[1] + "'")
})
