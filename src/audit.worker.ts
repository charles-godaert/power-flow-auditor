import { importSolution, MAX_FILE_BYTES } from './core/importer'
import { demoZip } from './core/demo'

self.onmessage = async ({ data }: MessageEvent<File | null>) => {
  try {
    if (data && data.size > MAX_FILE_BYTES) {
      self.postMessage({ error: 'Le fichier dépasse la limite de 50 Mio.' })
      return
    }
    const bytes = data ? new Uint8Array(await data.arrayBuffer()) : demoZip(true)
    const revisions = {}
    const result = importSolution(bytes, data?.name ?? 'Démonstration.zip', revisions)
    self.postMessage({ result, revisions })
  } catch (err) {
    // Do not leak native parser errors which might quote imported values.
    self.postMessage({
      error:
        err instanceof Error && err.constructor === Error
          ? err.message
          : 'Lecture impossible. Vérifiez le format du fichier et réessayez.',
    })
  }
}
