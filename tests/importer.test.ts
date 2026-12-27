import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { importSolution, MAX_FILE_BYTES } from '../src/core/importer'

const definition = {
  triggers: { Manuel: { type: 'Request' } },
  actions: { Préparer: { type: 'Compose', inputs: 'Valeur métier' } },
}
const wrapped = { properties: { displayName: 'Relancer les clients', definition } }
const json = (input: unknown) => strToU8(JSON.stringify(input))
const archive = (files: Record<string, Uint8Array>) => importSolution(zipSync(files), 'Export.zip')

describe('Import local des définitions', () => {
  it('sélectionne les flux de la solution et le nom français du manifeste', () => {
    const result = archive({
      'Dossier/solution.xml': strToU8(
        '<SolutionManifest><UniqueName>Sales</UniqueName><LocalizedNames>' +
          '<LocalizedName description="Sales" languagecode="1033"/>' +
          '<LocalizedName languagecode="1036" description="Ventes &amp; achats"/>' +
          '</LocalizedNames></SolutionManifest>',
      ),
      'Dossier/Workflows/Relances-00000000-0000-0000-0000-000000000001.json': json(wrapped),
      'Dossier\\Workflows\\Lire_les_factures-00000000-0000-0000-0000-000000000002.JSON':
        json(definition),
      'Dossier/Assets/CanvasApp.json': strToU8('pas une définition'),
      'Dossier/customizations.xml': strToU8('<ImportExportXml/>'),
    })
    expect(result.name).toBe('Ventes & achats')
    expect(result.flows.map((flow) => flow.name)).toEqual(['Relancer les clients', 'Lire les factures'])
    expect(result.flows.map((flow) => flow.id)).toEqual(['flow-1', 'flow-2'])
    expect(result.warnings).toEqual([])
    expect(JSON.stringify(result)).not.toContain('Valeur métier')
  })

  it('accepte les packages classiques de flux Power Automate', () => {
    const result = archive({
      'Microsoft.Flow/flows/abc/definition.json': json(wrapped),
      'Microsoft.Flow/flows/abc/connectionsMap.json': json({}),
      'manifest.json': json({}),
    })
    expect(result.flows[0].name).toBe('Relancer les clients')
    expect(result.warnings).toEqual([])
  })

  it('reconnaît les ZIP de définitions seules et les chemins encodés', () => {
    expect(archive({ 'Validation.json': json(definition) }).flows[0].name).toBe('Validation')
    const result = archive({
      'solution.xml': strToU8('<UniqueName>Production</UniqueName>'),
      'Workflows%2FSuivi%20des%20commandes.json': json(definition),
    })
    expect(result.name).toBe('Production')
    expect(result.flows[0].name).toBe('Suivi des commandes')
  })

  it('accepte les définitions JSON isolées et les collections de flux', () => {
    const result = importSolution(strToU8('\ufeff' + JSON.stringify(definition)), 'Bon_de_commande.JSON')
    expect(result.flows[0].name).toBe('Bon de commande')
    const batch = importSolution(json({ value: [wrapped, definition] }), 'lot.json')
    expect(batch.flows.map((flow) => flow.name)).toEqual(['Relancer les clients', 'Flux 2'])
  })

  it('lit aussi le JSON UTF-16 avec marque d’ordre des octets', () => {
    const text = '\ufeff' + JSON.stringify(wrapped)
    const bytes = new Uint8Array(text.length * 2)
    const view = new DataView(bytes.buffer)
    for (let i = 0; i < text.length; i++) view.setUint16(2 * i, text.charCodeAt(i), true)
    expect(importSolution(bytes, 'lot.json').flows[0].name).toBe('Relancer les clients')
  })

  it('signale un résultat partiel sans recopier les chemins ou les données en erreur', () => {
    const result = archive({
      'Workflows/confidentiel.json': strToU8('{confidentiel'),
      'Workflows/autre.json': json({}),
      'Workflows/ok.json': json(wrapped),
    })
    expect(result.flows).toHaveLength(1)
    expect(result.warnings[0]).toContain('2 définitions ignorées')
    expect(JSON.stringify(result)).not.toContain('confidentiel')
  })

  it('traite les noms du manifeste et des fichiers comme des libellés sensibles', () => {
    const result = archive({
      'solution.xml': strToU8('<UniqueName>exemple@example.org</UniqueName>'),
      'Workflows/exemple@example.org.json': json(definition),
    })
    expect(JSON.stringify(result)).not.toContain('exemple@example.org')
  })
})

describe('Validation des imports', () => {
  it('explique les erreurs de format ou l’absence de flux cloud', () => {
    expect(() => importSolution(json(wrapped), 'contenu.txt')).toThrow(/\.zip/)
    expect(() => importSolution(new Uint8Array(), 'vide.zip')).toThrow(/vide/)
    expect(() => importSolution(strToU8('{'), 'illisible.json')).toThrow(/JSON illisible/)
    expect(() => importSolution(json({}), 'autre.json')).toThrow(/Aucune définition/)
    expect(() =>
      archive({ 'solution.xml': strToU8('<SolutionManifest/>'), 'Apps/app.json': json({}) }),
    ).toThrow(/Aucun flux cloud/)
    expect(() => archive({ 'Workflows/incorrect.json': strToU8('{}') })).toThrow(/Aucune définition/)
  })

  it('refuse les archives invalides, tronquées ou avec des chemins sortants', () => {
    expect(() => importSolution(strToU8('abc'), 'vide.zip')).toThrow(/ZIP illisible/)
    const bytes = zipSync({ 'test.json': json(wrapped) })
    expect(() => importSolution(bytes.subarray(0, -1), 'tronque.zip')).toThrow(/ZIP illisible/)
    expect(() => archive({ '../Workflows/test.json': json(wrapped) })).toThrow(/ZIP illisible/)
  })

  it('vérifie l’intégrité même si le contenu altéré reste du JSON lisible', () => {
    const bytes = zipSync({ 'test.json': json(wrapped) }, { level: 0 })
    expect(importSolution(bytes, 'test.zip').flows).toHaveLength(1)
    const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const start = 30 + header.getUint16(26, true) + header.getUint16(28, true)
    bytes[bytes.indexOf('R'.charCodeAt(0), start)] = 'Z'.charCodeAt(0)
    expect(() => importSolution(bytes, 'test.zip')).toThrow(/endommagée/)
  })

  it('refuse les entrées chiffrées et les tailles annoncées incorrectes', () => {
    const bytes = zipSync({ 'test.json': json(wrapped) })
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const directory = view.getUint32(bytes.length - 6, true)
    view.setUint16(directory + 8, 1, true)
    expect(() => importSolution(bytes, 'test.zip')).toThrow(/mot de passe/)
    view.setUint16(directory + 8, 0, true)
    view.setUint32(directory + 24, 2, true)
    expect(() => importSolution(bytes, 'test.zip')).toThrow(/endommagée/)
    view.setUint32(directory + 24, 0xffffffff, true)
    expect(() => importSolution(bytes, 'test.zip')).toThrow(/8 Mio/)
  })

  it('contrôle le budget total avant décompression et le nombre de définitions', () => {
    const bytes = zipSync(
      Object.fromEntries(Array.from({ length: 5 }, (_, i) => [i + '.json', json(wrapped)])),
    )
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    let cursor = view.getUint32(bytes.length - 6, true)
    for (let i = 0; i < 5; i++) {
      view.setUint32(cursor + 24, 8 * 1024 * 1024, true)
      cursor +=
        46 +
        view.getUint16(cursor + 28, true) +
        view.getUint16(cursor + 30, true) +
        view.getUint16(cursor + 32, true)
    }
    expect(() => importSolution(bytes, 'test.zip')).toThrow(/32 Mio/)
    expect(() => importSolution(new Uint8Array(MAX_FILE_BYTES + 1), 'test.zip')).toThrow(/50 Mio/)
    expect(() => importSolution(json(Array(501).fill(definition)), 'lot.json')).toThrow(
      /500 définitions/,
    )
  })
})
