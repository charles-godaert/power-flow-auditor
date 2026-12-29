import { useState, useEffect, useMemo, useRef } from 'react'
import {
  ClipboardCheck,
  Layers,
  ListChecks,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  GitCompareArrows,
  Upload,
  X,
} from 'lucide-react'
import Recipe, { useRecipe } from './Recipe'
import { compare, type Snapshot, type Change, type Detail } from './core/compare'
import { download } from './catalog'
import { findingTarget, normalize } from './core/explore'
import type { Finding } from './core/model'
import { md } from './core/documentation'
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
  const [version, refresh] = useState(0)
  const [previous, set] = useState<Snapshot>()
  const [file, load] = useState<File | null>(null)
  const [error, fail] = useState('')
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!file) return
    return auditTask(
      file,
      (snapshot) => {
        refresh((n) => n + 1)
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
            Comparez les composants et les constats, puis préparez votre cahier de recette. Les fichiers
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
          <Results key={version} changes={changes} go={go} previous={previous} current={current} />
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
function Results({
  changes,
  go,
  previous,
  current,
}: {
  changes: Change[]
  go: Navigate
  previous: Snapshot
  current: Snapshot
}) {
  const run = useRecipe()
  const [testing, setTesting] = useState(false)
  const components = changes.filter((c) => c.status !== 'Modification' || c.details.length)
  const findings = changes.filter((c) => c.added.length || c.removed.length || c.score)
  const [audit, select] = useState(!components.length)
  const [kind, pick] = useState('')
  const [filter, show] = useState('Tous')
  const [limit, more] = useState(40)
  const [query, search] = useState('')
  const [hide, hideTechnical] = useState(false)
  const [batch, expand] = useState({ id: 0, open: false })
  const q = normalize(query)
  const match = (...words: (string | undefined)[]) => normalize(words.join(' ')).includes(q)
  const source = (testing ? [] : audit ? findings : components).flatMap((c) => {
    const all = !q || match(c.name, c.kind, c.status)
    if (audit) {
      if (all) return [c]
      const matches = (f: Finding) => match(f.path, f.rule, f.title)
      const added = c.added.filter(matches)
      const removed = c.removed.filter(matches)
      return added.length || removed.length ? [{ ...c, added, removed }] : []
    }
    const details = c.details.filter(
      (d) => (!hide || !d.technical) && (all || match(d.name, d.field, d.before, d.after)),
    )
    return details.length || (!c.details.length && all) ? [{ ...c, details }] : []
  })
  const group = source.filter((c) => !kind || kind === c.kind)
  const visible = group.filter((c) => filter === 'Tous' || filter === c.status)
  const count = (key: 'added' | 'removed') => visible.reduce((n, c) => n + c[key].length, 0)
  function switchTab(audit: boolean) {
    setTesting(false)
    select(audit)
    search('')
    expand({ id: batch.id + 1, open: false })
    pick('')
    show('Tous')
    more(40)
  }
  return (
    <>
      {changes.length > 0 && (
        <div className="diff-tabs" role="group" aria-label="Contenu de la comparaison">
          <button aria-pressed={!testing && !audit} onClick={() => switchTab(false)}>
            <Layers size={17} />
            Composants <b>{components.length}</b>
          </button>
          <button aria-pressed={!testing && audit} onClick={() => switchTab(true)}>
            <ListChecks size={17} />
            Constats <b>{findings.reduce((n, c) => n + c.added.length + c.removed.length, 0)}</b>
          </button>
          <button aria-pressed={testing} onClick={() => setTesting(true)} aria-label="Cahier de recette">
            <ClipboardCheck size={17} /> Recette
          </button>
        </div>
      )}
      {!testing && (
        <div className="vrow diff-exports">
          <strong>Rapport comparatif complet</strong>
          <div className="vtools">
            <button className="chip" onClick={() => exportChanges(previous, current, changes, false)}>
              Markdown
            </button>
            <button className="chip" onClick={() => exportChanges(previous, current, changes, true)}>
              JSON
            </button>
          </div>
        </div>
      )}
      {!changes.length ? (
        <h3 role="status">Aucune différence détectée dans les composants analysés.</h3>
      ) : testing ? (
        <Recipe current={current} previous={previous} changes={changes} run={run} />
      ) : !(audit ? findings : components).length ? (
        <p role="status">
          {audit ? 'Aucun changement de constat ou de score.' : 'Aucun changement de composant détecté.'}
        </p>
      ) : (
        <>
          <div className="vrow diff-search">
            <input
              type="search"
              className="vinput"
              aria-label="Rechercher dans les différences"
              placeholder="Rechercher dans les différences…"
              value={query}
              onChange={(e) => {
                search(e.target.value)
                show('Tous')
                pick('')
                more(40)
              }}
            />
            {!audit && (
              <label>
                <input
                  type="checkbox"
                  checked={hide}
                  onChange={(e) => {
                    hideTechnical(e.target.checked)
                    pick('')
                    show('Tous')
                  }}
                />{' '}
                Masquer les changements techniques
              </label>
            )}
            <div className="vtools">
              <button className="link" onClick={() => expand({ open: true, id: batch.id + 1 })}>
                Tout déplier
              </button>
              <button className="link" onClick={() => expand({ open: false, id: batch.id + 1 })}>
                Tout replier
              </button>
            </div>
          </div>
          {!audit && (
            <div className="vtools category-counts">
              <button
                className="chip"
                aria-pressed={!kind}
                onClick={() => {
                  pick('')
                  show('Tous')
                  more(40)
                }}
              >
                Tous les composants · {source.length}
              </button>
              {Object.entries(kinds).map(([k, label]) => {
                const n = source.filter((c) => c.kind === k).length
                return (
                  n > 0 && (
                    <button
                      className="chip"
                      key={k}
                      aria-pressed={kind === k}
                      onClick={() => {
                        pick(kind === k ? '' : k)
                        show('Tous')
                        more(40)
                      }}
                    >
                      {label} · {n}
                    </button>
                  )
                )
              })}
            </div>
          )}
          <div className="changes-filter">
            <select
              aria-label="Type de composant"
              className={audit ? '' : 'compact-kind'}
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
                      {label} · {source.filter((c) => c.kind === k).length}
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
          {!visible.length && <p role="status">Aucune différence pour ces filtres.</p>}
          {visible.slice(0, limit).map((change, i) => (
            <Delta
              key={[kind, filter, audit, batch.id, change.name, change.kind, i].join('/')}
              initial={batch.open}
              change={change}
              audit={audit}
              go={go}
            />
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

function Delta({
  change: c,
  audit,
  go,
  initial,
}: {
  change: Change
  audit: boolean
  go: Navigate
  initial: boolean
}) {
  const [open, toggle] = useState(initial)
  const [limit, more] = useState(30)
  const n = c.details.length
  return (
    <details className="delta" open={open} onToggle={(e) => toggle(e.currentTarget.open)}>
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
              {c.added.map((f, i) => {
                const target =
                  c.target && (f.location || f.stepId) ? findingTarget(c.target.id, f) : c.target
                return (
                  <p key={'a' + i}>
                    Nouveau · {f.rule} · {f.title}
                    {target ? (
                      <button
                        className="field-jump"
                        aria-label={'Voir dans le rapport · ' + f.rule + ' · ' + f.path}
                        onClick={() => go(target)}
                      >
                        {f.path}
                        <ArrowUpRight size={14} />
                      </button>
                    ) : (
                      ' · ' + f.path
                    )}
                  </p>
                )
              })}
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

function exportChanges(before: Snapshot, after: Snapshot, changes: Change[], json: boolean) {
  function label(s: Snapshot) {
    return [s.audit.name, s.audit.version, s.filename].filter(Boolean).join(' · ')
  }
  const previous = label(before),
    current = label(after)
  const warnings = [...before.audit.warnings, ...after.audit.warnings]
  if (json) {
    download(
      JSON.stringify({ previous, current, warnings, changes }, null, 2),
      'comparaison.json',
      'application/json',
    )
    return
  }
  const lines = [
    '# Comparaison des versions',
    '',
    md(previous) + ' → ' + md(current),
    '',
    ...warnings.map((w) => '> ' + md(w)),
  ]
  if (!changes.length) lines.push('Aucune différence détectée.')
  for (const c of changes) {
    lines.push('', '## ' + [c.kind, c.name, c.status].map(md).join(' · '), '')
    if (c.score) lines.push('Score ' + md(c.score), '')
    for (const d of c.details)
      lines.push(
        '- ' +
          md(d.name) +
          ' · ' +
          md(d.field) +
          ' — ' +
          (d.masked
            ? 'Contenu modifié, détail masqué'
            : md(d.before ?? 'Absent') + ' → ' + md(d.after ?? 'Absent')),
      )
    for (const [name, list] of [
      ['Nouveau', c.added],
      ['Disparu', c.removed],
    ] as const)
      for (const f of list) lines.push('- ' + [name, f.rule, f.title, f.path].map(md).join(' · '))
  }
  download(lines.join('\n'), 'comparaison.md', 'text/markdown')
}
