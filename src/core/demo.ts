import { strToU8, zipSync } from 'fflate'

// Données synthétiques pour l’analyse locale. Ces définitions ne sont pas déployables.
const manifest = `<?xml version="1.0" encoding="utf-8"?>
<ImportExportXml>
  <SolutionManifest>
    <UniqueName>CommandesClients</UniqueName>
    <LocalizedNames>
      <LocalizedName description="Commandes clients" languagecode="1036" />
    </LocalizedNames>
  </SolutionManifest>
</ImportExportXml>`

function workflow(displayName: string, triggers: object, actions: object) {
  return strToU8(JSON.stringify({ properties: { displayName, definition: { triggers, actions } } }))
}

function connector(api: string, operationId: string, parameters: object) {
  const host = { apiId: '/providers/Microsoft.PowerApps/apis/shared_' + api, operationId }
  return { type: 'OpenApiConnection', inputs: { host, parameters } }
}

const dataverse = 'commondataserviceforapps'

/** Pass through the same ZIP importer and rules as a user-supplied solution. */
export function demoZip(mixed = false, previous = false): Uint8Array {
  const sync = workflow(
    'Synchroniser les commandes',
    {
      Toutes_les_heures: {
        type: 'Recurrence',
        recurrence: { frequency: 'Hour', interval: previous ? 4 : 1 },
      },
    },
    {
      Lire_les_commandes: connector(dataverse, 'ListRecords', {
        entityName: 'salesorders',
        $select: 'ordernumber,totalamount',
        ...(previous && { $top: 100 }),
      }),
      Préparer_le_lot: {
        type: 'Select',
        inputs: {
          from: "@body('Lire_les_commandes')?['value']",
          select: { numero: "@item()?['ordernumber']", montant: "@item()?['totalamount']" },
        },
        runAfter: { Lire_les_commandes: ['Succeeded'] },
      },
      Compose: {
        type: 'Compose',
        inputs: "@length(body('Préparer_le_lot'))",
        runAfter: { Préparer_le_lot: ['Succeeded'] },
      },
      Transmettre_au_dépôt: {
        type: 'Http',
        inputs: {
          method: 'POST',
          uri: 'https://depot.example.invalid/commandes',
          headers: { 'X-API-Key': 'CLE_FICTIVE_DE_DEMONSTRATION' },
          body: "@body('Préparer_le_lot')",
          retryPolicy: { type: 'none' },
        },
        runAfter: { Compose: ['Succeeded'] },
      },
      Informer_les_ventes: {
        ...connector('office365', 'SendEmailV2', {
          'emailMessage/To': 'ventes@example.invalid',
          'emailMessage/Subject': 'Synchronisation terminée',
          'emailMessage/Body': "@{outputs('Compose')} commandes transmises au dépôt.",
        }),
        runAfter: { Transmettre_au_dépôt: ['Succeeded'] },
      },
    },
  )

  const pricing = workflow(
    'Appliquer les remises',
    {
      Nouvelle_commande: { type: 'Request', kind: 'Http' },
    },
    {
      Parcourir_les_lignes: {
        type: 'Foreach',
        foreach: "@triggerBody()?['lignes']",
        actions: {
          Charger_le_barème: connector(dataverse, 'ListRecords', {
            entityName: 'demo_baremes',
            $filter: "code eq 'STANDARD'",
            $top: 1,
          }),
          Calculer_le_montant: {
            type: 'Compose',
            inputs: "@mul(item()?['prix'], item()?['quantite'])",
            runAfter: { Charger_le_barème: ['Succeeded'] },
          },
          Seuil_atteint: {
            type: 'If',
            expression: {
              greaterOrEquals: [
                "@outputs('Calculer_le_montant')",
                "@first(body('Charger_le_barème')?['value'])?['seuil']",
              ],
            },
            runAfter: { Calculer_le_montant: ['Succeeded'] },
            actions: {
              Appliquer_le_tarif_réduit: connector(dataverse, 'UpdateRecord', {
                entityName: 'salesorderdetails',
                recordId: "@item()?['id']",
                'item/manualdiscountamount':
                  "@mul(outputs('Calculer_le_montant'), first(body('Charger_le_barème')?['value'])?['taux'])",
              }),
            },
            else: {
              actions: {
                Conserver_le_plein_tarif: connector(dataverse, 'UpdateRecord', {
                  entityName: 'salesorderdetails',
                  recordId: "@item()?['id']",
                  'item/manualdiscountamount': 0,
                }),
              },
            },
          },
        },
      },
      Confirmer_le_calcul: {
        type: 'Response',
        inputs: { statusCode: 200, body: { message: 'Tarifs actualisés' } },
        runAfter: { Parcourir_les_lignes: ['Succeeded'] },
      },
    },
  )

  const shipping = workflow(
    'Confirmer l’expédition',
    {
      Colis_expédié: { type: 'Request', kind: 'Http' },
    },
    {
      Traiter_le_colis: {
        type: 'Scope',
        actions: {
          Retrouver_la_commande: connector(dataverse, 'GetItem', {
            entityName: 'salesorders',
            recordId: "@triggerBody()?['commande']",
          }),
          Préparer_le_suivi: {
            type: 'Compose',
            inputs: "Votre colis a été expédié. Numéro de suivi · @{triggerBody()?['suivi']}",
            runAfter: { Retrouver_la_commande: ['Succeeded'] },
          },
          Prévenir_le_client: {
            ...connector('office365', 'SendEmailV2', {
              'emailMessage/To': "@body('Retrouver_la_commande')?['emailaddress']",
              'emailMessage/Subject': 'Votre commande est en route',
              'emailMessage/Body': "@outputs('Préparer_le_suivi')",
            }),
            runAfter: { Préparer_le_suivi: ['Succeeded'] },
          },
        },
      },
      Confirmer_la_notification: {
        type: 'Response',
        inputs: { statusCode: 200, body: { message: 'Client informé' } },
        runAfter: { Traiter_le_colis: ['Succeeded'] },
      },
      Signaler_une_erreur: {
        type: 'Response',
        inputs: { statusCode: 503, body: { message: 'Envoi de la confirmation impossible' } },
        runAfter: { Traiter_le_colis: ['Failed', 'TimedOut'] },
      },
    },
  )

  return zipSync({
    'solution.xml': strToU8(manifest),
    'Workflows/Synchroniser.json': sync,
    'Workflows/Remises.json': pricing,
    'Workflows/Expedition.json': shipping,
    ...(mixed && { 'CanvasApps/Demandes.msapp': demoApp(previous) }),
  })
}

// Les mêmes sources YAML et métadonnées imbriquées que dans un export canevas.
export function demoApp(previous = false) {
  const sources = [
    {
      Name: 'Demandes',
      Type: 'ConnectedDataSourceInfo',
      ApiId: 'shared_sharepointonline',
      TableName: 'requests',
      DataEntityMetadataJson: {
        requests: JSON.stringify({
          schema: {
            items: {
              required: ['Title'],
              properties: {
                ID: { type: 'integer', 'x-ms-keyType': 'primary' },
                Title: { title: 'Objet', type: 'string' },
                Service: { type: 'string', FromBaseType: false },
                ...(!previous && {
                  DateDemande: {
                    title: 'Date de demande',
                    FromBaseType: false,
                    type: 'string',
                    format: 'date-time',
                  },
                }),
                Traitee: { title: 'Traitée', FromBaseType: false, type: 'boolean' },
              },
            },
          },
        }),
      },
    },
    {
      Name: 'Clients',
      LogicalName: 'account',
      Type: 'NativeCDSDataSourceInfo',
      TableDefinition: JSON.stringify({
        EntityMetadata: JSON.stringify({
          PrimaryIdAttribute: 'accountid',
          Attributes: [
            { LogicalName: 'accountid', IsCustomAttribute: false, AttributeType: 'Uniqueidentifier' },
            { LogicalName: 'name', IsCustomAttribute: false, AttributeType: 'String' },
            { LogicalName: 'pfa_referent', IsCustomAttribute: true, AttributeType: 'Lookup' },
            {
              LogicalName: 'pfa_reference',
              IsCustomAttribute: true,
              AttributeType: previous ? 'Integer' : 'String',
            },
            { LogicalName: 'pfa_service', IsCustomAttribute: true, AttributeType: 'String' },
          ],
          ManyToOneRelationships: [
            { ReferencingAttribute: 'pfa_referent', ReferencedEntity: 'contact' },
          ],
        }),
      }),
      NativeCDSDataSourceInfoNameMapping: {
        accountid: 'ID client',
        name: 'Nom',
        pfa_referent: 'Contact principal',
        pfa_reference: 'Référence client',
        pfa_service: 'Service',
      },
    },
    {
      Name: 'Contacts',
      LogicalName: 'contact',
      Type: 'NativeCDSDataSourceInfo',
      Columns: [
        { Name: 'pfa_equipe', IsCustomAttribute: true, DisplayName: 'Équipe', Type: 'String' },
        { Name: 'pfa_disponible', IsCustomAttribute: true, DisplayName: 'Disponible', Type: 'Boolean' },
        { Name: 'contactid', DisplayName: 'ID contact', Type: 'Uniqueidentifier', IsPrimaryId: true },
        { Name: 'fullname', IsCustomAttribute: false, DisplayName: 'Nom complet', Type: 'String' },
        { Name: 'emailaddress1', IsCustomAttribute: false, DisplayName: 'E-mail', Type: 'String' },
      ],
    },
  ]
  return zipSync({
    'Properties.json': strToU8(JSON.stringify({ Name: 'Suivi des demandes' })),
    'References/DataSources.json': strToU8(JSON.stringify({ DataSources: sources })),
    'Src/App.pa.yaml': strToU8(`App:
  Properties:
    OnStart: =ClearCollect(colClients, Clients)
`),
    'Src/Demandes.pa.yaml': strToU8(`Screens:
  Accueil:
    Children:
      - ListeDemandes:
          Control: Gallery@2.15.0
          Properties:
            Items: =${previous ? 'Demandes' : 'Filter(Demandes, Traitee = false)'}
          Children:
            - ObjetDemande:
                Control: Label
                Properties:
                  Text: =ThisItem.Title
            - Button1:
                Control: Button
                Properties:
                  Fill: =If(App.Width < 600, Color.Navy, Color.RoyalBlue)
                  OnSelect: |-
                    =Patch(Demandes, ThisItem, { Traitee: true });
                    'Appliquer les remises'.Run(ThisItem.ID);
                    Navigate(FicheClient)
  FicheClient:
    Children:
      - ListeClients:
          Control: Gallery
          Properties:
            Items: =Clients
          Children:
            - ContactPrincipal:
                Control: Label
                Properties:
                  Text: =LookUp(Contacts, contactid = ThisItem.pfa_referent, fullname)
      - Retour:
          Control: Button
          Properties:
            Fill: =If(App.Width < 600, Color.Navy, Color.RoyalBlue)
            OnSelect: =Navigate(Accueil)
`),
  })
}
