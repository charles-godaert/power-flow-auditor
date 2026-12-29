import { describe, expect, it } from 'vitest'
import { analyzeFlow } from '../src/core/engine'

const analyze = (actions: object) =>
  analyzeFlow({ triggers: { Départ: { type: 'Request' } }, actions }, 'Essai', 'flow')!
const advice = (actions: object) => analyze(actions).optimizations ?? []
const after = (name: string) => ({ runAfter: { [name]: ['Succeeded'] } })
const connection = (
  operationId: string,
  parameters: object,
  apiId = 'shared_commondataserviceforapps',
) => ({
  type: 'OpenApiConnection',
  inputs: { host: { apiId, operationId }, parameters },
})
const list = (params = {}) => connection('ListRecords', { entityName: 'tablePrivee', ...params })
const site = 'https://prive.invalid'
const sp = (operation: string, params = {}) =>
  connection(operation, { dataset: site, table: 'Dossiers', ...params }, 'shared_sharepointonline')
const from = "@body('Lecture')?['value']"
const select = {
  type: 'Select',
  inputs: { from, select: { nom: "@item()?['champPrive']" } },
  ...after('Lecture'),
}
const filter = {
  type: 'Query',
  inputs: { from, where: "@equals(item()?['statut'], 'prive')" },
  ...after('Lecture'),
}
const loop = (actions: object) => ({ type: 'Foreach', foreach: from, actions })
const append = {
  type: 'AppendToArrayVariable',
  inputs: { name: 'resultats', value: { numero: "@items('Boucle')?['numero']" } },
}

describe('Limiter les lectures de données', () => {
  it('repère une projection réduite sans publier les noms ou appliquer de pénalité supplémentaire', () => {
    const current = analyze({ Lecture: list(), Projection: select })
    const limited = analyze({ Lecture: list({ $select: 'champPrive' }), Projection: select })
    expect(current.optimizations).toMatchObject([{ kind: 'columns', stepIds: ['s2', 's3'] }])
    expect(JSON.stringify(current.optimizations)).not.toMatch(/tablePrivee|champPrive/)
    expect(limited.optimizations).toBeUndefined()
    expect(current.scores).toEqual(limited.scores)
    expect(current.findings.filter((f) => f.rule === 'PER-03')).toHaveLength(1)
  })

  it('compare les colonnes demandées aux champs lus dans une boucle ou sur une ligne', () => {
    const wide = list({ $select: 'numero,statut,objet,date,ville' })
    const read = advice({
      Lecture: wide,
      Boucle: loop({ Formater: { type: 'Compose', inputs: "@item()?['numero']" } }),
    })
    expect(read.map((r) => r.kind)).toEqual(['columns'])
    const row = connection('GetItem', { entityName: 'Commandes', recordId: 1 })
    expect(
      advice({
        Lecture: row,
        Lire: { type: 'Compose', inputs: "@outputs('Lecture')?['body/numero']" },
      })[0].kind,
    ).toBe('columns')
    expect(advice({ Lecture: sp('GetItems'), Projection: select })[0].recommendation).toContain(
      'vue SharePoint',
    )
  })

  it('ignore les vues, sélections dynamiques, colonnes presque toutes utiles et usages opaques', () => {
    for (const Lecture of [
      list({ fetchXml: '<fetch/>' }),
      list({ $select: "@variables('choix')" }),
      list({ $select: 'champPrive,cle' }),
      sp('GetItems', { view: 'Vue' }),
      connection('ListRecords', { entityName: 'Clients' }, 'faux_dataverse'),
    ])
      expect(advice({ Lecture, Projection: select })).toEqual([])
    expect(
      advice({ Lecture: list(), Projection: select, Autre: { type: 'Compose', inputs: from } }),
    ).toEqual([])
    expect(
      advice({
        Lecture: list(),
        Boucle: loop({ Lire: { type: 'Compose', inputs: ["@item()?['numero']", '@item()'] } }),
      }),
    ).toEqual([])
  })

  it('suit la liste filtrée localement y compris si le JSON est en ordre inverse', () => {
    const result = advice({
      Filtrer: { ...filter, inputs: { ...filter.inputs, from: "@outputs('Lecture')?['body/value']" } },
      Lecture: sp('GetItems'),
    })
    expect(result).toMatchObject([{ kind: 'filter', stepIds: ['s3', 's2'] }])
    expect(JSON.stringify(result)).not.toMatch(/prive|Dossiers|statut/)
  })

  it('écarte les filtres locaux sur une liste déjà limitée, partagée ou calculée', () => {
    for (const Lecture of [list({ $top: 2 }), list({ $filter: 'actif eq true' }), { type: 'Compose' }])
      expect(advice({ Lecture, Filtrer: filter })).toEqual([])
    expect(advice({ Lecture: list(), Filtrer: filter, Projection: select })).toEqual([])
    expect(
      advice({
        Lecture: list(),
        Filtrer: { ...filter, inputs: { from, where: '@equals(length(item()), 0)' } },
      }),
    ).toEqual([])
  })
})

describe('Projections et écritures', () => {
  const initialize = (value: string[]) => ({
    type: 'InitializeVariable',
    inputs: { variables: [{ name: 'resultats', type: 'array', value }] },
  })
  const project = loop({ Ajouter: append })
  it('propose Sélectionner pour une seule projection sans autre effet', () => {
    const result = advice({
      Lecture: list({ $select: 'numero' }),
      Init: initialize([]),
      Boucle: project,
    })
    expect(result).toMatchObject([{ kind: 'loop', stepIds: ['s4', 's5'] }])
    expect(result[0].recommendation).toContain('Sélectionner')
  })
  it('ne remplace pas une accumulation, un effet annexe ou une boucle dont le résultat est utilisé', () => {
    const dynamic = { ...append, inputs: { ...append.inputs, value: "@variables('resultats')" } }
    for (const actions of [
      { Init: initialize(['initial']), Boucle: project },
      { Boucle: project, Suite: append },
      { Boucle: loop({ Ajouter: append, Écrire: sp('PostItem') }) },
      { Boucle: loop({ Ajouter: dynamic }) },
      { Boucle: project, Lire: { type: 'Compose', inputs: "@result('Boucle')" } },
    ])
      expect(advice(actions)).toEqual([])
  })

  const create = connection('CreateRecord', { entityName: 'Commandes', 'item/nom': 'prive' })
  const first = sp('PatchItem', { id: 1 })
  const second = { ...sp('PatchItem', { id: 2 }), ...after('A') }
  it('regroupe les chaînes indépendantes selon runAfter avec les précautions du connecteur', () => {
    const group = advice({ C: { ...create, ...after('B') }, B: { ...create, ...after('A') }, A: create })
    expect(group).toMatchObject([{ kind: 'batch', stepIds: ['s4', 's3', 's2'] }])
    expect(group[0].recommendation).toContain('Dataverse')
    const pair = advice({ A: first, B: second })
    expect(pair[0].recommendation).toContain('SharePoint')
    expect(JSON.stringify([group, pair])).not.toMatch(/prive|Dossiers|Commandes/)
  })
  it('exclut les dépendances, sites distincts, mêmes lignes, branches et échecs', () => {
    for (const B of [
      { ...sp('PatchItem', { id: 2, 'item/valeur': "@body('A')?['Numero']" }), ...after('A') },
      { ...sp('PatchItem', { id: 2, dataset: site + '/autre' }), ...after('A') },
      { ...first, ...after('A') },
      { ...sp('PatchItem', { id: "@triggerBody()?['id']" }), ...after('A') },
      { ...second, runAfter: { A: ['Failed'] } },
      { ...second, runAfter: { A: ['Succeeded'], Absent: ['Succeeded'] } },
      create,
    ])
      expect(advice({ A: first, B })).toEqual([])
    expect(advice({ A: first, B: second, C: { type: 'Compose', ...after('A') } })).toEqual([])
  })
})

it('ne déplace pas un filtre sur une variable ni une projection portant sur un autre tableau', () => {
  const where = "@equals(item()?['prix'], variables('seuil'))"
  expect(
    advice({
      Lecture: list(),
      Fixer: { type: 'SetVariable', inputs: { name: 'seuil', value: 42 }, ...after('Lecture') },
      Filtrer: { ...filter, inputs: { from, where }, ...after('Fixer') },
    }),
  ).toEqual([])
  const autre = {
    type: 'Select',
    inputs: { from: "@variables('autres')", select: { nom: "@item()?['Nom']" } },
  }
  expect(advice({ Lecture: list(), Boucle: loop({ Autre: autre }) })).toEqual([])
})

it('ne groupe pas des écritures dont la référence comporte une apostrophe ou un changement de casse', () => {
  for (const [name, ref] of [
    ["A'B", "A''B"],
    ['Test', 'test'],
  ]) {
    const write = sp('PatchItem', { id: 1 })
    const update = sp('PatchItem', { id: 2, 'item/valeur': "@body('" + ref + "')?['numero']" })
    expect(advice({ [name]: write, Autre: { ...update, ...after(name) } })).toEqual([])
  }
})

it('ne remonte pas un filtre au-delà du plafond de pagination de la lecture', () => {
  const Lecture = { ...list(), runtimeConfiguration: { paginationPolicy: { minimumItemCount: 500 } } }
  expect(advice({ Lecture, Filtrer: filter })).toEqual([])
})

it('ne rapproche pas des écritures de connexions différentes', () => {
  function write(connection: string, id: number) {
    const row = sp('PatchItem', { id })
    return { ...row, inputs: { ...row.inputs, host: { ...row.inputs.host, connection } } }
  }
  expect(advice({ A: write('Nord', 1), B: { ...write('Sud', 2), ...after('A') } })).toEqual([])
})

it('un élément entier ou une référence non résolue invalide la réduction des champs', () => {
  for (const whole of ['@item ()', "@items ( 'Boucle' )", "@item ()?['autre']"]) {
    expect(
      advice({
        Lecture: list(),
        Boucle: loop({ Lire: { type: 'Compose', inputs: ["@item()?['id']", whole] } }),
      }),
    ).toEqual([])
  }
  expect(advice({ Lecture: list(), Projection: { ...select, ...after('Inconnue') } })).toEqual([])
})
