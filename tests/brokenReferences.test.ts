import { strToU8, zipSync } from 'fflate'
import { expect, it } from 'vitest'
import { brokenReferences } from '../src/core/brokenReferences'
import { explore } from '../src/core/explore'
import { importSolution } from '../src/core/importer'

function inspect(bytes: Uint8Array, filename: string) {
  const revisions = {}
  const audit = importSolution(bytes, filename, revisions)
  const issues = brokenReferences({ audit, filename, revisions }, explore(audit))
  return { issues, audit }
}

function flow(actions: object, displayName = 'Commandes') {
  return strToU8(JSON.stringify({ displayName, triggers: { Début: { type: 'Request' } }, actions }))
}

it('regroupe les références absentes de la même étape sans pénaliser une seconde fois le flux', () => {
  const make = (inputs: unknown) =>
    inspect(
      flow({
        Préparer: { type: 'Compose', inputs, runAfter: { Ancienne: ['Succeeded'] } },
        Lire: { type: 'Compose' },
      }),
      'test.json',
    )
  const { audit, issues } = make([
    "@outputs('Ancienne')",
    "Objet @{concat(body('Ancienne'), actions('Autre')?['status'])}",
    "@result('Autre')",
    "@outputs('Lire')",
  ])
  expect(issues.map((i) => i.name)).toEqual([
    'Étape introuvable · Ancienne',
    'Étape introuvable · Autre',
  ])
  expect(issues[0].target).toEqual({ scope: 'flows', id: 'flow-1', stepId: 's2' })
  expect(JSON.stringify(audit)).not.toMatch(/Ancienne|Autre/)
  expect(audit.flows[0].score).toBe(make(["@outputs('Lire')"]).audit.flows[0].score)
})

it('ignore les textes, les appels dynamiques, les entrées masquées et les références valides', () => {
  const result = inspect(
    flow({
      Boucle: {
        type: 'Foreach',
        foreach: "@outputs('Lire')?['body/value']",
        actions: {
          Copier: {
            type: 'Compose',
            inputs: [
              "@items('Boucle')",
              "@outputs(variables('Variable'))",
              "@concat('outputs(''TRES_PRIVE'')', body('Lire'))",
              "Documentation @@{outputs('Exemple')} et texte @{outputs('Lire')} body('Suite')",
              "@outputs('https://exemple.invalid/')",
              "@outputs('Bearer TRES_PRIVE')",
            ],
          },
        },
      },
      Lire: { type: 'Compose' },
    }),
    'test.json',
  )
  expect(result.issues).toEqual([])
  expect(JSON.stringify(result)).not.toMatch(/TRES_PRIVE|exemple\.invalid/)
})

it('signale une cible de navigation absente, pas les contrôles ni les destinations dynamiques', () => {
  const { issues } = inspect(
    strToU8(`Screens:
  Départ:
    Children:
      - VersFiche:
          Control: Button
          Properties:
            OnSelect: |-
              =Navigate('Fiche client', ScreenTransition.None); Navigate('Fiche client');
              Navigate(Choix); Navigate(VersFiche); Navigate(Fin);
              Navigate(If(true, Fin, Départ)); Navigate(ThisItem.Cible);
              Notify("Navigate(Fantôme)"); /* Navigate(Inexistant) */
  Fin:
    Properties:
      OnVisible: =Set(Choix, Départ)`),
    'App.pa.yaml',
  )
  expect(issues).toHaveLength(1)
  expect(issues[0].name).toContain('Fiche client')
  expect(issues[0].detail).toContain('tous les écrans')
  expect(issues[0].target).toEqual({
    scope: 'apps',
    id: 'app-1',
    location: { page: 'Départ', control: 'VersFiche', property: 'OnSelect' },
  })
})

it('conserve les emplacements des appels absents ou ambigus et déduplique chaque propriété', () => {
  const { issues } = inspect(
    zipSync({
      'Workflows/A.json': flow({
        Appeler: { type: 'Workflow', inputs: { host: { workflowReferenceName: 'Enfant' } } },
      }),
      'Workflows/B.json': flow({}),
      'Workflows/C.json': flow({}, 'Présent'),
      'Src/App.pa.yaml': strToU8(`Screens:
  Accueil:
    Properties:
      OnVisible: =Commandes.Run(); Commandes.Run(); Présent.Run()
      OnHidden: =Commandes.Run()`),
    }),
    'test.zip',
  )
  expect(issues).toHaveLength(3)
  expect(issues.filter((i) => i.name.includes('ambigu'))).toHaveLength(2)
  expect(issues.find((i) => i.name.includes('Enfant'))?.target).toEqual({
    scope: 'flows',
    id: 'flow-1',
    stepId: 's2',
  })
})

it('reconnaît les autres variables de UpdateContext, sans confondre les clés imbriquées', () => {
  const { issues } = inspect(
    strToU8(`Screens:
  Départ:
    Properties:
      OnVisible: |-
        =UpdateContext({Dossier: {Inconnue: true}, Suivante: Départ}); Navigate(Suivante); Navigate(Inconnue)`),
    'App.pa.yaml',
  )
  expect(issues.map((issue) => issue.name)).toEqual(['Cible de navigation introuvable · Inconnue'])
})
