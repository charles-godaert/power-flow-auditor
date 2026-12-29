import { expect, it } from 'vitest'
import type { Fields } from '../src/core/labels'
import { parallelReads } from '../src/core/parallel'

function read(
  table: string,
  params: Fields = { $top: 500 },
  apiId = 'shared_sharepointonline',
  operationId = 'GetItems',
) {
  return {
    type: 'OpenApiConnection',
    inputs: { host: { apiId, operationId }, parameters: { table, ...params } },
  }
}
const after = (name: string) => ({ runAfter: { [name]: ['Succeeded'] } })
const first = read('Interne')
const second = { ...read('Autre'), ...after('A') }
const compose = { type: 'Compose', inputs: 'texte' }
function review(group: Fields) {
  return parallelReads(group, new Map(Object.keys(group).map((key, i) => [key, 's' + i])))
}

it('regroupe les lectures distinctes en ordre de réussite sans exposer de noms ni de valeurs', () => {
  const third = read(
    '',
    { entityName: 'prive', $top: 1500 },
    'shared_commondataserviceforapps',
    'ListRecords',
  )
  const result = review({
    Confidentiel: { ...third, ...after('B') },
    B: second,
    A: { ...first, runAfter: {} },
  })
  expect(result).toHaveLength(1)
  expect(result[0]).toMatchObject({ kind: 'parallel', stepIds: ['s2', 's1', 's0'] })
  expect(JSON.stringify(result)).not.toMatch(/Interne|Confidentiel|prive/)
})

it('retient une lecture filtrée avec pagination élevée, pas une petite limite ni un identifiant unique', () => {
  const page = (params: Fields, minimumItemCount: number | string) =>
    review({
      A: {
        ...read('Demandes', params),
        runtimeConfiguration: { paginationPolicy: { minimumItemCount } },
      },
      B: second,
    })
  expect(page({ $filter: 'Actif eq true' }, '5000')).toHaveLength(1)
  expect(page({ $filter: 'Actif eq true', $top: 10 }, 5000)).toEqual([])
  expect(page({ $filter: 'ID eq 42' }, 5000)).toEqual([])
  expect(page({}, 20)).toEqual([])
  const record = read(
    '',
    { entityName: 'accounts', $filter: 'accountid eq 00000000-0000-0000-0000-000000000001' },
    'shared_commondataserviceforapps',
    'ListRecords',
  )
  expect(
    review({
      A: { ...record, runtimeConfiguration: { paginationPolicy: { minimumItemCount: 5000 } } },
      B: second,
    }),
  ).toEqual([])
})

it('ignore les opérations légères, les écritures, les doublons et les dépendances dynamiques', () => {
  for (const action of [
    compose,
    { type: 'SetVariable' },
    { type: 'Http', inputs: { method: 'GET' } },
    read('Autre', {}, 'shared_sharepointonline', 'GetItem'),
    read('Autre', {}, 'shared_sharepointonline', 'CreateItem'),
    read('Autre', {}, 'shared_inconnu'),
    read('Interne'),
    read('Autre', {}),
    read('Autre', { $top: '499' }),
    read('Autre', { $top: '1' }),
    read('Autre', { filterQuery: 'Actif eq true' }),
    read('Autre', { $top: "@variables('taille')" }),
    read('Autre', { $top: 500, extra: { values: ["@body('A')"] } }),
    read('Autre', { $top: 500, dataset: "site-@{outputs('A')}" }),
    { ...read('Autre'), conditions: [{ expression: '@true' }] },
  ]) {
    expect(review({ A: first, B: { ...action, ...after('A') } })).toEqual([])
  }
})

it('ne franchit pas une étape intermédiaire et conserve deux séquences distinctes', () => {
  const middle = { ...compose, ...after('B') }
  const end = { ...read('Suite'), ...after('C') }
  expect(review({ B: first, C: middle, D: end })).toEqual([])
  const result = review({ A: first, B: second, C: middle, D: end, E: { ...read('Fin'), ...after('D') } })
  expect(result.map((r) => r.stepIds)).toEqual([
    ['s0', 's1'],
    ['s3', 's4'],
  ])
})

it('écarte les blocs déjà parallèles, les branches, les échecs et les dépendances ambiguës', () => {
  const chain = { A: first, B: second }
  for (const group of [
    { A: first, B: read('Autre') },
    { ...chain, C: { ...compose, ...after('A') } },
    { ...chain, C: { ...compose, runAfter: { B: ['Failed'] } } },
    { ...chain, C: { ...compose, runAfter: { A: ['Succeeded'], B: ['Succeeded'] } } },
    { ...chain, A: { ...first, ...after('B') } },
    { ...chain, A: { ...first, ...after('Inconnue') } },
    { ...chain, A: { ...first, runAfter: [] } },
    { ...chain, B: { ...second, runAfter: { A: ['Succeeded', 'Skipped'] } } },
  ])
    expect(review(group)).toEqual([])
})

it('ne confond pas une lecture Dataverse par identifiant avec une lecture volumineuse', () => {
  const record = read(
    '',
    { entityName: 'opportunities', $filter: 'opportunityid eq 00000000-0000-0000-0000-000000000001' },
    'shared_commondataserviceforapps',
    'ListRecords',
  )
  expect(
    review({
      A: { ...record, runtimeConfiguration: { paginationPolicy: { minimumItemCount: 1000 } } },
      B: second,
    }),
  ).toEqual([])
})
