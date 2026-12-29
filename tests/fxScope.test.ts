import { strToU8, zipSync } from 'fflate'
import { expect, it } from 'vitest'
import { explore } from '../src/core/explore'
import { importSolution } from '../src/core/importer'
import { insights } from '../src/core/insights'

const json = (v: unknown) => strToU8(JSON.stringify(v))
function inspect(pages: Record<string, Record<string, string>>) {
  const Screens = Object.fromEntries(
    Object.entries(pages).map(([name, Properties]) => [name, { Properties }]),
  )
  const bytes = zipSync({
    'Src/App.pa.yaml': json({ Screens }),
    'References/DataSources.json': json({
      DataSources: [
        { Name: 'Demandes', ApiId: 'shared_sharepointonline', Columns: ['ID', 'Objet', 'Text'] },
        { Name: 'Clients', ApiId: 'shared_commondataservice', Columns: ['Nom', 'Objet'] },
      ],
    }),
  })
  const revisions = {}
  const audit = importSolution(bytes, 'test.msapp', revisions)
  return { app: audit.apps![0], info: insights({ audit, revisions }, explore(audit)) }
}

it('sépare les écritures Collect sur des sources déclarées des affectations locales', () => {
  const { app, info } = inspect({
    Accueil: {
      OnVisible:
        '=Collect(Demandes, {Objet: "x"}); Collect(Clients, {Nom: "y"}); Collect(cache, {ID: 1})',
    },
  })
  expect(app.sources.map((s) => s.usages[0].mode)).toEqual(['Écriture', 'Écriture'])
  expect(info.unused.map((e) => e.name)).toEqual(['cache'])
  expect(info.unused[0].detail).toContain('Collection')
})

it('reconnaît les colonnes qualifiées par As ou ThisRecord dans les filtres', () => {
  const { app, info } = inspect({
    Accueil: {
      Items: '=Filter(Demandes As d, Lower(d.Objet) = "x" && d.ID > 12)',
      Text: '=LookUp(Clients, Len(ThisRecord.Nom) > 5, ThisRecord.Nom)',
    },
  })
  expect(info.delegation.map((r) => r.name)).toEqual([
    'Lower · Demandes (SharePoint)',
    'Comparaison sur ID · Demandes (SharePoint)',
    'Len · Clients (Dataverse)',
  ])
  expect(app.sources[0].usages[0].columns).toEqual(['Objet', 'ID'])
  expect(app.sources[1].usages[0].columns).toEqual(['Nom'])
})

it('ne confond pas un contrôle, un alias externe et la ligne du filtre imbriqué', () => {
  const { app, info } = inspect({
    Accueil: {
      Items: '=Filter(Demandes As d, Lower(Saisie.Text) = d.Objet)',
      Text: '=Filter(Demandes As d, LookUp(Clients As c, Len(d.Objet) > 2, c.Nom) = d.Objet)',
      Visible: '=Filter(Demandes As d, LookUp(Clients As d, Lower(d.Objet) = "x", d.Nom) = d.Objet)',
    },
  })
  expect(info.delegation).toEqual([])
  expect(app.sources[1].usages.find((u) => u.property === 'Text')?.columns).toEqual(['Nom'])
})

it('réserve le contexte de Navigate à l’écran cible et ignore les clés imbriquées', () => {
  const { info } = inspect({
    Accueil: {
      OnVisible:
        '=Navigate(Fiche, ScreenTransition.None, {Retour: Accueil, Options: {Interne: Accueil}}); Navigate(Retour)',
    },
    Fiche: { OnVisible: '=Navigate(Retour); Navigate(Interne)' },
  })
  expect(info.unresolved).toMatchObject([
    { name: 'Cible de navigation introuvable · Retour', target: { location: { page: 'Accueil' } } },
    { name: 'Cible de navigation introuvable · Interne', target: { location: { page: 'Fiche' } } },
  ])
  expect(info.unused.map((e) => e.name)).not.toContain('Retour')
})

it('isole UpdateContext par écran tout en conservant Set sur toute l’application', () => {
  const { info } = inspect({
    Accueil: { OnVisible: '=UpdateContext({Locale: Accueil}); Set(Globale, Accueil)' },
    Fiche: { OnVisible: '=Navigate(Locale); Navigate(Globale)' },
  })
  expect(info.unresolved.map((e) => e.name)).toEqual(['Cible de navigation introuvable · Locale'])
  expect(info.unused.map((e) => e.name)).toContain('Locale')
})
