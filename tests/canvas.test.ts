import { strToU8, zipSync, unzipSync } from 'fflate'
import mermaid from 'mermaid'
import { describe, expect, it } from 'vitest'
import { appRules } from '../src/core/appRules'
import { demoApp, demoZip } from '../src/core/demo'
import { appDiagram, markdown } from '../src/core/documentation'
import { importSolution } from '../src/core/importer'
import { previewRows } from '../src/core/preview'
import { displayName, safeLabel } from '../src/core/labels'

const json = (v: unknown) => strToU8(JSON.stringify(v))
const app = (files: Record<string, Uint8Array>) => importSolution(zipSync(files), 'Test.msapp').apps![0]
const onStart = (fx: string) =>
  importSolution(strToU8('App:\n  Properties:\n    OnStart: |-\n      =' + fx), 'App.pa.yaml')
const codes = (fx: string) => onStart(fx).apps![0].findings.map((f) => f.rule)
const demo = importSolution(demoApp(), 'Export.msapp')
const audited = demo.apps![0]

describe('Applications canevas', () => {
  it('distingue les noms longs de sources et les libellés à masquer', () => {
    const name = 'gestionDesDossiersRHParLeServiceDesRessourcesHumaines'.repeat(3)
    expect(safeLabel(name, 'source')).toBe(name)
    expect(displayName(name)).toContain('Dossiers RH Par Le Service')
    for (const value of [
      'x'.repeat(60),
      'https://example.invalid/' + name,
      'token=' + name,
      'github_pat_' + name,
    ]) {
      expect(safeLabel(value, 'source')).toBe('[masqué]')
    }
  })
  it('garde une collection seule dans l’application sans créer de source ni de constat de données', () => {
    const result = onStart('ClearCollect(colLocale, {Texte: "abc"})').apps![0]
    expect(result.sources).toEqual([])
    expect(result.collections[0]).toMatchObject({ name: 'colLocale', findings: [] })
  })
  it('audite les écrans, groupes et formules avec les mêmes pénalités que les flux', async () => {
    expect(demo.warnings).toEqual([])
    expect(demo.flows).toEqual([])
    expect(audited).toMatchObject({
      name: 'Suivi des demandes',
      score: 91,
      formulas: 7,
      scores: { quality: 96, performance: 84, reliability: 84, security: 100 },
    })
    expect(audited.pages[1]).toMatchObject({ name: 'Accueil', destinations: ['FicheClient'] })
    expect(audited.findings.map((f) => f.rule)).toEqual(['APP-02', 'APP-01', 'APP-05'])
    expect(audited.findings[2].path).toBe('Accueil › Button1 › OnSelect')
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict' })
    expect(await mermaid.parse(appDiagram(audited))).toBeTruthy()
    expect(markdown(demo)).toContain('91/100')
  })
  it('associe les colonnes déclarées, types, usages et références aux bonnes sources', () => {
    const [spo, clients, contacts] = audited.sources
    expect(spo).toMatchObject({ kind: 'SharePoint', inferred: false })
    expect(spo.columns[1]).toMatchObject({
      logicalName: 'Title',
      name: 'Objet',
      required: true,
      inferred: false,
    })
    expect(spo.columns[3].type).toBe('Date')
    expect(spo.usages.map((u) => u.mode)).toEqual(['Lecture', 'Lecture', 'Écriture'])
    expect(clients).toMatchObject({ kind: 'Dataverse', logicalName: 'account' })
    expect(clients.columns[2].target).toBe(contacts.logicalName)
    expect(contacts.columns).toHaveLength(5)
    expect(audited.sources).toHaveLength(3)
    const [collection] = audited.collections
    expect(collection.name).toBe('colClients')
    expect(collection.findings).toEqual([])
    expect(markdown(demo).split('## Données')[1]).not.toContain('colClients')
    expect(collection.columns.map((c) => c.name)).toEqual(clients.columns.map((c) => c.name))
    expect(collection.columns.every((c) => c.inferred)).toBe(true)
    expect(markdown(demo)).toContain('Contact principal')
    expect(markdown(demo) + JSON.stringify(audited)).not.toMatch(
      /ClearCollect\(|Patch\(|DataEntityMetadataJson/,
    )
  })
  it('conserve les flux et les applications lisibles dans une solution partielle', () => {
    const result = importSolution(
      zipSync({
        ...unzipSync(demoZip()),
        'CanvasApps/bon.msapp': demoApp(),
        'CanvasApps/prive.msapp': strToU8('PRIVE'),
        'Microsoft.PowerApps/apps/id/autre.msapp': demoApp(),
      }),
      'Lot.zip',
    )
    expect(result.flows).toHaveLength(3)
    expect(result.apps?.map((a) => a.id)).toEqual(['app-1', 'app-3'])
    expect(result.warnings).toHaveLength(1)
    expect(JSON.stringify(result)).not.toMatch(/prive/i)
    const average = Math.round(result.flows.reduce((n, f) => n + f.score, 0) / 3)
    const report = markdown(result)
    expect(report).toContain('Applications Power Apps · 91/100')
    expect(report).toContain('Flux Power Automate · ' + average + '/100')
    expect(report).not.toContain('Score global')
    const data = report.split('## Données')[1]
    expect(data).toContain('Préconfigurée')
    expect(data).not.toMatch(/APP-|QUA-|PER-|SEC-|REL-/)
  })
  it('privilégie Src/*.pa.yaml et gère les contrôles historiques sans double comptage', () => {
    const old = {
      'Controls\\1.json': json({
        TopParent: {
          Name: 'Fiche',
          Template: { Name: 'screen' },
          Children: [
            {
              Name: 'Editer',
              Template: { Name: 'form' },
              Rules: [{ Property: 'DataSource', InvariantScript: "'Mes demandes'" }],
              Children: [
                {
                  Name: 'Champ',
                  Template: { Name: 'dataCard' },
                  Rules: [{ Property: 'DataField', InvariantScript: '"Sujet"' }],
                },
              ],
            },
            {
              Name: 'Valider',
              Template: { Name: 'button' },
              Rules: [{ Property: 'OnSelect', InvariantScript: 'SubmitForm(Editer)' }],
            },
          ],
        },
      }),
      'References/DataSources.json': json({
        DataSources: [
          { Name: 'Mes demandes', Type: 'ConnectedDataSourceInfo', ApiId: 'shared_sharepointonline' },
        ],
      }),
    }
    const legacy = app(old)
    expect(legacy.format).toBe('Controls JSON')
    expect(legacy.sources[0].columns[0]).toMatchObject({ name: 'Sujet', inferred: true })
    expect(legacy.sources[0].usages.at(-1)).toMatchObject({ mode: 'Écriture', control: 'Valider' })
    expect(
      app({ ...old, 'Src/Autre.pa.yaml': strToU8('Screens:\n  Test: {}') }).pages.map((p) => p.name),
    ).toEqual(['Test'])
  })
  it('distingue les champs déduits des sources déclarées sans inventer le connecteur', () => {
    const source = onStart(
      "Patch('Suivi d''équipe', Defaults('Suivi d''équipe'), { 'Coût prévu': 10, Titre: \"NE_PAS_COPIER\" })",
    ).apps![0].sources[0]
    expect(source).toMatchObject({ name: "Suivi d'équipe", inferred: true, kind: 'Indéterminée' })
    expect(source.columns.map((c) => c.name)).toEqual(['Coût prévu', 'Titre'])
    expect(JSON.stringify(source)).not.toContain('NE_PAS_COPIER')
  })
  it('reconnaît les références globales et les sources filtrées derrière un tri', () => {
    const source = app({
      'Src/Liste.pa.yaml': strToU8(`Screens:
  Ecran:
    Children:
      - Liste:
          Control: Gallery
          Properties:
            Items: =SortByColumns(Filter([@Dossiers], Actif = true), "Title")
          Children:
            - Texte:
                Control: Label
                Properties:
                  Text: =ThisItem.Objet
`),
    }).sources[0]
    expect(source.name).toBe('Dossiers')
    expect(source.columns.map((c) => c.name)).toEqual(['Actif', 'Objet'])
    expect(codes('RemoveIf([@Dossiers], true)')).toEqual(['APP-06'])
  })
  it('ignore les commentaires et chaînes, respecte IfError et distingue les suppressions ciblées', () => {
    expect(
      codes(
        'Notify("RemoveIf(Clients,true)"); /* Launch("http://x") */ IfError(Patch(Clients, ligne, {Nom: "test"}), Notify("échec")) // Navigate(Test)',
      ),
    ).toEqual([])
    expect(codes('RemoveIf(Clients, ID = 1); Errors(Clients)')).toEqual([])
    expect(codes('RemoveIf(Clients, true)')).toEqual(['APP-06'])
    expect(
      codes('Navigate(Accueil); ForAll(Clients, Patch(Contacts, ThisRecord, { Nom: "x" }))').sort(),
    ).toEqual(['APP-03', 'APP-05', 'APP-07'])
    expect(codes('ClearCollect(col, Filter(Clients, Actif = true))')).toEqual([])
  })
  it('signale les secrets et les URL en clair sans recopier les valeurs dans le rapport', () => {
    const audit = onStart('Set(apiKey, "VALEUR_FICTIVE"); Launch("http://exemple.invalid")')
    expect(audit.apps![0].findings.map((f) => f.rule)).toEqual(['APP-04', 'APP-08'])
    expect(markdown(audit) + JSON.stringify(audit)).not.toMatch(/VALEUR_FICTIVE|exemple.invalid/)
    expect(Object.keys(appRules)).toHaveLength(8)
  })
  it('refuse les archives invalides, les alias YAML et les limites dépassées', () => {
    expect(() =>
      app({
        'Src/App.pa.yaml': strToU8('App: &a { Properties: { OnStart: =true } }\nScreens: { Test: *a }'),
      }),
    ).toThrow(/illisible/)
    expect(() => app({ 'Controls/1.json': strToU8('JSON_INVALIDE') })).toThrow(/illisible/)
    expect(() => app({ '../Src/App.pa.yaml': strToU8('') })).toThrow(/ZIP illisible/)
    const inputs = Object.fromEntries(Array.from({ length: 26 }, (_, i) => [i + '.msapp', strToU8('')]))
    expect(() => importSolution(zipSync(inputs), 'Lot.zip')).toThrow(/25 applications/)
  })
})

describe('Extrait local isolé du rapport', () => {
  const columns = audited.sources[0].columns
  it('affiche seulement les colonnes communes d’un CSV avec accents et champs multilignes', () => {
    const snippet = previewRows('\uFEFFID;Title;Donnée privée\r\n1;"a;""b""\nc";privé', 'csv', columns)
    expect(snippet.rows).toEqual([['1', 'a;"b"\nc']])
    expect(snippet.columns.map((c) => c.name)).toEqual(['ID', 'Objet'])
    expect(() => previewRows('Objet\n"test', 'csv', columns)).toThrow()
  })
  it('lit les tableaux ou réponses value, dans la limite de 50 lignes', () => {
    const value = Array.from({ length: 55 }, (_, n) => ({ id: n, traitée: false, inconnu: 'test' }))
    for (const input of [value, { value }]) {
      const result = previewRows(JSON.stringify(input), 'json', columns)
      expect(result.rows).toHaveLength(50)
      expect(result.rows[0]).toEqual(['0', 'Non'])
    }
    expect(() => previewRows('[{"inconnu":0}]', 'json', columns)).toThrow()
  })
})

describe('Origine des colonnes et constats des sources', () => {
  const canvasWith = (row: unknown) =>
    app({
      'Src/Accueil.pa.yaml': strToU8('Screens:\n  Accueil: {}'),
      'References/DataSources.json': json({ DataSources: [row] }),
    })
  it('utilise les clés SharePoint même après renommage et distingue les champs explicitement personnalisés', () => {
    const [source] = canvasWith({
      Name: 'Tickets',
      ApiId: 'shared_sharepointonline',
      Schema: {
        items: {
          properties: {
            ID: { 'x-ms-keyType': 'primary' },
            Title: { title: 'Motif' },
            Created: {},
            Modified: {},
            Author: {},
            Editor: {},
            ComplianceAssetId: {},
            Service: { title: 'Titre' },
            Priorite: { FromBaseType: false },
            Modele: { FromBaseType: true },
          },
        },
      },
    }).sources
    expect(source.columns.filter((c) => c.origin === 'custom').map((c) => c.logicalName)).toEqual([
      'Service',
      'Priorite',
    ])
    expect(source.columns.find((c) => c.name === 'Motif')).toMatchObject({ origin: 'standard' })
    expect(source.columns.find((c) => c.name === 'Titre')).toMatchObject({
      origin: 'custom',
      estimated: true,
    })
  })
  it('privilégie les métadonnées Dataverse et écarte les champs générés et dérivés', () => {
    const [source] = canvasWith({
      Name: 'Projets',
      Type: 'NativeCDSDataSourceInfo',
      EntityMetadata: {
        Attributes: [
          { LogicalName: 'pfa_id', IsPrimaryId: true, IsCustomAttribute: true },
          { LogicalName: 'pfa_interne', IsCustomAttribute: false },
          { LogicalName: 'pfa_montant', IsCustomAttribute: true },
          { LogicalName: 'pfa_montant_base', IsCustomAttribute: true },
          { LogicalName: 'pfa_clientname', AttributeOf: 'pfa_client', IsCustomAttribute: true },
          { LogicalName: 'pfa_client', IsCustomAttribute: true },
          { LogicalName: 'emailaddress1', IsCustomAttribute: false },
          { LogicalName: 'pfa_statut' },
          { LogicalName: 'createdon' },
        ],
      },
    }).sources
    expect(source.columns.filter((c) => c.origin === 'custom').map((c) => c.logicalName)).toEqual([
      'pfa_montant',
      'pfa_client',
      'pfa_statut',
    ])
  })
  it('garde le classement des colonnes copiées et isole les constats de structure', () => {
    const [, clients] = audited.sources
    const [copy] = audited.collections
    expect(copy.columns.map((c) => c.origin)).toEqual(clients.columns.map((c) => c.origin))
    const result = canvasWith({ Name: 'Table', Columns: [{ Name: 'Champ' }] })
    expect(result.sources[0].columns[0].origin).toBe('unknown')
    expect(result.sources[0].findings.map((f) => f.rule)).toEqual(['DAT-02', 'DAT-03'])
    expect(result.findings).toEqual([])
    expect(result.score).toBe(100)
  })
})
