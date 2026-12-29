import { SourceMask } from './llmMask'
import { included } from './columns'
import type { DataGroup } from './model'

// Copilot Chat gratuit, fichier TXT décompressé, en-têtes compris.
export const textBytes = 50_000_000
export const filesPerBatch = 20
// Budget de lecture local indépendant des limites de l'audit et de Copilot.
export const maxSourceBytes = 128 * 1024 * 1024
export type SchemaRequest = { app: DataGroup; standard: boolean; unknown: boolean; maskNames?: boolean }
export type ExportChoice = { id: string; group: string; name: string }
export type Masking = 'values' | 'names'
export type ZipRequest = {
  file: File | null
  name?: string
  date: Date
  selection?: string[]
  masking?: Masking
  catalog?: boolean
}
export type LlmRequest = ZipRequest | SchemaRequest
export interface LlmResult {
  file: Blob
  filename: string
  entries: string[]
  skippedApps?: string[]
  omittedFiles?: number
}

// N'écrire que les champs du modèle réduit. Les libellés restent dans une seule cellule.
function row(...fields: (string | number | undefined)[]) {
  return (
    fields
      .map((v) => String(v ?? '').replace(/[\t\r\n\u2028\u2029]/g, ' '))
      .join('\t')
      .trimEnd() + '\n'
  )
}

function sourceId(app: DataGroup, index: number) {
  return app.id + '/d' + (index + 1)
}

export function schemaExport({ app, standard, unknown, maskNames }: SchemaRequest): LlmResult {
  const mask = maskNames ? new SourceMask('names', 'Schema_') : undefined
  const label = (name?: string) => (mask && name ? mask.name(name) : name)
  const lines = [
    '# Schéma partiel sans lignes | Source id application système nom nomLogique origine colonnesIncluses/repérées\n' +
      '# Col nomLogique type attributs libelléSiDifférent cible | séparateur tabulation\n' +
      '# C=personnalisée P=préconfigurée ?=origine inconnue ~=origine estimée D=déduite K=clé !=obligatoire\n',
  ]
  for (const [i, source] of app.sources.entries()) {
    const columns = source.columns.filter((c) => included(c, standard, unknown))
    lines.push(
      row(
        'Source',
        sourceId(app, i),
        label(app.name),
        source.kind,
        label(source.name),
        label(source.logicalName),
        source.inferred ? 'déduite' : 'déclarée',
        columns.length + '/' + source.columns.length,
      ),
      ...columns.map((c) => {
        const flags =
          (c.origin === 'custom' ? 'C' : c.origin === 'standard' ? 'P' : '?') +
          (c.estimated ? '~' : '') +
          (c.inferred ? 'D' : '') +
          (c.primary ? 'K' : '') +
          (c.required ? '!' : '')
        return row(
          'Col',
          label(c.logicalName),
          c.type,
          flags,
          c.logicalName === c.name ? '' : label(c.name),
          label(c.target),
        )
      }),
    )
  }
  const file = new Blob(lines, { type: 'text/plain;charset=utf-8' })
  return { file, filename: maskNames ? 'schema-llm-masque.txt' : 'schema-llm.txt', entries: [] }
}
