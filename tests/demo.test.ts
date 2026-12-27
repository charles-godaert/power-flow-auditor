import mermaid from 'mermaid'
import { describe, expect, it } from 'vitest'
import { demoZip } from '../src/core/demo'
import { diagram, markdown } from '../src/core/documentation'
import { importSolution } from '../src/core/importer'

describe('Solution de démonstration', () => {
  const audit = importSolution(demoZip(), 'demo.zip')
  const findings = audit.flows.flatMap((flow) => flow.findings)

  it('importe trois flux du manifeste et évalue les quatre catégories', () => {
    expect(audit.name).toBe('Commandes clients')
    expect(audit.warnings).toEqual([])
    expect(audit.flows).toHaveLength(3)
    expect(audit.flows.flatMap((flow) => flow.steps).filter((step) => !step.trigger)).toHaveLength(18)
    expect(new Set(findings.map((f) => f.category))).toEqual(
      new Set(['quality', 'performance', 'security', 'reliability']),
    )
    expect(new Set(findings.map((f) => f.severity))).toEqual(new Set(['critical', 'warning', 'info']))
    expect(findings.map((f) => f.rule)).toEqual(
      expect.arrayContaining(['SEC-01', 'PER-03', 'PER-02', 'QUA-01', 'REL-01']),
    )
  })

  it('distingue les appels sans gestion d’erreur du bloc qui traite les échecs', () => {
    const [sync, pricing, shipping] = audit.flows
    expect(sync?.findings.some((f) => f.severity === 'critical')).toBe(true)
    expect(pricing?.findings.some((f) => f.path.includes('Parcourir_les_lignes'))).toBe(true)
    expect(shipping?.score).toBe(100)
    expect(shipping?.findings).toEqual([])
    expect(findings.some((f) => f.rule === 'REL-02')).toBe(false)
  })

  it('génère trois diagrammes valides sans recopier la clé ni les adresses de démonstration', async () => {
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict' })
    for (const flow of audit.flows) expect(await mermaid.parse(diagram(flow))).toBeTruthy()
    const report = markdown(audit)
    expect(report).toContain('Si oui')
    expect(report).toContain('Si non')
    expect(report).toContain('Échec ou Délai dépassé')
    expect(report + JSON.stringify(audit)).not.toMatch(/CLE_FICTIVE|example\.invalid/)
  })
})
