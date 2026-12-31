import { it, expect } from 'vitest'
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate'
import { importSolution } from '../src/core/importer'
import { demoApp } from '../src/core/demo'
import { compare } from '../src/core/compare'
import { explore, impact } from '../src/core/explore'
import { solutionExport } from '../src/core/solutionText'
import { functionalGuide, insights } from '../src/core/insights'
import { demoZip } from '../src/core/demo'
import type { ExportChoice } from '../src/core/llm'
const json = (value: unknown) => strToU8(JSON.stringify(value))
const flow = (actions: object) => json({ triggers: { Start: { type: 'Request' } }, actions })
function snapshot(files: Record<string, Uint8Array>, filename = 'test.zip') {
  const revisions = {}
  const audit = importSolution(zipSync(files), filename, revisions)
  return { audit, revisions, filename }
}
const read = (site: string) => ({
  type: 'OpenApiConnection',
  inputs: {
    host: { apiId: 'shared_sharepointonline', operationId: 'GetItems' },
    parameters: { table: 'Demandes', dataset: 'https://demo.invalid/sites/' + site },
  },
})
it('privilégie la définition XML de la solution aux anciennes métadonnées de l’application', () => {
  const make = (type: string, required: string) =>
    snapshot({
      'CanvasApps/App.msapp': demoApp(),
      'customizations.xml': strToU8(
        '<Entities><Entity><Name>account</Name><attribute PhysicalName="ppa_Reference"><Type>' +
          type +
          '</Type><RequiredLevel>' +
          required +
          '</RequiredLevel></attribute></Entity></Entities>',
      ),
    })
  const diff = compare(make('nvarchar', 'None'), make('integer', 'ApplicationRequired'))
  expect(diff[0]?.details.map((d) => d.field)).toEqual(['Type', 'Obligatoire'])
})
it('distingue les listes et les sites SharePoint sans publier les adresses', () => {
  const make = (site: string, table: string) => {
    const files = unzipSync(demoApp())
    const meta = JSON.parse(strFromU8(files['References/DataSources.json']))
    const ds = meta.DataSources[0]
    ds.DatasetName = 'https://demo.invalid/sites/' + site
    ds.TableName = table
    files['References/DataSources.json'] = json(meta)
    return snapshot({ 'CanvasApps/App.msapp': zipSync(files) })
  }
  const a = make('a', 'demandes')
  for (const b of [make('b', 'demandes'), make('a', 'autre')]) {
    const changes = compare(a, b)
    expect(changes[0]?.kind).toBe('Données')
    expect(JSON.stringify([b.audit, changes])).not.toContain('demo.invalid')
  }
})
it('suit les lectures dans les boucles et sépare les sites homonymes', () => {
  const { audit } = snapshot({
    'Workflows/Lire.json': flow({
      A: read('A'),
      B: read('B'),
      Boucle: {
        type: 'Foreach',
        foreach: "@outputs('A')?['body/value']",
        actions: {
          Test: { type: 'Compose', inputs: "@items('Boucle')?['Service']" },
          Bis: { type: 'Compose', inputs: "@item()?['Ville']" },
        },
      },
    }),
  })
  const tables = [...explore(audit).nodes.values()].filter((n) => n.kind === 'Données')
  expect(tables).toHaveLength(2)
  expect(impact(tables[0], 'Service').direct.map((e) => e.path)).toEqual(['Test'])
  expect(impact(tables[0], 'Ville').direct.map((e) => e.path)).toEqual(['Bis'])
  expect(impact(tables[1], 'Service').direct).toEqual([])
})
it('repère simultanément un cas Switch et une action modifiés', () => {
  const make = (n: number) =>
    snapshot({
      'Workflows/F.json': flow({
        Choix: {
          type: 'Switch',
          expression: '@triggerBody()',
          cases: { Option: { case: n, actions: {} } },
        },
        Lire: { type: 'Compose', inputs: n },
      }),
    })
  expect(compare(make(1), make(2))[0].details.map((d) => d.name)).toEqual(['Choix', 'Lire'])
})
it('compare CDATA et valeurs actuelles sans exposer de secrets', () => {
  const make = (v: string) =>
    snapshot({
      'Workflows/F.json': flow({}),
      'environmentvariabledefinitions/test_zone/environmentvariabledefinition.xml': strToU8(
        '<environmentvariabledefinition schemaname="test_zone"><defaultvalue><![CDATA[' +
          v +
          ']]></defaultvalue></environmentvariabledefinition>',
      ),
      'environmentvariabledefinitions/test_zone/environmentvariablevalues.json': json({
        environmentvariablevalues: [{ value: v }],
      }),
    })
  const diff = compare(make('valeurA'), make('valeurB'))
  expect(diff[0]?.details).toHaveLength(2)
  expect(JSON.stringify(diff)).not.toContain('valeurB')
})
it('ignore le nom du ZIP de sources dans la comparaison', () => {
  const files = {
    'Src/App.pa.yaml': strToU8('Screens:\n  Accueil:\n    Properties:\n      Visible: =true'),
  }
  expect(compare(snapshot(files, 'old.zip'), snapshot(files, 'new.zip'))).toEqual([])
})
it('signale les métadonnées seules et refuse un JSON sans flux', () => {
  const [file] = solutionExport(
    zipSync({
      'CanvasApps/App.msapp': zipSync({ 'Properties.json': json({ Name: 'Demo' }) }),
      'Workflows/ok.json': flow({}),
    }),
    'test.zip',
  )
  expect(file.skippedApps).toEqual(['App.msapp'])
  expect(() => solutionExport(json({ other: 'test' }), 'test.json')).toThrow()
})

it('ne montre ni les littéraux Power Fx ni les valeurs fixes des actions dans le guide et les indices', () => {
  const raw = snapshot({
    'Src/App.pa.yaml': strToU8(`Screens:
  Accueil:
    Properties:
      OnVisible: =Set(gInit, "https://exemple.invalid/TRES_PRIVE"); Set(gUtile, true); ClearCollect(colTest, Demandes)
      Visible: =gUtile
  Orphelin:
    Properties:
      OnVisible: =Navigate(Accueil)`),
    'Workflows/ok.json': flow({
      Appel: {
        type: 'Http',
        inputs: {
          uri: 'https://demo.invalid/TRES_PRIVE',
          method: 'POST',
          headers: { Authorization: 'Bearer TRES_PRIVE' },
        },
      },
    }),
  })
  const explorer = explore(raw.audit)
  const info = insights(raw, explorer)
  expect(info.fixed).toHaveLength(2)
  expect(info.unused.map((r) => r.name)).toEqual(
    expect.arrayContaining(['gInit', 'colTest', 'Orphelin']),
  )
  expect(info.unused.map((r) => r.name)).not.toContain('gUtile')
  expect(info.formulas.some((f) => f.keywords.includes('clearcollect'))).toBe(true)
  expect(JSON.stringify(info) + functionalGuide(raw, explorer, info, [0])).not.toMatch(
    /TRES_PRIVE|demo.invalid|exemple.invalid/,
  )
})
it('sépare les valeurs de déploiement et les variables XML, même quand les entrées sont réordonnées', () => {
  const make = (v: string, reverse = false) => {
    const vars = {
      'environmentvariabledefinitions/test_zone/environmentvariablevalue.xml': strToU8(
        '<environmentvariablevalue><value>' + v + '</value></environmentvariablevalue>',
      ),
      'environmentvariabledefinitions/test_zone/environmentvariabledefinition.xml': strToU8(
        '<environmentvariabledefinition schemaname="test_zone"><type>1000</type></environmentvariabledefinition>',
      ),
      'deploymentsettings.json': json({ EnvironmentVariables: [{ SchemaName: 'test_mode', Value: v }] }),
    }
    return snapshot(reverse ? Object.fromEntries(Object.entries(vars).reverse()) : vars)
  }
  expect(compare(make('alpha'), make('alpha', true))).toEqual([])
  expect(
    compare(make('alpha'), make('beta'))
      .map((c) => c.name)
      .sort(),
  ).toEqual(['test_mode', 'test_zone'])
})
it('sélectionne une catégorie de customizations.xml sans inclure les autres données', async () => {
  const archive = zipSync({
    'customizations.xml': strToU8(
      '<Root><Entities><Entity>TESTTABLE</Entity></Entities><Workflows><Data>TESTFLUX</Data></Workflows></Root>',
    ),
  })
  const catalog = new Map<string, ExportChoice>()
  solutionExport(archive, 'choix.zip', undefined, undefined, { catalog })
  const selection = [...catalog.values()].filter((c) => c.group === 'tables').map((c) => c.id)
  const [out] = solutionExport(archive, 'choix.zip', undefined, undefined, { selection })
  const files = unzipSync(new Uint8Array(await out.file.arrayBuffer()))
  expect(Object.keys(files)).toEqual(['tables.txt'])
  expect(strFromU8(files['tables.txt'])).toContain('TESTTABLE')
  expect(strFromU8(files['tables.txt'])).not.toContain('TESTFLUX')
})
it('ignore les changements de format d’un flux et détaille les métadonnées isolées', () => {
  const a = snapshot({
    'Workflows/A.json': flow({ A: { type: 'Compose', inputs: 'abc', metadata: { id: 'xyz' } } }),
  })
  const b = snapshot({
    'Workflows/A.json': flow({ A: { metadata: { id: 'xyz' }, inputs: 'abc', type: 'Compose' } }),
  })
  expect(compare(a, b)).toEqual([])
  const c = snapshot({
    'Workflows/A.json': flow({ A: { type: 'Compose', inputs: 'abc', metadata: { id: 'zzz' } } }),
  })
  expect(compare(a, c)[0].details[0].technical).toBe(true)
})
it('analyse et compare intégralement la démo précédente', () => {
  const changes = compare(snapshot(unzipSync(demoZip(true, true))), snapshot(unzipSync(demoZip(true))))
  expect(changes).toHaveLength(4)
  expect(changes.flatMap((c) => c.details)).toContainEqual(
    expect.objectContaining({ before: '4 heures', after: '1 heure' }),
  )
})
