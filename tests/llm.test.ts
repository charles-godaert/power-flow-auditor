import { unzipSync, strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { demoZip } from '../src/core/demo'
import { importSolution } from '../src/core/importer'
import { solutionExport, zipStem } from '../src/core/solutionText'
import { schemaExport, type LlmResult } from '../src/core/llm'

const audit = importSolution(demoZip(true), 'Demo.zip')
const app = audit.apps![0]

async function archive(result: LlmResult) {
  expect(result.file.type).toBe('application/zip')
  const files = unzipSync(new Uint8Array(await result.file.arrayBuffer()))
  expect(Object.keys(files)).toEqual(result.entries)
  const text: Record<string, string> = {}
  const decoder = new TextDecoder('utf-8', { fatal: true })
  for (const [path, content] of Object.entries(files)) {
    expect(path).toMatch(/^(lot-\d+\/)?[\da-z-]+\.txt$/)
    expect(content.length).toBeLessThanOrEqual(50_000_000)
    text[path] = decoder.decode(content)
    expect(text[path]).not.toContain('�')
  }
  return text
}

describe('Export local pour LLM', () => {
  it('exporte uniquement le schéma selon les origines choisies et sans lignes', async () => {
    const result = schemaExport({ app, standard: false, unknown: false })
    expect(result.filename).toBe('schema-llm.txt')
    const text = await result.file.text()
    expect(text).toContain('SharePoint\tDemandes')
    expect(text).toContain('Dataverse\tClients\taccount')
    expect(text).toContain('Col\tppa_referent\tRéférence\tC\tContact principal\tcontact')
    expect(text).toContain('Col\tDateDemande\tDate\tC\tDate de demande')
    expect(text).not.toMatch(/accountid|\tTitle\t|FicheClient|APP-0|Flux|Button1/)
    const complete = schemaExport({ app, standard: true, unknown: true })
    expect(await complete.file.text()).not.toContain('colClients')
    expect(await complete.file.text()).toContain('P~!\tObjet')
  })

  it('sépare les champs déduits non classés, y compris dans une source sans métadonnées', async () => {
    const yaml = 'Screens:\n  Liste:\n    Properties:\n      Items: =Filter(Demandes, Montant > 5)'
    const audit = importSolution(strToU8(yaml), 'Liste.pa.yaml')
    const partial = audit.apps![0]
    const schema = (unknown: boolean) =>
      schemaExport({ app: partial, standard: false, unknown }).file.text()
    expect(await schema(false)).not.toContain('Montant')
    expect(await schema(true)).toContain('Montant\tInconnu\t?D')
  })
})

describe('Solution par composant pour LLM', () => {
  it('emploie le nom affiché et la date locale, même si le fichier importé porte un autre nom', () => {
    const date = new Date(2026, 8, 7, 0, 5)
    expect(solutionExport(demoZip(true), 'autre.zip', undefined, date)[0].filename).toBe(
      'solution-LLM-Commandes-clients-2026-09-07.zip',
    )
    expect(solutionExport(demoZip(true), 'autre.zip', 'Rapport : Été / RH ?', date)[0].filename).toBe(
      'solution-LLM-Rapport-Été-RH-2026-09-07.zip',
    )
    expect(zipStem('.../', date)).toBe('solution-LLM-Export-2026-09-07')
    expect(
      strToU8(zipStem('台'.repeat(120), date) + '-variables-environnement-02.zip').length,
    ).toBeLessThan(256)
  })
  it('sépare les rubriques même petites et conserve la logique sans inclure les diagnostics', async () => {
    const results = solutionExport(demoZip(true), 'Démo.zip')
    expect(results).toHaveLength(1)
    const files = await archive(results[0])
    expect(Object.keys(files).sort()).toEqual(['applications.txt', 'flux.txt', 'solution.txt'])
    expect(files['solution.txt']).toContain('Commandes clients')
    expect(files['applications.txt']).toContain('Src/Demandes.pa.yaml')
    expect(files['applications.txt']).toContain('DataSources.json')
    expect(files['applications.txt']).toContain('Patch(Demandes')
    expect(files['applications.txt']).toContain('Navigate(FicheClient)')
    expect(files['applications.txt']).not.toContain('ListRecords')
    expect(files['flux.txt'].match(/^@@ /gm)).toHaveLength(3)
    expect(files['flux.txt']).toContain('ListRecords')
    expect(files['flux.txt']).toContain('CLE_FICTIVE_DE_DEMONSTRATION')
    expect(Object.values(files).join('')).not.toMatch(/APP-05|SEC-01|constats|recommandation/)
  })

  it('compacte le JSON sans arrondir les nombres ni modifier les chaînes, les clés ou les doublons', async () => {
    const raw =
      ' { "actions": {}, "triggers": {}, "n" : 900719925474099312, "n": 1.2300, "clientdata": "{\\"x\\": \\"a  b\\"}", "url": "https://test.invalid" }\r\n'
    const result = await archive(solutionExport(strToU8(raw), 'flux.json')[0])
    expect(result['flux.txt'].split('\n')[1]).toBe(
      '{"actions":{},"triggers":{},"n":900719925474099312,"n":1.2300,"clientdata":"{\\"x\\": \\"a  b\\"}","url":"https://test.invalid"}',
    )
  })

  it('regroupe les définitions et valeurs des variables en XML, JSON et YAML', async () => {
    const input = zipSync({
      'environmentvariabledefinitions/new_SITE/environmentvariabledefinition.xml': strToU8(
        '<environmentvariabledefinition schemaname="new_SITE">\n   <defaultvalue>Test  1</defaultvalue>\n</environmentvariabledefinition>',
      ),
      'environment_variable_values.json': strToU8('{ "new_SITE" : "Test  2" }'),
      'environmentvariabledefinitions/options.yml': strToU8('name: test\nvalue: Démo'),
      'customizations.xml': strToU8(
        '<ImportExportXml><Entities><Entity>Comptes</Entity></Entities><EnvironmentVariableDefinitions><variable>VAR2</variable></EnvironmentVariableDefinitions><connectionreferences><connectionreference name="myconn"/></connectionreferences><Autre><![CDATA[<Entities>exemple</Entities>]]></Autre></ImportExportXml>',
      ),
      'Workflows%2FRelance.json': strToU8('{"actions":{}}'),
      '[Content_Types].xml': strToU8('bruit'),
      'Images/logo.png': new Uint8Array([0, 2, 4, 255]),
    })
    const files = await archive(solutionExport(input, 'test.zip')[0])
    const env = files['variables-environnement.txt']
    expect(env).toContain('new_SITE')
    expect(env).toContain('><defaultvalue>Test  1</defaultvalue></')
    expect(env).toContain('{"new_SITE":"Test  2"}')
    expect(env).toContain('{"name":"test","value":"Démo"}')
    expect(env).toContain('VAR2')
    expect(files['tables.txt']).toContain('Comptes')
    expect(files['connexions.txt']).toContain('myconn')
    expect(files['solution.txt']).not.toMatch(/VAR2|Comptes|myconn/)
    expect(files['solution.txt']).toContain('<![CDATA[<Entities>exemple</Entities>]]>')
    expect(files['flux.txt']).toContain('Workflows/Relance.json')
    expect(Object.values(files).join('')).not.toMatch(/bruit|logo.png|base64/)
    expect(() => solutionExport(zipSync({ '../test.csv': new Uint8Array() }), 'bad.zip')).toThrow()
  })

  it('privilégie Src dans chaque MSAPP, conserve les contrôles historiques en repli et exclut le bruit', async () => {
    const legacy = { 'Controls/Home.json': strToU8('{"TopParent":{"Name":"Ancien"}}') }
    const input = zipSync({
      'CanvasApps/Moderne.msapp': zipSync({
        ...legacy,
        'Src/Home.pa.yaml': strToU8(
          'Screens:\n  Accueil:\n    Properties:\n      Text: |-\n        ="Bonjour  Marie"\n        & " !"\n',
        ),
        'Header.json': strToU8('debug'),
        'Assets/preview.json': strToU8('debug'),
        'Entropy/Entropy.json': strToU8('debug'),
      }),
      'CanvasApps/Historique.msapp': zipSync(legacy),
    })
    const files = await archive(solutionExport(input, 'test.zip')[0])
    expect(Object.keys(files)).toEqual(['applications.txt'])
    const apps = files['applications.txt']
    expect(apps.match(/Ancien/g)).toHaveLength(1)
    expect(apps).toContain('Historique.msapp')
    expect(apps).not.toContain('debug')
    expect(JSON.parse(apps.split('\n')[1]).Screens.Accueil.Properties.Text).toBe(
      '="Bonjour  Marie"\n& " !"',
    )
  })

  it('regroupe 500 petits flux bien au-delà de 16 Ko dans un seul TXT', async () => {
    const flows = Object.fromEntries(
      Array.from({ length: 500 }, (_, i) => [
        'Workflows/' + i + '.json',
        strToU8(JSON.stringify({ name: 'Flux ' + i, definition: 'Exemple'.repeat(112) })),
      ]),
    )
    const files = await archive(solutionExport(zipSync(flows), 'flux.zip')[0])
    expect(Object.keys(files)).toEqual(['flux.txt'])
    expect(files['flux.txt'].match(/^@@ /gm)).toHaveLength(500)
  })

  it('accepte exactement 50 Mo puis place uniquement les flux suivants dans un deuxième ZIP', async () => {
    const head = '@@ ["Workflows/A.json"]\n'
    const length = 50_000_000 - strToU8(head + '{"nom":"É"}\n').length
    const input = zipSync(
      {
        'solution.xml': strToU8('<Solution/>'),
        'Workflows/A.json': strToU8('{"nom":"É' + 'a'.repeat(length) + '"}'),
        'Workflows/B.json': strToU8('{"nom":"suite"}'),
      },
      { level: 1 },
    )
    const parts = solutionExport(input, 'Gros.zip', undefined, new Date(2026, 0, 2, 23, 50))
    expect(parts.map((p) => p.filename)).toEqual([
      'solution-LLM-Gros-2026-01-02.zip',
      'solution-LLM-Gros-2026-01-02-flux-02.zip',
    ])
    const first = unzipSync(new Uint8Array(await parts[0].file.arrayBuffer()))
    expect(first['flux-01.txt'].length).toBe(50_000_000)
    expect(first['solution.txt']).toBeDefined()
    const second = await archive(parts[1])
    expect(Object.keys(second)).toEqual(['flux-02.txt'])
    expect(second['flux-02.txt']).toContain('"suite"')
  }, 15000)
})

it('fractionne un composant unique sans corrompre le texte UTF-8 à la frontière de 50 Mo', async () => {
  const title = '@@ ["Workflows/Grand.json"] #1\n'
  const start = '{"note":"'
  const padding = 50_000_000 - title.length - start.length - 2
  const flow = strToU8(start + 'a'.repeat(padding) + '🌍fin"}')
  const [main, suite] = solutionExport(
    zipSync({ 'Workflows/Grand.json': flow }, { level: 1 }),
    'export.zip',
  )
  const first = unzipSync(new Uint8Array(await main.file.arrayBuffer()))['flux-01.txt']
  expect(first.length).toBe(49_999_999)
  expect(new TextDecoder().decode(first.subarray(0, title.length))).toBe(title)
  const next = await archive(suite)
  expect(next['flux-02.txt']).toBe('@@ ["Workflows/Grand.json"] #2\n🌍fin"}\n')
}, 15000)

it('masque les noms dans le schéma TXT et conserve le lien vers la table cible', async () => {
  const result = schemaExport({ app, standard: true, unknown: true, maskNames: true })
  const text = await result.file.text()
  expect(result.filename).toBe('schema-llm-masque.txt')
  expect(text).not.toMatch(/Demandes|Clients|account|Contact|ppa_/i)
  const target = text
    .split('\n')
    .find((l) => l.includes('\tRéférence\t'))
    ?.split('\t')
    .at(-1)
  expect(target).toMatch(/^Schema_\d+$/)
  expect(text.split('\n').some((l) => l.startsWith('Source\t') && l.split('\t')[5] === target)).toBe(
    true,
  )
})
