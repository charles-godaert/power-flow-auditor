import { useEffect, useRef, useState } from 'react'
import {
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  Download,
  FileArchive,
  FileJson,
  FileText,
  LoaderCircle,
  X,
} from 'lucide-react'
import { download } from './catalog'
import { type LlmRequest, type LlmResult } from './core/llm'
import { markdown } from './core/documentation'
import type { Audit, DataGroup } from './core/model'

const failure = 'Export impossible. Vérifiez le fichier source et les limites indiquées dans le guide.'
function prepare(request: LlmRequest, done: (result: LlmResult[] | null) => void) {
  let worker: Worker | undefined
  function finish(result: LlmResult[] | null) {
    worker?.terminate()
    done(result)
  }
  try {
    worker = new Worker(new URL('./llm.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<LlmResult[] | null>) => finish(data)
    worker.onerror = () => finish(null)
    worker.postMessage(request)
  } catch {
    finish(null)
  }
  return () => worker?.terminate()
}

export function SchemaExport({
  app,
  standard,
  unknown,
}: {
  app: DataGroup
  standard: boolean
  unknown: boolean
}) {
  const [pending, setPending] = useState<LlmRequest | null>(null)
  const [message, setMessage] = useState('')
  useEffect(() => {
    if (!pending) return
    return prepare(pending, (results) => {
      const result = results?.[0]
      setPending(null)
      if (!result) return setMessage(failure)
      download(result.file, result.filename)
      setMessage('Schéma TXT · Aucune ligne exportée')
    })
  }, [pending])
  return (
    <div className="schema-export">
      <button
        className="link"
        disabled={!!pending}
        onClick={() => setPending({ app, standard, unknown })}
      >
        <FileText /> {pending ? 'Préparation…' : 'Exporter le schéma LLM'}
      </button>
      <small aria-live="polite">{message || 'Toutes les sources · Selon les origines affichées'}</small>
    </div>
  )
}

export default function ExportMenu({ file, audit }: { file: File | null; audit?: Audit }) {
  const [open, setOpen] = useState(false)
  const [request, setRequest] = useState<LlmRequest | null>(null)
  const [extra, setExtra] = useState<LlmResult[] | null>([])
  const [notice, notify] = useState('')
  const [partial, setPartial] = useState(false)
  useEffect(() => {
    if (!notice || partial || extra?.length) return
    const id = window.setTimeout(() => notify(''), 6500)
    return () => clearTimeout(id)
  }, [notice, partial, extra])
  const ref = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const filename = audit?.apps?.length ? 'audit-power-platform' : 'audit-flux'

  function close() {
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
  }
  useEffect(() => {
    if (!open) return
    function outside(e: Event) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', escape)
    window.addEventListener('pointerdown', outside)
    return () => {
      window.removeEventListener('keydown', escape)
      window.removeEventListener('pointerdown', outside)
    }
  }, [open])

  useEffect(() => {
    if (!request) return
    return prepare(request, (results) => {
      setRequest(null)
      if (!results?.length) return setExtra(null)
      const [first, ...rest] = results
      download(first.file, first.filename)
      const size = results.reduce((n, r) => n + r.file.size, 0)
      const count = results.reduce((n, r) => n + r.entries.length, 0)
      const unit = size >= 1e6 ? 'Mo' : size >= 1000 ? 'Ko' : 'o'
      const value = (size / (unit === 'Mo' ? 1e6 : unit === 'Ko' ? 1000 : 1)).toLocaleString('fr-FR', {
        maximumFractionDigits: 2,
      })
      const skipped = first.skippedApps
      setPartial(!!skipped)
      notify(
        (skipped ? 'Export partiel' : 'Export LLM prêt') +
          ' · ' +
          count +
          ' fichier' +
          (count > 1 ? 's' : '') +
          ' TXT · ' +
          results.length +
          ' ZIP · ' +
          value +
          ' ' +
          unit +
          (skipped
            ? ' · Applications ignorées (illisibles ou sans sources) — ' +
              skipped.slice(0, 3).join(', ') +
              (skipped.length > 3 ? ' et ' + (skipped.length - 3) + ' autres' : '')
            : ''),
      )
      setExtra(rest)
    })
  }, [request])

  function exportZip() {
    close()
    notify('')
    setExtra([])
    setRequest({ file, name: audit?.name, date: new Date() })
  }

  return (
    <>
      {audit ? (
        <div
          className="export"
          ref={ref}
          onBlur={(e) => {
            if (!ref.current?.contains(e.relatedTarget)) setOpen(false)
          }}
        >
          <button
            className="button primary"
            ref={trigger}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <Download />
            Exporter
            <ChevronDown />
          </button>
          {open && (
            <div className="menu card" role="group" aria-label="Formats d’export">
              <button
                onClick={() => {
                  download(markdown(audit), filename + '.md', 'text/markdown')
                  close()
                }}
              >
                <FileText />
                <span>
                  <strong>Rapport Markdown</strong>
                  <small>Lire et partager l’audit avec ses diagrammes et recommandations.</small>
                </span>
                <code>.md</code>
              </button>
              <button
                onClick={() => {
                  download(JSON.stringify(audit, null, 2), filename + '.json', 'application/json')
                  close()
                }}
              >
                <FileJson />
                <span>
                  <strong>Résultats JSON</strong>
                  <small>
                    Exploiter les scores et les constats dans un script ou un tableau de bord.
                  </small>
                </span>
                <code>.json</code>
              </button>
              <button disabled={!!request} onClick={exportZip}>
                <FileArchive />
                <span>
                  <strong>Export LLM</strong>
                  <small>
                    Joindre les sources en TXT à Copilot ou à une autre IA, sans les constats.
                  </small>
                  <small className="sensitive">Les secrets éventuels restent visibles.</small>
                </span>
                <code>.zip</code>
              </button>
            </div>
          )}
        </div>
      ) : (
        <button className="button secondary" onClick={exportZip} disabled={!!request}>
          <FileArchive /> Export LLM
        </button>
      )}
      {notice && (
        <div
          className={'export-toast ' + (partial ? 'partial' : '')}
          role={partial ? 'alert' : 'status'}
        >
          {partial ? <AlertTriangle /> : <CheckCircle2 />}
          <span>{notice}</span>
          <button className="icon-btn" onClick={() => notify('')} aria-label="Fermer la notification">
            <X />
          </button>
        </div>
      )}
      {(request || !extra || extra.length > 0) && (
        <div className="export-status" role={extra ? 'status' : 'alert'}>
          {request ? (
            <>
              <LoaderCircle className="spin" />
              Préparation du ZIP…
            </>
          ) : (
            <>
              {extra ? (
                <>
                  <span>Le téléchargement du premier ZIP est lancé. Télécharger la suite</span>
                  {extra.map(({ file, filename }) => (
                    <button key={filename} className="link" onClick={() => download(file, filename)}>
                      <Download />
                      {filename}
                    </button>
                  ))}
                </>
              ) : (
                failure
              )}
              <button className="icon-btn" onClick={() => setExtra([])} aria-label="Fermer">
                <X />
              </button>
            </>
          )}
        </div>
      )}
    </>
  )
}
