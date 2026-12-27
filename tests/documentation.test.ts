import mermaid from 'mermaid'
import { describe, expect, it } from 'vitest'
import { diagram, markdown } from '../src/core/documentation'
import { analyzeFlow } from '../src/core/engine'
import type { Audit, Flow, Step } from '../src/core/model'

mermaid.initialize({ startOnLoad: false, securityLevel: 'strict' })

function step(id: string, extra: Partial<Step> = {}): Step {
  return { id, name: id, type: 'Compose', after: [], ...extra }
}

function flow(steps: Step[]): Flow {
  return {
    name: 'Contrôle des factures',
    id: 'example',
    steps,
    score: 100,
    scores: { quality: 100, performance: 100, reliability: 100, security: 100 },
    findings: [],
  }
}

const review = flow([
  step('t', { name: 'Nouvelle_facture', type: 'Request', trigger: true }),
  step('a', { name: 'Montant accepté', type: 'If' }),
  step('b', { name: 'Traiter', parentId: 'a', branch: 'Si oui', type: 'Foreach' }),
  step('c', { name: 'Enregistrer', parentId: 'b', connector: 'Dataverse', operation: 'CreateRecord' }),
  step('d', { name: 'Refuser', parentId: 'a', branch: 'Si non', type: 'Terminate' }),
  step('e', { name: 'Reprendre', after: [{ id: 'a', statuses: ['Failed', 'TimedOut'] }] }),
  step('f', {
    name: 'Conserver',
    after: [
      { id: 'a', statuses: ['Succeeded'] },
      { id: 'e', statuses: ['Skipped'] },
    ],
  }),
])

describe('Diagramme de dépendances', () => {
  it('relie les branches, les blocs imbriqués et les dépendances explicites sans créer de séquence fictive', async () => {
    const text = diagram(review)
    expect(text).toContain('n0(["Nouvelle facture"])')
    expect(text).toContain('n0 --> n1')
    expect(text).toContain('n1 -.->|"Si oui"| n2')
    expect(text).toContain('n2 -.->|"Contenu"| n3')
    expect(text).toContain('n1 -.->|"Si non"| n4')
    expect(text).not.toContain('n3 --> n4')
    expect(text).toContain('n1 -->|"Échec ou Délai dépassé"| n5')
    expect(text).toContain('n1 --> n6')
    expect(text).toContain('n5 -->|"Étape ignorée"| n6')
    expect(await mermaid.parse(text)).toMatchObject({ diagramType: 'flowchart-v2' })
  })

  it('produit un diagramme valide même sans étape', async () => {
    const text = diagram(flow([]))
    expect(text).toContain('Aucune étape')
    expect(await mermaid.parse(text)).toBeTruthy()
  })

  it('limite les graphes denses et conserve toutes les étapes dans l’inventaire', async () => {
    const dense = flow(
      Array.from({ length: 68 }, (_, i) =>
        step('action' + i, {
          after: Array.from({ length: i }, (_, j) => ({ id: 'action' + j, statuses: ['Succeeded'] })),
        }),
      ),
    )
    const text = diagram(dense)
    expect(text).toContain('Vue partielle · 60 étapes sur 68 · 110 liens affichés')
    expect(text.match(/-->/g)).toHaveLength(110)
    expect(text).not.toContain('action60')
    expect(await mermaid.parse(text)).toBeTruthy()
    expect(markdown({ name: 'A', flows: [dense], warnings: [] })).toContain('| 68 | action67 |')
  })

  it('neutralise les directives, identifiants, balises et séparateurs importés', async () => {
    const name = '"]\nclick n0 "https://example.test"\n%%{init:{}}%%\n```\n<script>|[a](b)'
    const hostile = flow([
      step(name, { type: 'Scope', trigger: true }),
      step('child', { parentId: name, branch: name }),
      step('tail', { after: [{ id: 'child', statuses: [name] }] }),
    ])
    const text = diagram(hostile)
    expect(text.split('\n')).toHaveLength(6)
    expect(text).not.toMatch(/https:|%%|`|<script>|\nclick/)
    expect(text).toContain('État inconnu')
    expect(await mermaid.parse(text)).toBeTruthy()
    const report = markdown({ name, flows: [hostile], warnings: [name] })
    expect(report.match(/^```/gm)).toHaveLength(2)
    expect(report).not.toMatch(/<script>|\[a\]\(b\)|https:\/\//)
    expect(report).toContain('&lt;script&gt;\\|')
  })
})

describe('Documentation Markdown', () => {
  it('regroupe les occurrences d’une règle et n’exporte aucune valeur détectée', () => {
    const example = { type: 'Compose', inputs: { password: 'LITTERAL_FICTIF' } }
    const result = analyzeFlow(
      {
        triggers: { Départ: { type: 'Request' } },
        actions: { Préparer: example, Confirmer: example },
      },
      'Commande',
      'example',
    )
    if (!result) throw new Error('Flux de test illisible')
    const report = markdown({ name: 'Commandes', flows: [result], warnings: [] })
    expect(report.match(/SEC-01/g)).toHaveLength(1)
    expect(report).toContain('- Préparer —')
    expect(report).toContain('- Confirmer —')
    expect(report).not.toContain('LITTERAL_FICTIF')
  })

  it('calcule la moyenne, expose les réserves et documente les opérations sans recopier les entrées', () => {
    const extraFields = { ...step('Vérifier'), inputs: 'VALEUR_A_EXCLURE' }
    const audit: Audit = {
      name: 'Facturation',
      warnings: ['Un fichier est illisible.'],
      flows: [
        review,
        {
          ...flow([extraFields]),
          score: 87,
          scores: { quality: 96, performance: 100, reliability: 100, security: 52 },
          findings: [
            {
              category: 'quality',
              severity: 'info',
              rule: 'Q01',
              title: 'Nom générique',
              path: 'Vérifier',
              detail: 'Action ambiguë',
              recommendation: 'Renommer.',
            },
            {
              category: 'security',
              severity: 'critical',
              rule: 'S01',
              title: 'Secret en clair',
              path: 'Vérifier',
              detail: 'Valeur détectée',
              recommendation: 'Externaliser.',
            },
          ],
        },
      ],
    }
    const report = markdown(audit)
    expect(report).toContain('94/100')
    expect(report).toContain('Un fichier est illisible.')
    expect(report).toContain('Dataverse · CreateRecord')
    expect(report).toContain('2 (Succès) et 6 (Étape ignorée)')
    expect(report).toContain('Externaliser.')
    expect(report.indexOf('Sécurité · S01')).toBeLessThan(report.indexOf('Qualité · Q01'))
    expect(report.match(/```mermaid/g)).toHaveLength(2)
    expect(report).not.toContain('VALEUR_A_EXCLURE')
  })
})
