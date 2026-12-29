import { useView } from './navigation'
import { useEffect, useRef, useState } from 'react'
import {
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  Download,
  FileArchive,
  BookOpen,
  FileJson,
  FileText,
  LoaderCircle,
  X,
} from 'lucide-react'
import { download } from './catalog'
import type { ExportChoice, LlmRequest, LlmResult, Masking } from './core/llm'
import { markdown } from './core/documentation'
import type { DataGroup } from './core/model'
import type { WordContext } from './core/word'

const failure = 'Export impossible. Vérifiez le fichier source et les limites indiquées dans le guide.'
function prepare<T = LlmResult>(request: LlmRequest, done: (result: T[] | null) => void) {
  let worker: Worker | undefined
  function finish(result: T[] | null) {
    worker?.terminate()
    done(result)
  }
  try {
    worker = new Worker(new URL('./llm.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<T[] | null>) => finish(data)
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
  const { view, edit } = useView()
  const maskNames = !!view.maskSchema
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
        onClick={() => setPending({ app, standard, unknown, maskNames })}
      >
        <FileText /> {pending ? 'Préparation…' : 'Exporter le schéma LLM'}
      </button>
      <label className="schema-mask">
        <input
          type="checkbox"
          checked={maskNames}
          disabled={!!pending}
          onChange={(e) => {
            edit({ maskSchema: e.target.checked })
            setMessage('')
          }}
        />
        Masquer les noms dans le TXT
      </label>
      <small aria-live="polite">{message || 'Toutes les sources · Selon les origines affichées'}</small>
    </div>
  )
}

export default function ExportMenu({ file, word }: { file: File | null; word?: WordContext }) {
  const audit = word?.snapshot.audit
  const [generating, generate] = useState<AbortController | null>(null)
  useEffect(() => () => generating?.abort(), [generating])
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
      const omitted = first.omittedFiles
      const masked = 'file' in request && request.masking
      setPartial(!!skipped || !!omitted)
      notify(
        (skipped || omitted ? 'Export partiel' : 'Export LLM prêt') +
          (masked ? ' · Masquage appliqué, relisez chaque TXT avant partage' : '') +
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
          (omitted ? ' · Contenus omis par le masquage (' + omitted + ')' : '') +
          (skipped
            ? ' · Applications ignorées (illisibles ou sans sources) — ' +
              skipped.slice(0, 3).join(', ') +
              (skipped.length > 3 ? ' et ' + (skipped.length - 3) + ' autres' : '')
            : ''),
      )
      setExtra(rest)
    })
  }, [request])

  const [custom, customize] = useState(false)
  async function exportWord(context: WordContext) {
    close()
    notify('')
    if (!extra) setExtra([])
    const controller = new AbortController()
    generate(controller)
    try {
      const { documentationWord } = await import('./core/word')
      const { file, omitted } = await documentationWord(context, controller.signal)
      if (controller.signal.aborted) return
      const title = context.snapshot.audit.name
        .replace(/[^\p{L}\p{N}_-]+/gu, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 50)
      download(file, 'Documentation-' + (title || 'Power-Platform') + '.docx')
      setPartial(omitted > 0)
      notify(
        omitted
          ? 'Word prêt · Schémas indisponibles (' + omitted + '). Les inventaires sont inclus.'
          : 'Documentation Word prête · Les noms métier restent visibles.',
      )
    } catch {
      if (controller.signal.aborted) return
      setPartial(true)
      notify('Le document Word n’a pas pu être généré. Réessayez ou utilisez le rapport Markdown.')
    } finally {
      if (!controller.signal.aborted) generate(null)
    }
  }
  function exportZip(selection?: string[], masking?: Masking) {
    close()
    notify('')
    setExtra([])
    setRequest({ file, name: audit?.name, date: new Date(), selection, masking })
  }

  return (
    <>
      {word && audit ? (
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
              <button disabled={!!generating || !!request} onClick={() => exportWord(word)}>
                <BookOpen />
                <span>
                  <strong>Documentation Word</strong>
                  <small>Schémas, inventaires et déploiement. Noms métier visibles.</small>
                </span>
                <code>.docx</code>
              </button>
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
              <button disabled={!!request || !!generating} onClick={() => exportZip()}>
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
              <button
                className="custom-zip"
                disabled={!!request || !!generating}
                onClick={() => {
                  close()
                  customize(true)
                }}
              >
                <ChevronDown />
                <span>
                  <strong>Choisir les composants du ZIP</strong>
                  <small>Options de masquage des valeurs et des noms.</small>
                </span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          <button
            className="button secondary"
            onClick={() => exportZip()}
            disabled={!!request || !!generating}
          >
            <FileArchive /> Export LLM
          </button>
          <button className="link" onClick={() => customize(true)} disabled={!!request || !!generating}>
            Choisir les composants et le masquage
          </button>
        </>
      )}
      {custom && (
        <ZipPicker
          file={file}
          close={() => customize(false)}
          save={(selection, masking) => {
            customize(false)
            exportZip(selection, masking)
          }}
        />
      )}
      {generating && (
        <div className="export-status" role="status">
          <LoaderCircle className="spin" /> Préparation du document Word…
          <button
            className="link"
            onClick={() => {
              generating.abort()
              generate(null)
            }}
          >
            Annuler
          </button>
        </div>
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

const groups: Record<string, string> = {
  applications: 'Applications',
  flux: 'Flux',
  tables: 'Données',
  connexions: 'Connexions',
  'variables-environnement': 'Variables d’environnement',
  solution: 'Solution',
}
function ZipPicker({
  file,
  close,
  save,
}: {
  file: File | null
  close: () => void
  save: (selection: string[], masking?: Masking) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [choices, setChoices] = useState<ExportChoice[] | null>()
  const [selected, select] = useState(new Set<string>())
  const [query, search] = useState('')
  const [limit, more] = useState(60)
  const [masking, setMasking] = useState<Masking>()
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    const stop = prepare<ExportChoice>({ file, date: new Date(), catalog: true }, (items) => {
      setChoices(items)
      select(new Set(items?.map((c) => c.id)))
    })
    return () => {
      stop()
      el.close()
    }
  }, [file])
  function update(items: ExportChoice[], checked: boolean) {
    const next = new Set(selected)
    for (const c of items)
      if (checked) next.add(c.id)
      else next.delete(c.id)
    select(next)
  }
  const filtered =
    choices?.filter((c) => c.name.toLowerCase().includes(query.trim().toLowerCase())) ?? []
  const outside = selected.size - filtered.filter((c) => selected.has(c.id)).length
  return (
    <dialog ref={ref} className="zip-picker" aria-labelledby="zip-title" onCancel={close}>
      <div className="vrow">
        <h2 id="zip-title">Personnaliser le ZIP</h2>
        <button className="icon-btn" onClick={close} aria-label="Annuler">
          <X />
        </button>
      </div>
      {!choices?.length ? (
        <p role="status">{choices === undefined ? 'Lecture des composants…' : failure}</p>
      ) : (
        <>
          <p>Un fichier peut regrouper plusieurs définitions. Traitement local uniquement.</p>
          <div className="vrow">
            <label>
              <input
                type="checkbox"
                checked={!!masking}
                onChange={(e) => setMasking(e.target.checked ? 'values' : undefined)}
              />
              <b>Masquer les valeurs sensibles</b>
            </label>
            {masking && (
              <label>
                <input
                  type="checkbox"
                  checked={masking === 'names'}
                  onChange={(e) => setMasking(e.target.checked ? 'names' : 'values')}
                />
                Masquer aussi les noms métier
              </label>
            )}
          </div>
          <p aria-live="polite">
            {masking ? (
              <>
                Chemins, URL, e-mails, identifiants et valeurs fixes masqués. XML réduit aux balises. Les
                formats non reconnus sont omis.{' '}
                {masking === 'names'
                  ? 'Les noms sont remplacés par des alias.'
                  : 'Les noms restent visibles.'}{' '}
                Des données sensibles peuvent subsister. Relisez chaque TXT avant partage.
              </>
            ) : (
              'Sans masquage, les valeurs et secrets éventuels restent visibles.'
            )}
          </p>
          <div className="vrow">
            <input
              className="vinput"
              type="search"
              aria-label="Filtrer les fichiers"
              placeholder="Rechercher un fichier…"
              value={query}
              onChange={(e) => {
                search(e.target.value)
                more(60)
              }}
            />
            <button className="link" onClick={() => update(filtered, true)}>
              {query.trim() ? 'Cocher les résultats' : 'Tout cocher'}
            </button>
            <button className="link" onClick={() => update(filtered, false)}>
              {query.trim() ? 'Décocher les résultats' : 'Tout décocher'}
            </button>
          </div>
          <div className="zip-list">
            {Object.entries(groups).map(([key, title]) => {
              const list = filtered.filter((c) => c.group === key)
              if (!list.length) return null
              const count = list.filter((c) => selected.has(c.id)).length
              return (
                <section key={key}>
                  <label>
                    <input
                      ref={(el) => {
                        if (el) el.indeterminate = count > 0 && count < list.length
                      }}
                      type="checkbox"
                      checked={count === list.length}
                      onChange={(e) => update(list, e.target.checked)}
                    />
                    <b>{title}</b> {count} / {list.length}
                  </label>
                  {list.slice(0, limit).map((c) => (
                    <label key={c.id}>
                      <input
                        type="checkbox"
                        checked={selected.has(c.id)}
                        onChange={(e) => update([c], e.target.checked)}
                      />
                      {c.name}
                    </label>
                  ))}
                  {list.length > limit && (
                    <button className="link" onClick={() => more(limit + 60)}>
                      Afficher la suite
                    </button>
                  )}
                </section>
              )
            })}
            {!filtered.length && <p>Aucun fichier trouvé.</p>}
          </div>
          <div className="vrow zip-footer">
            <span aria-live="polite">
              {selected.size} sur {choices.length} sélectionnés
              {outside > 0 && <strong> · {outside} hors filtre</strong>}
            </span>
            <button
              className="button primary"
              disabled={!selected.size}
              onClick={() => save([...selected], masking)}
            >
              <Download />
              Télécharger le ZIP
            </button>
          </div>
        </>
      )}
    </dialog>
  )
}
