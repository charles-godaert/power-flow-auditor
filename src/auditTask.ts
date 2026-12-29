import { safeLabel } from './core/labels'
import type { Snapshot } from './core/compare'
export function auditTask(
  file: File | null,
  done: (snapshot: Snapshot) => void,
  fail: (message: string, invalidJson?: boolean) => void,
) {
  let worker: Worker | undefined
  let timer: number | undefined
  function stop() {
    clearTimeout(timer)
    worker?.terminate()
    worker = undefined
  }
  function error(message: string, invalidJson = false) {
    stop()
    fail(message, invalidJson)
  }
  try {
    worker = new Worker(new URL('./audit.worker.ts', import.meta.url), { type: 'module' })
    worker.onerror = () =>
      error('L’analyse n’a pas pu démarrer. Rechargez la page dans un navigateur récent.')
    worker.onmessage = ({ data }) => {
      if (!worker) return
      if (data.error) return error(data.error, data.invalidJson)
      stop()
      done({
        filename: file ? safeLabel(file.name) : 'Démonstration',
        audit: data.result,
        revisions: data.revisions,
      })
    }
    timer = window.setTimeout(
      () => error('Analyse interrompue après 30 secondes. Essayez une solution plus petite.'),
      30000,
    )
    worker.postMessage(file)
  } catch {
    error('Votre navigateur ne permet pas de lancer l’analyse locale.')
  }
  return stop
}
