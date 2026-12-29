import { demoZip } from './core/demo'
import { schemaExport, type LlmRequest } from './core/llm'
import { solutionExport } from './core/solutionText'

self.onmessage = async ({ data }: MessageEvent<LlmRequest>) => {
  try {
    if ('file' in data) {
      const bytes = data.file ? new Uint8Array(await data.file.arrayBuffer()) : demoZip(true)
      self.postMessage(
        solutionExport(bytes, data.file?.name ?? 'Démonstration.zip', data.name, data.date),
      )
    } else self.postMessage([schemaExport(data)])
  } catch {
    self.postMessage(null)
  }
}
