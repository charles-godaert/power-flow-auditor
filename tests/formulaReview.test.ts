import { strToU8, zipSync } from 'fflate'
import { expect, it } from 'vitest'
import { formulaReview } from '../src/core/formulaReview'
import { importSolution } from '../src/core/importer'
import { compare } from '../src/core/compare'
import { explore } from '../src/core/explore'
import { functionalGuide, insights } from '../src/core/insights'

const json = (value: unknown) => strToU8(JSON.stringify(value))
function app(...formulas: string[]) {
  return zipSync({
    'Src/Accueil.pa.yaml': json({
      Screens: {
        Accueil: {
          Children: formulas.map((formula, index) => ({
            ['Carte' + index]: {
              Control: 'Label',
              Properties: { Text: '=' + formula },
            },
          })),
        },
      },
    }),
    'References/DataSources.json': json({
      DataSources: [
        { Name: 'Demandes', ApiId: 'shared_sharepointonline', Columns: ['ID', 'Objet', 'Actif'] },
        { Name: 'Clients', ApiId: 'shared_commondataservice', Columns: ['Nom', 'Age'] },
        { Name: 'locale', Type: 'CollectionDataSourceInfo' },
      ],
    }),
  })
}
function snapshot(...formulas: string[]) {
  const revisions = {}
  const audit = importSolution(app(...formulas), 'test.msapp', revisions)
  return { audit, revisions }
}

it('regroupe les calculs malgré le formatage et distingue les littéraux masqués', () => {
  const data = snapshot(
    'If(Actif, "privé", "autre")',
    'If( Actif,/* note */ "privé", "autre" )',
    'If(Actif, "différent", "autre")',
    'If(Actif, "privé ", "autre")',
    'If(ThisItem.Actif, "oui", "non")',
    'If(ThisItem.Actif, "oui", "non")',
    'Parent.Width',
    'Parent.Width',
    'true',
    'true',
  )
  const { duplicates } = formulaReview(data)
  expect(duplicates).toHaveLength(2)
  expect(duplicates[0].name).toContain('Formule nommée · Texte calculé')
  expect(duplicates[0].detail).toContain('App.Formulas')
  expect(duplicates[0].occurrences).toHaveLength(2)
  expect(duplicates[0].occurrences[1].target).toEqual({
    scope: 'apps',
    id: 'app-1',
    location: { page: 'Accueil', control: 'Carte1', property: 'Text' },
  })
  expect(duplicates[1].name).toContain('Composant')
  expect(JSON.stringify([data, duplicates])).not.toMatch(/privé|différent/)
  const explorer = explore(data.audit)
  const guide = functionalGuide(data, explorer, insights(data, explorer), [])
  expect(guide).toContain('App.Formulas')
  expect(guide).not.toMatch(/If\(|privé|différent/)
})

it('oriente les actions répétées du format historique vers un composant', () => {
  const revisions = {}
  const bytes = zipSync({
    'Controls/1.json': json({
      TopParent: {
        Name: 'Accueil',
        Type: 'Screen',
        Children: ['Ouvrir', 'Voir'].map((Name) => ({
          Name,
          Type: 'Button',
          Rules: [{ Property: 'OnSelect', InvariantScript: 'Navigate(Accueil)' }],
        })),
      },
    }),
  })
  const audit = importSolution(bytes, 'test.msapp', revisions)
  const { duplicates } = formulaReview({ audit, revisions })
  expect(duplicates[0].name).toContain('Composant')
  expect(duplicates[0].preview).toBe('Navigate(Accueil)')
})

it('isole les applications, écarte les expressions sensibles et conserve les différences', () => {
  const revisions = {}
  const expression = 'Lower(User().Email)'
  const apps = zipSync({ 'CanvasApps/A.msapp': app(expression), 'CanvasApps/B.msapp': app(expression) })
  const audit = importSolution(apps, 'test.zip', revisions)
  expect(formulaReview({ audit, revisions }).duplicates).toEqual([])
  const sensitive = 'If(Actif, "token=abc123", "")'
  expect(formulaReview(snapshot(sensitive, sensitive)).duplicates).toEqual([])
  expect(compare(snapshot('If(x,1,2)'), snapshot('If(x, 1, 2)'))).toHaveLength(1)
})

it('distingue les connecteurs et propose des vérifications pour les fonctions non délégables', () => {
  const data = snapshot(
    'Distinct(Filter([@Demandes], Actif), Objet)',
    'ForAll(Clients, Nom)',
    'CountRows(Demandes)',
    'Search(Demandes, "masqué", Objet)',
    'ClearCollect(cache, Clients)',
    'Last(Clients)',
    'FirstN(Demandes, 5)',
  )
  const { delegation } = formulaReview(data)
  expect(delegation.map((r) => r.name)).toEqual([
    'Distinct · Demandes (SharePoint)',
    'ForAll · Clients (Dataverse)',
    'CountRows · Demandes (SharePoint)',
    'Search · Demandes (SharePoint)',
    'ClearCollect · Clients (Dataverse)',
    'Last · Clients (Dataverse)',
    'FirstN · Demandes (SharePoint)',
  ])
  expect(delegation[0].target).toMatchObject({ scope: 'apps', location: { control: 'Carte0' } })
  expect(data.audit.apps?.[0].findings.map((f) => f.rule)).toEqual(['APP-02'])
  expect(JSON.stringify(data.audit)).not.toMatch(/Distinct|masqué|delegation/)
})

it('limite les alertes sur les prédicats aux colonnes identifiées et aux opérateurs concernés', () => {
  const { delegation } = formulaReview(
    snapshot(
      'Filter(Demandes, Lower(Objet) = "x")',
      'Filter(Demandes, ID > 12)',
      'LookUp(Demandes, IsBlank(Objet))',
      'Filter(Demandes, !Actif)',
      'Filter(Demandes, "x" in Objet)',
      'Filter(Clients, Len(Nom) > 5)',
      'Filter(Clients, Trim(Nom) = Trim(Nom))',
    ),
  )
  expect(delegation.map((r) => r.name.split(' · ')[0])).toEqual([
    'Lower',
    'Comparaison sur ID',
    'IsBlank',
    'Not',
    'in',
    'Len',
    'Trim',
  ])
})

it('ignore les collections, noms ambigus, commentaires, constantes et opérations délégables', () => {
  const { delegation } = formulaReview(
    snapshot(
      'CountRows(Clients)',
      'Search(Clients, "x", Nom)',
      'Filter(Clients, Lower(Nom) = "abc")',
      'Filter(Demandes, ID = 3)',
      'Filter(Demandes, StartsWith(Objet, "abc"))',
      'Filter(Demandes, Objet = Lower(Saisie.Text))',
      'Filter(Demandes, IsBlank(variableLocale))',
      'LookUp(Demandes, Actif, Lower(Objet))',
      'Distinct(locale, Nom)',
      'ForAll(Inconnue, Nom)',
      'Distinct(Demandes.Selection, Objet)',
      'Outil.Search(Demandes, "x", Objet)',
      '"CountRows(Demandes)" /* Last(Clients) */',
    ),
  )
  expect(delegation).toEqual([])
})

it('masque les chaînes imbriquées dans une interpolation sans perdre les appels suivants', () => {
  const text = `$"Début {{texte}} {If(Actif, "NE_PAS_AFFICHER", $"suite {If(x, "PRIVE", "FIN")}")}" & Lower(User().Email)`
  const data = snapshot(text, text)
  const info = insights(data, explore(data.audit))
  expect(info.formulas[0].keywords).toContain('lower')
  expect(info.duplicates).toHaveLength(0)
  expect(JSON.stringify([data, info, compare(snapshot('true'), data)])).not.toMatch(
    /NE_PAS_AFFICHER|PRIVE|texte/i,
  )
})

it('propage les conditions de délégation à travers les groupes logiques sans changer de source', () => {
  const { delegation } = formulaReview(
    snapshot(
      'Filter(Demandes, And(Actif, Lower(Objet) = "x"))',
      'Filter(Demandes, (Lower(Objet) = "x"))',
      'Filter(Demandes, LookUp(Clients, Lower(Nom) = "x", Nom) = Objet)',
    ),
  )
  expect(delegation).toHaveLength(2)
  expect(delegation.every((row) => row.name.includes('Lower'))).toBe(true)
})
