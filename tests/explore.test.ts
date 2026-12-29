import { describe, expect, it } from 'vitest'
import { strToU8, zipSync, unzipSync, strFromU8 } from 'fflate'
import { importSolution } from '../src/core/importer'
import { solutionExport } from '../src/core/solutionText'
import { demoZip } from '../src/core/demo'
import { explore, impact } from '../src/core/explore'
import { compare } from '../src/core/compare'
import { markdown } from '../src/core/documentation'

const xml =
  strToU8(`<ImportExportXml><Entities><Entity><Name>pfa_order</Name><EntityInfo><entity Name="pfa_order">
<LocalizedNames><LocalizedName description="Commandes" languagecode="1036"/></LocalizedNames><EntitySetName>pfa_orders</EntitySetName>
<attributes><attribute PhysicalName="pfa_Service"><Type>nvarchar</Type><LogicalName>pfa_service</LogicalName><DisplayNames><DisplayName description="Service" languagecode="1036"/></DisplayNames></attribute>
<attribute PhysicalName="createdon"><Type>datetime</Type></attribute></attributes></entity></EntityInfo></Entity></Entities></ImportExportXml>`)
const flow = (value = 'FAUSSE_VALEUR') =>
  strToU8(
    JSON.stringify({
      properties: {
        displayName: 'Actualiser',
        definition: {
          triggers: { Depart: { type: 'Request' } },
          actions: {
            Changer: {
              type: 'OpenApiConnection',
              inputs: {
                host: { apiId: 'shared_commondataserviceforapps', operationId: 'UpdateRecord' },
                parameters: {
                  entityName: 'pfa_orders',
                  'item/pfa_service': value,
                  'item/pfa_ville': "@parameters('Zone (pfa_zone)')",
                },
              },
            },
          },
        },
      },
    }),
  )
function snapshot(files: Record<string, Uint8Array>) {
  const revisions = {}
  const audit = importSolution(zipSync(files), 'solution.zip', revisions)
  return { audit, revisions }
}
describe('Exploration de la solution', () => {
  it('conserve les attributs de la solution sans imposer une application ou un flux', () => {
    const { audit } = snapshot({ 'customizations.xml': xml })
    expect(audit.tables?.[0]).toMatchObject({
      name: 'Commandes',
      logicalName: 'pfa_order',
      columns: [
        { name: 'Service', origin: 'custom', type: 'Texte' },
        { origin: 'standard', type: 'Date' },
      ],
    })
    expect(markdown(audit)).toContain('pfa\\_service')
  })
  it('relie les noms de jeux de données, colonnes, variables et actions sans garder les valeurs', () => {
    const { audit } = snapshot({
      'customizations.xml': xml,
      'Workflows/action.json': flow(),
      'environmentvariabledefinitions/pfa_zone/environmentvariabledefinition.xml': strToU8(
        '<environmentvariabledefinition schemaname="pfa_Zone"><defaultvalue>FAUSSE_VALEUR</defaultvalue></environmentvariabledefinition>',
      ),
    })
    const { nodes } = explore(audit)
    const table = nodes.get('tables/0')!
    expect(impact(table, 'pfa_service').direct[0]).toMatchObject({
      action: 'Écriture',
      path: 'Changer',
      target: { scope: 'flows', stepId: 's2' },
    })
    expect(impact(table, 'createdon').direct).toEqual([])
    expect(nodes.get('param/pfa_zone')?.subtitle).toBe('Variable d’environnement')
    expect(nodes.get('param/pfa_zone')?.incoming[0].from.name).toBe('Actualiser')
    expect(JSON.stringify(audit)).not.toContain('FAUSSE_VALEUR')
  })
  it('associe les contrôles à leurs colonnes et remonte les dépendances indirectes', () => {
    const audit = importSolution(demoZip(true), 'solution.zip')
    const { nodes, search } = explore(audit)
    const table = nodes.get('app-1/0')!
    const direct = impact(table, 'Traitee').direct
    expect(direct.map((e) => e.action)).toEqual(['Lecture', 'Écriture'])
    expect(direct[1].target).toMatchObject({ location: { control: 'Button1', property: 'OnSelect' } })
    expect(
      impact(nodes.get('Dataverse/salesorderdetails')!, 'manualdiscountamount').indirect[0].from.name,
    ).toBe('Suivi des demandes')
    expect(search.some((s) => s.keywords.includes('referenceclient'))).toBe(true)
    expect([...nodes.values()].some((n) => n.name === 'colClients')).toBe(false)
  })
  it('retrouve une colonne SharePoint lue depuis une autre étape et ignore la valeur du filtre', () => {
    const definition = {
      triggers: { Start: { type: 'Request' } },
      actions: {
        Lire: {
          type: 'OpenApiConnection',
          inputs: {
            host: { apiId: 'shared_sharepointonline', operationId: 'GetItem' },
            parameters: {
              table: 'Demandes',
              dataset: 'https://example.invalid',
              $filter: "Etat eq 'SECRET_INTERNE'",
            },
          },
        },
        Copier: { type: 'Compose', inputs: "@outputs('Lire')?['body/Service']" },
      },
    }
    const { audit } = snapshot({ 'Workflows/A.json': strToU8(JSON.stringify(definition)) })
    const { nodes, search } = explore(audit)
    const source = nodes.get('SharePoint/demandes')!
    expect(impact(source, 'Service').direct[0].path).toBe('Copier')
    expect(impact(source, 'Etat').direct[0].path).toBe('Lire')
    expect(search.some((r) => r.name === 'Service')).toBe(true)
    expect(JSON.stringify(audit)).not.toMatch(/SECRET_INTERNE|example.invalid/)
  })
  it('complète les colonnes de la même table sans la compter deux fois', () => {
    const { audit } = snapshot({
      'customizations.xml': xml,
      'Properties.json': strToU8('{"Name":"Test"}'),
      'Src/Page.pa.yaml': strToU8('Screens:\n  Liste:\n    Properties:\n      Items: =pfa_order'),
    })
    expect(audit.tables).toBeUndefined()
    expect(audit.apps?.[0].sources[0].columns).toHaveLength(2)
  })
  it('détecte les formules et paramètres modifiés à score identique sans les exposer', () => {
    const make = (v: string) =>
      snapshot({
        'Workflows/A.json': flow(v),
        'Src/App.pa.yaml': strToU8('Screens:\n  Test:\n    Properties:\n      Text: ="' + v + '"'),
      })
    expect(compare(make('A'), make('A'))).toEqual([])
    const changes = compare(make('ancienTest'), make('nouveauTest'))
    expect(changes.map((c) => c.kind)).toEqual(['Application', 'Flux'])
    expect(changes[0].details[0].name).toContain('Test')
    expect(changes[1].details[0].name).toContain('Changer')
    expect(changes[0].details[0]).toMatchObject({ field: 'Text', masked: true })
    expect(changes[1].details[0]).toMatchObject({ field: 'Paramètres · item/pfa_service', masked: true })
    expect(JSON.stringify(changes)).not.toMatch(/ancienTest|nouveauTest/)
  })
  it('compare les propriétés des colonnes et les définitions de variables sans révéler leur valeur', () => {
    const version = (table: Uint8Array, value: string) =>
      snapshot({
        'customizations.xml': table,
        'environmentvariabledefinitions/pfa_zone/environmentvariabledefinition.xml': strToU8(
          '<environmentvariabledefinition schemaname="pfa_Zone"><defaultvalue>' +
            value +
            '</defaultvalue></environmentvariabledefinition>',
        ),
      })
    const updated = strToU8(
      strFromU8(xml).replace(
        '<Type>nvarchar</Type>',
        '<Type>integer</Type><RequiredLevel>ApplicationRequired</RequiredLevel>',
      ),
    )
    const changes = compare(version(xml, 'avantTest'), version(updated, 'apresTest'))
    expect(changes[0].details).toMatchObject([
      {
        name: 'Service · pfa_service',
        field: 'Type',
        before: 'Texte',
        after: 'Nombre',
        target: { scope: 'data', column: 'pfa_service' },
      },
      { field: 'Obligatoire', before: 'Non', after: 'Oui' },
    ])
    expect(changes[1]).toMatchObject({
      kind: 'Variable',
      details: [{ field: 'Valeur par défaut', masked: true }],
    })
    expect(JSON.stringify(changes)).not.toMatch(/avantTest|apresTest/)
  })
  it('rapproche deux fichiers individuels même renommés et distingue les actions ajoutées et retirées', () => {
    const version = (filename: string, action: string, op: string) => {
      const revisions = {}
      const triggers = { Start: { type: 'Request' } }
      const actions = {
        Verifier: {
          type: 'If',
          expression: { and: [{ [op]: ['VALEUR_PRIVEE', 1] }] },
          actions: { [action]: { type: 'Compose', inputs: 'TEST' } },
        },
      }
      const audit = importSolution(strToU8(JSON.stringify({ triggers, actions })), filename, revisions)
      return { audit, revisions, filename }
    }
    const before = version('avant.json', 'Lire', 'equals')
    expect(compare(before, version('apres.json', 'Lire', 'equals'))).toEqual([])
    const changes = compare(before, version('apres.json', 'Ecrire', 'greater'))
    expect(changes).toHaveLength(1)
    expect(changes[0].details).toMatchObject([
      { name: 'Verifier', field: 'Condition', before: 'and(equals(…, …))', after: 'and(greater(…, …))' },
      { name: 'Verifier › Si oui › Ecrire', before: undefined, after: 'Compose' },
      { name: 'Verifier › Si oui › Lire', before: 'Compose', after: undefined },
    ])
    expect(JSON.stringify(changes)).not.toContain('VALEUR_PRIVEE')
  })
  it('isole la modification Power Fx entre deux sources YAML de noms différents', () => {
    const version = (filename: string, formula: string) => {
      const revisions = {}
      const audit = importSolution(
        strToU8('Screens:\n  Liste:\n    Properties:\n      Items: =' + formula),
        filename,
        revisions,
      )
      return { audit, revisions, filename }
    }
    const changes = compare(
      version('v1.pa.yaml', 'Demandes'),
      version('v2.pa.yaml', 'Filter(Demandes, true)'),
    )
    expect(changes).toMatchObject([
      {
        kind: 'Application',
        status: 'Modification',
        details: [{ field: 'Items', before: 'Demandes', after: 'Filter(Demandes, true)' }],
      },
    ])
  })
  it('compare les retraits, ajouts, colonnes et constats', () => {
    const old = snapshot({ 'Workflows/A.json': flow(), 'customizations.xml': xml })
    const current = snapshot({
      'Workflows/B.json': strToU8('{"triggers":{},"actions":{}}'),
      'customizations.xml': strToU8(strFromU8(xml).replace('pfa_service', 'pfa_region')),
    })
    const changes = compare(old, current)
    expect(changes.map((c) => c.status).sort()).toEqual(['Ajout', 'Modification', 'Retrait'])
    expect(changes.find((c) => c.status === 'Ajout')?.added[0].rule).toBe('REL-05')
    expect(
      changes
        .find((c) => c.kind === 'Données')
        ?.details.map((d) => d.name)
        .join(),
    ).toContain('pfa_region')
  })
  it('reconnaît les flux sans manifeste et écarte les documents annexes', async () => {
    const [result] = solutionExport(
      zipSync({ 'A.json': flow(), 'Notes.json': strToU8('{"triggers":"NON_EXPORTABLE","actions":0}') }),
      'test.zip',
    )
    const files = unzipSync(new Uint8Array(await result.file.arrayBuffer()))
    expect(Object.keys(files)).toEqual(['flux.txt'])
    expect(strFromU8(files['flux.txt'])).not.toContain('NON_EXPORTABLE')
  })
  it('exclut les annexes, garde les composants lisibles et signale les applications ignorées hors ZIP', async () => {
    const raw = zipSync({
      'Notes/clients.csv': strToU8('NON_EXPORTABLE'),
      'Notes/notes.txt': strToU8('NON_EXPORTABLE'),
      'Notes/perso.json': strToU8('{"secret":"NON_EXPORTABLE"}'),
      'CanvasApps/Abimee.msapp': strToU8('pas un zip'),
      'Workflows/A.json': flow(),
      'customizations.xml': xml,
    })
    const [result] = solutionExport(raw, 'test.zip')
    const files = unzipSync(new Uint8Array(await result.file.arrayBuffer()))
    expect(result.skippedApps).toEqual(['Abimee.msapp'])
    expect(strFromU8(files['tables.txt'])).toContain('pfa_service')
    expect(strFromU8(files['flux.txt'])).toContain('FAUSSE_VALEUR')
    expect(
      Object.values(files)
        .map((b) => strFromU8(b))
        .join(),
    ).not.toMatch(/NON_EXPORTABLE|Abimee/)
  })
})
