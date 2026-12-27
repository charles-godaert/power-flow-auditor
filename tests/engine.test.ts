import { describe, expect, it } from 'vitest'
import { analyzeFlow, penalties, rules, safeLabel } from '../src/core/engine'

const triggers = { Manuel: { type: 'Request' } }
const compose = { type: 'Compose', inputs: '@triggerBody()' }
const http = { type: 'Http', inputs: { method: 'GET', uri: 'https://example.test/items' } }
const list = {
  type: 'OpenApiConnection',
  inputs: {
    host: {
      apiId: '/providers/Microsoft.PowerApps/apis/shared_sharepointonline',
      operationId: 'GetItems',
    },
    parameters: { table: 'Dossiers' },
  },
}
const parse = (input: unknown) => analyzeFlow(input, 'Suivi commercial', 'flow1')
const analyze = (actions: object) => parse({ triggers, actions })!
const codes = (actions: object) => analyze(actions).findings.map((f) => f.rule)

describe('Formats et limites', () => {
  it('lit les enveloppes d’export et privilégie le nom affiché', () => {
    const definition = { triggers, actions: { Préparer_le_dossier: compose } }
    const flow = parse({
      clientdata: JSON.stringify({
        properties: {
          displayName: 'Ouverture de dossier',
          definition: JSON.stringify(definition),
        },
      }),
    })
    expect(flow).toMatchObject({ name: 'Ouverture de dossier', id: 'flow1', score: 100, findings: [] })
    expect(flow?.steps[0]?.trigger).toBe(true)
    expect(parse(JSON.stringify(definition))?.name).toBe('Suivi commercial')
    expect(
      parse({ name: '00000000-0000-0000-0000-000000000001', properties: { definition } })?.name,
    ).toBe('Suivi commercial')
  })

  it('ne traite pas les métadonnées ni les structures invalides comme des flux', () => {
    for (const data of [
      null,
      '{}',
      '{',
      { actions: {} },
      { triggers, actions: [] },
      { triggers, actions: { missing: {} } },
      { triggers, actions: { invalid: { type: 'Scope', actions: 'x' } } },
    ])
      expect(parse(data)).toBeNull()
    expect(codes({})).toEqual(['REL-05'])
  })

  it('borne la profondeur et le nombre d’étapes', () => {
    let actions: object = { Préparer_dossier: compose }
    for (let n = 0; n < 36; n++) actions = { Ensemble: { type: 'Scope', actions } }
    expect(parse({ triggers, actions })).toBeNull()
    const many = Object.fromEntries(Array.from({ length: 2000 }, (_, i) => ['Calcul_' + i, compose]))
    expect(parse({ triggers, actions: many })).toBeNull()
  })
})

describe('Dépendances et branches', () => {
  it('résout les prédécesseurs même si les étapes ne sont pas ordonnées', () => {
    const flow = analyze({
      Alerter: { ...compose, runAfter: { Tenter: ['Failed', 'TimedOut'] } },
      Tenter: { type: 'Scope', actions: { Récupérer_les_dossiers: http } },
    })
    const parent = flow.steps.find((step) => step.name === 'Tenter')!
    expect(flow.steps[1]?.after).toEqual([{ id: parent.id, statuses: ['Failed', 'TimedOut'] }])
    expect(flow.steps.at(-1)?.parentId).toBe(parent.id)
    expect(flow.score).toBe(100)
  })

  it('distingue les dépendances des branches conditionnelles et les cas du commutateur', () => {
    const flow = analyze({
      Est_valide: {
        type: 'If',
        actions: {
          Charger: http,
          Alerter: { ...compose, runAfter: { Charger: ['Failed'] } },
        },
        else: { actions: { Charger: http } },
      },
      Choisir_client: {
        type: 'Switch',
        cases: {
          Client_A: { case: 'valeur-confidentielle', actions: { Enregistrer: compose } },
          Client_B: { actions: { Enregistrer: compose } },
        },
        default: { actions: { Rejeter: compose } },
      },
    })
    expect(flow.findings).toMatchObject([{ rule: 'REL-01', path: 'Est_valide › Si non › Charger' }])
    expect(flow.steps.map((s) => s.branch).filter(Boolean)).toEqual([
      'Si oui',
      'Si oui',
      'Si non',
      'Cas 1',
      'Cas 2',
      'Par défaut',
    ])
    expect(new Set(flow.steps.map((s) => s.id)).size).toBe(flow.steps.length)
    expect(JSON.stringify(flow)).not.toContain('valeur-confidentielle')
  })

  it('repère les dépendances invalides et les nouvelles tentatives désactivées', () => {
    const flow = analyze({
      Collecter: {
        ...http,
        runAfter: { Inconnue: ['Succeeded'] },
        inputs: { ...http.inputs, retryPolicy: { type: 'none' } },
      },
      Continuer: { ...compose, runAfter: { Collecter: ['Succeeded'] } },
      Archiver: { ...compose, runAfter: { Continuer: ['invalide'] } },
    })
    expect(flow.findings.map((f) => f.rule).sort()).toEqual(['REL-01', 'REL-02', 'REL-02', 'REL-03'])
  })
})

describe('Sécurité des constats', () => {
  it('contrôle aussi les paramètres dans l’enveloppe sans divulguer leur valeur', () => {
    const flow = parse({
      properties: {
        parameters: { ClefApi: { type: 'SecureString', value: 'valeur-confidentielle' } },
        definition: { triggers, actions: { Charger: compose } },
      },
    })!
    expect(flow.findings).toMatchObject([{ rule: 'SEC-01', path: 'Suivi commercial' }])
    expect(JSON.stringify(flow)).not.toContain('valeur-confidentielle')
  })

  it('ne renvoie pas les entrées, secrets ou adresses dans les résultats', () => {
    const value = 'valeur_de_test_locale'
    const flow = parse({
      parameters: { Paramètre: { type: 'SecureString', defaultValue: value } },
      triggers,
      actions: {
        Envoyer: {
          type: 'Http',
          inputs: {
            headers: { 'X-Api-Key': value },
            uri: 'http://example.test/?sig=' + value,
            body: { to: 'recipient@example.test', content: 'contenu-test' },
          },
        },
        Définir_le_jeton: {
          type: 'InitializeVariable',
          inputs: { variables: [{ name: 'apiToken', value }] },
        },
      },
    })!
    const output = JSON.stringify(flow)
    for (const hidden of [value, 'example.test', 'contenu-test']) expect(output).not.toContain(hidden)
    expect(
      flow.findings
        .filter((f) => f.category === 'security')
        .map((f) => f.rule)
        .sort(),
    ).toEqual(['SEC-01', 'SEC-01', 'SEC-01', 'SEC-02', 'SEC-03'])
    expect(flow.scores.security).toBe(0)
  })

  it('ignore les paramètres, expressions dynamiques et valeurs déjà masquées', () => {
    const flow = parse({
      parameters: { ClientSecret: { type: 'SecureString' } },
      triggers: {
        Manuel: {
          type: 'Request',
          inputs: {
            schema: { type: 'object', properties: { password: { type: 'string' } } },
          },
        },
      },
      actions: {
        Appeler: {
          type: 'Http',
          inputs: {
            headers: {
              Authorization: "Bearer @{parameters('Secret')}",
              'X-Api-Key': "@outputs('Lire_coffre')",
            },
            authentication: { password: '******' },
          },
        },
      },
    })!
    expect(flow.scores.security).toBe(100)
  })

  it('nettoie les libellés, y compris les noms de fichier', () => {
    expect(safeLabel('  Suivi\n  commercial\u202e ')).toBe('Suivi commercial')
    for (const name of ['test@example.org', 'https://example.test', 'api_key=local', 'x'.repeat(1000)])
      expect(safeLabel(name)).toBe('[masqué]')
  })
})

describe('Qualité et performance', () => {
  it('reconnaît GetItem en boucle et respecte les limites d’une boucle Jusqu’à', () => {
    const flow = analyze({
      Vérifier_le_solde: {
        type: 'Until',
        limit: { count: 10 },
        actions: {
          Lire_le_tarif: { type: 'OpenApiConnection', inputs: { host: { operationId: 'GetItem' } } },
        },
      },
    })
    expect(flow.findings.map((f) => f.rule)).toEqual(['REL-01', 'PER-02'])
  })

  it('compare les requêtes indépendamment de l’ordre des paramètres', () => {
    const actions = {
      Lire: { ...list, inputs: { ...list.inputs, parameters: { table: 'Dossiers', $top: 10 } } },
      Relire: { ...list, inputs: { ...list.inputs, parameters: { $top: 10, table: 'Dossiers' } } },
      Envoyer: { type: 'Http', inputs: { ...http.inputs, method: 'POST' } },
      Renvoyer: { type: 'Http', inputs: { ...http.inputs, method: 'POST' } },
    }
    expect(analyze(actions).findings.filter((f) => f.category === 'performance')).toMatchObject([
      { rule: 'PER-04', path: 'Relire' },
    ])
  })

  it('distingue un flux volumineux d’un dépassement des limites d’import', () => {
    const actions = Object.fromEntries(
      Array.from({ length: 51 }, (_, i) => ['Calculer_la_marge_' + i, compose]),
    )
    expect(codes(actions)).toEqual(['QUA-03'])
  })

  it('distingue requêtes invariantes, doublons et lectures filtrées selon l’élément courant', () => {
    const flow = analyze({
      Traiter_les_dossiers: {
        type: 'Foreach',
        foreach: '@triggerBody()',
        actions: {
          Charger_les_clients: list,
          Recharger_les_clients: list,
          Charger_le_dossier: {
            ...list,
            inputs: { ...list.inputs, parameters: { $filter: "id eq @{item()?['id']}" } },
          },
          Vérifier_chaque_ligne: { type: 'Until', actions: { Calculer: compose } },
        },
      },
    })
    expect(flow.steps[2]).toMatchObject({ connector: 'sharepointonline', operation: 'GetItems' })
    expect(
      flow.findings
        .filter((f) => f.category === 'performance')
        .map((f) => f.rule)
        .sort(),
    ).toEqual(['PER-01', 'PER-02', 'PER-02', 'PER-03', 'PER-03', 'PER-04'])
    expect(flow.findings.some((f) => f.rule === 'REL-04')).toBe(true)
    expect(
      flow.findings.some((f) => f.path.endsWith('Charger_le_dossier') && f.category === 'performance'),
    ).toBe(false)
  })
  it('pénalise par axe et calcule le score global sur quatre axes de poids égaux', () => {
    const flow = analyze({ Compose_2: compose, Étendue: { type: 'Scope', actions: {} } })
    expect(flow.findings.map((f) => f.rule)).toEqual(['QUA-01', 'QUA-01', 'QUA-02'])
    expect(flow.scores.quality).toBe(100 - penalties.info * 2 - penalties.warning)
    expect(flow.score).toBe(94)
    for (const finding of flow.findings) expect(finding).toMatchObject(rules[finding.rule]!)
  })
})
