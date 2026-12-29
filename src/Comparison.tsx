import { useState, useEffect, useMemo, useRef } from 'react'
import {
  Layers,
  ListChecks,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  GitCompareArrows,
  Upload,
  X,
} from 'lucide-react'
import { compare, type Snapshot, type Change, type Detail } from './core/compare'
import { auditTask } from './auditTask'
import type { Navigate } from './Explore'

function Version({ snapshot }: { snapshot: Snapshot }) {
  return (
    <>
      <strong>
        {snapshot.audit.name}
        {snapshot.audit.version && ' · v' + snapshot.audit.version}
      </strong>
      <small>{snapshot.filename}</small>
    </>
  )
}
export default function Comparison({
  current,
  demo,
  go,
  close,
}: {
  current: Snapshot
  demo: boolean
  go: Navigate
  close: () => void
}) {
  const [previous, set] = useState<Snapshot>()
  const [file, load] = useState<File | null>(null)
  const [error, fail] = useState('')
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!file) return
    return auditTask(
      file,
      (snapshot) => {
        set(snapshot)
        load(null)
      },
      (message) => {
        fail(message)
        load(null)
      },
    )
  }, [file])
  const changes = useMemo(() => (previous ? compare(previous, current) : []), [previous, current])
  return (
    <section className="card compare-view" aria-label="Comparaison des versions">
      <div className="explore-title">
        <GitCompareArrows />
        <div>
          <h2>Comparer deux versions</h2>
          <p>
            Comparez les composants et les constats avec une version précédente. Les deux fichiers
            restent sur cet appareil.
          </p>
        </div>
        <button className="icon-btn" onClick={close} aria-label="Fermer la comparaison">
          <X />
        </button>
      </div>
      <div className="versions">
        <div>
          <small>Version précédente</small>
          {previous && <Version snapshot={previous} />}
          <button
            className={previous ? 'link' : 'button secondary'}
            disabled={!!file}
            onClick={() => input.current?.click()}
          >
            <Upload />
            {file ? 'Analyse…' : previous ? 'Changer de fichier' : 'Choisir la version précédente'}
          </button>
          {demo && !file && !previous && (
            <button
              className="link"
              onClick={async () => {
                const { demoZip } = await import('./core/demo')
                fail('')
                load(new File([Uint8Array.from(demoZip(true, true))], 'Commandes-clients-v1.zip'))
              }}
            >
              Essayer avec une version d’exemple
            </button>
          )}
          <input
            hidden
            ref={input}
            aria-label="Version précédente"
            type="file"
            accept=".zip,.msapp,.pa.yaml,.json"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) {
                set(undefined)
                load(f)
                fail('')
              }
            }}
          />
        </div>
        <ArrowRight />
        <div>
          <small>Version actuelle</small>
          <Version snapshot={current} />
        </div>
      </div>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      {previous && (
        <>
          {(previous.audit.warnings.length > 0 || current.audit.warnings.length > 0) && (
            <p role="alert" className="notice">
              Analyse partielle. Vérifiez les fichiers ignorés avant de conclure à un retrait.
            </p>
          )}
          {changes.length === 0 ? (
            <h3 role="status">Aucune différence détectée dans les composants analysés.</h3>
          ) : (
            <Results changes={changes} go={go} />
          )}
          <p className="caption">
            Applications, flux et schémas sont rapprochés par nom ou identifiant. Un renommage peut
            apparaître comme un retrait et un ajout. Un constat disparu peut aussi correspondre à un
            composant supprimé.
          </p>
        </>
      )}
    </section>
  )
}

const kinds = { Application: 'Applications', Flux: 'Flux', Données: 'Données', Variable: 'Variables' }
function Results({ changes, go }: { changes: Change[]; go: Navigate }) {
  const components = changes.filter((c) => c.status !== 'Modification' || c.details.length)
  const findings = changes.filter((c) => c.added.length || c.removed.length || c.score)
  const [audit, select] = useState(!components.length)
  const [kind, pick] = useState('')
  const [filter, show] = useState('Tous')
  const [limit, more] = useState(40)
  const source = audit ? findings : components
  const group = source.filter((c) => !kind || kind === c.kind)
  const visible = group.filter((c) => filter === 'Tous' || filter === c.status)
  const count = (key: 'added' | 'removed') => visible.reduce((n, c) => n + c[key].length, 0)
  function switchTab(audit: boolean) {
    select(audit)
    pick('')
    show('Tous')
    more(40)
  }
  return (
    <>
      <div className="diff-tabs" role="group" aria-label="Contenu de la comparaison">
        <button aria-pressed={!audit} onClick={() => switchTab(false)}>
          <Layers size={17} />
          Composants <b>{components.length}</b>
        </button>
        <button aria-pressed={audit} onClick={() => switchTab(true)}>
          <ListChecks size={17} />
          Constats <b>{findings.reduce((n, c) => n + c.added.length + c.removed.length, 0)}</b>
        </button>
      </div>
      {!source.length ? (
        <p role="status">
          {audit ? 'Aucun changement de constat ou de score.' : 'Aucun changement de composant détecté.'}
        </p>
      ) : (
        <>
          <div className="changes-filter">
            <select
              aria-label="Type de composant"
              value={kind}
              onChange={(e) => {
                pick(e.target.value)
                show('Tous')
                more(40)
              }}
            >
              <option value="">Tous les composants</option>
              {Object.entries(kinds).map(
                ([k, label]) =>
                  source.some((c) => c.kind === k) && (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ),
              )}
            </select>
            {!audit &&
              ['Tous', 'Ajout', 'Modification', 'Retrait'].map((k) => {
                const total = k === 'Tous' ? group.length : group.filter((c) => c.status === k).length
                return (
                  <button
                    className="chip"
                    key={k}
                    aria-pressed={filter === k}
                    disabled={!total}
                    onClick={() => {
                      show(k)
                      more(40)
                    }}
                  >
                    {k}
                    {k !== 'Tous' && total > 1 ? 's' : ''} · {total}
                  </button>
                )
              })}
          </div>
          {audit ? (
            <p role="status">
              Nouveaux constats · {count('added')} · Constats disparus · {count('removed')}
            </p>
          ) : (
            <p>
              Dépliez un composant pour voir les différences. Les expressions sont abrégées et les
              valeurs sensibles restent masquées.
            </p>
          )}
          {visible.slice(0, limit).map((change, i) => (
            <Delta key={[kind, filter, audit, i].join('/')} change={change} audit={audit} go={go} />
          ))}
          {visible.length > limit && (
            <button className="link" onClick={() => more(limit + 40)}>
              Afficher plus
            </button>
          )}
        </>
      )}
    </>
  )
}

function Delta({ change: c, audit, go }: { change: Change; audit: boolean; go: Navigate }) {
  const [open, toggle] = useState(false)
  const [limit, more] = useState(30)
  const n = c.details.length
  return (
    <details className="delta" onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>
        <span data-change={c.status}>{c.status}</span>
        <strong>
          {c.name}
          <small>{c.kind}</small>
        </strong>
        <span className="delta-count">
          {audit
            ? c.score || '+' + c.added.length + ' / −' + c.removed.length
            : n > 0
              ? n + (c.status === 'Modification' ? ' changement' : ' élément') + (n > 1 ? 's' : '')
              : ''}
        </span>
        <ChevronDown size={18} />
      </summary>
      {open && (
        <div>
          {audit ? (
            <>
              {c.added.map((f, i) => (
                <p key={'a' + i}>
                  Nouveau · {f.rule} · {f.title} · {f.path}
                </p>
              ))}
              {c.removed.map((f, i) => (
                <p key={'r' + i}>
                  Disparu · {f.rule} · {f.title} · {f.path}
                </p>
              ))}
            </>
          ) : n ? (
            <>
              <div className="diff-head">
                <strong>Élément</strong>
                <strong>Avant</strong>
                <strong>Après</strong>
              </div>
              {c.details.slice(0, limit).map((d, i) => (
                <DiffLine key={i} detail={d} go={go} />
              ))}
              {n > limit && (
                <button className="link" onClick={() => more(limit + 30)}>
                  Afficher plus de changements
                </button>
              )}
            </>
          ) : (
            <p>{c.target ? 'Composant ajouté à la solution.' : 'Absent de la version actuelle.'}</p>
          )}
          {c.target && (
            <button className="link" onClick={() => go(c.target!)}>
              Ouvrir dans le rapport <ArrowUpRight />
            </button>
          )}
        </div>
      )}
    </details>
  )
}

function DiffLine({ detail: d, go }: { detail: Detail; go: Navigate }) {
  return (
    <div className="diff-line">
      <div>
        {d.target ? (
          <button className="field-jump" onClick={() => go(d.target!)}>
            {d.name}
            <ArrowUpRight size={14} />
          </button>
        ) : (
          <strong>{d.name}</strong>
        )}
        <small>{d.field}</small>
      </div>
      {d.masked ? (
        <span className="masked-diff">Contenu modifié · détail masqué</span>
      ) : (
        <>
          <div className="before">
            <small>Avant</small>
            {d.before ?? 'Absent'}
          </div>
          <div className="after">
            <small>Après</small>
            {d.after ?? 'Absent'}
          </div>
        </>
      )}
    </div>
  )
}
