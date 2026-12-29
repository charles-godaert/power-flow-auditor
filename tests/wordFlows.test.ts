import { strFromU8, unzipSync } from 'fflate'
import { expect, it } from 'vitest'
import { demoApp } from '../src/core/demo'
import { analyzeFlow } from '../src/core/engine'
import { explore } from '../src/core/explore'
import { importSolution } from '../src/core/importer'
import { insights } from '../src/core/insights'
import type { Audit } from '../src/core/model'
import { documentationWord } from '../src/core/word'
import { flowLayout } from '../src/core/wordDiagrams'

async function documentXml(audit: Audit) {
  const snapshot = { audit, revisions: {} }
  const explorer = explore(audit)
  const { file } = await documentationWord({
    snapshot,
    explorer,
    info: insights(snapshot, explorer),
    checked: [],
  })
  return strFromU8(unzipSync(new Uint8Array(await file.arrayBuffer()))['word/document.xml'])
}

const triggers = { Début: { type: 'Request' } }

it('sépare les champs lus et écrits par source dans une même action Word', async () => {
  function request(operationId: string, entityName: string, parameters = {}) {
    return {
      type: 'OpenApiConnection',
      inputs: {
        host: { apiId: 'shared_commondataserviceforapps', operationId },
        parameters: { entityName, recordId: '1', ...parameters },
      },
    }
  }
  const actions = {
    Client: request('GetItem', 'clients'),
    Commande: request('GetItem', 'commandes'),
    Renseigner: {
      ...request('UpdateRecord', 'commandes', {
        'item/description': "@concat(body('Client')?['nom'],body('Commande')?['reference'])",
      }),
      runAfter: { Client: ['Succeeded'], Commande: ['Succeeded'] },
    },
  }
  const flow = analyzeFlow({ triggers, actions }, 'Traitement', 'f1')!
  const body = await documentXml({ name: 'Test', flows: [flow], warnings: [] })
  const row = body.match(/<w:tr>[\s\S]*?<\/w:tr>/g)?.find((r) => r.includes('>Renseigner<'))
  expect(row).toContain('>Écriture · commandes · description<')
  expect(row).toContain('>Lecture · clients · nom<')
  expect(row).toContain('>Lecture · commandes · reference<')
  expect(body).not.toContain('@concat(')
})

it('nomme correctement l’écran du contrôle imbriqué dans la galerie de démonstration', async () => {
  const body = await documentXml(importSolution(demoApp(), 'app.msapp'))
  expect(body).toContain('Écran ou composant')
  expect(body).not.toContain('Élément parent')
  expect(body.match(/<w:tr>[\s\S]*?<\/w:tr>/g)?.find((r) => r.includes('>Button1<'))).toContain(
    '>Accueil<',
  )
})

function branches(c: string[], d: string[]) {
  const after = (names: string[]) => ({
    type: 'Compose',
    runAfter: Object.fromEntries(names.map((name) => [name, ['Succeeded']])),
  })
  const actions = { A: after([]), B: after([]), C: after(c), D: after(d) }
  return analyzeFlow({ triggers, actions }, 'Branches', 'f1')!
}

it('aligne les branches indépendantes sans renuméroter les étapes du rapport', () => {
  const flow = branches(['B'], ['A'])
  const { rows, numbered } = flowLayout(flow)
  expect(rows.map((row) => row.map(({ step }) => step.name))).toEqual([
    ['Début'],
    ['A', 'B'],
    ['D', 'C'],
  ])
  expect(flow.steps.map((s) => s.name)).toEqual(['Début', 'A', 'B', 'C', 'D'])
  expect(numbered.size).toBe(0)
})

it('remplace les flèches ambiguës de deux jonctions par les numéros des prérequis', () => {
  const { numbered } = flowLayout(branches(['A', 'B'], ['A', 'B']))
  expect([...numbered]).toEqual([2])
})
