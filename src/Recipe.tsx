import { useMemo, useState } from 'react'
import { ArrowUpRight, FileSpreadsheet, FileText, MessageSquare } from 'lucide-react'
import { download } from './catalog'
import type { Snapshot, Change } from './core/compare'
import { normalize } from './core/explore'
import { recipe, recipeMarkdown, pending, statuses, type Results } from './core/recipe'
import { useView } from './navigation'
import './recipe.css'

export function useRecipe() {
  const [results, setResults] = useState<Results>({})
  const [filter, setFilter] = useState('')
  const [query, search] = useState('')
  const [limit, more] = useState(20)
  return { results, setResults, filter, setFilter, query, search, limit, more }
}

function label({ audit, filename }: Snapshot) {
  return [audit.name, audit.version && 'v' + audit.version, filename].filter(Boolean).join(' · ')
}
export default function Recipe({
  current,
  previous,
  changes,
  run,
}: {
  current: Snapshot
  previous?: Snapshot
  changes?: Change[]
  run: ReturnType<typeof useRecipe>
}) {
  const { go } = useView()
  const { results, setResults, query, search, filter, setFilter, limit, more } = run
  const cases = useMemo(() => recipe(current, changes), [current, changes])
  const partial = current.audit.warnings.length || previous?.audit.warnings.length
  const title =
    (previous ? label(previous) + ' → ' : '') + label(current) + (partial ? ' · Analyse partielle' : '')
  const counts = new Map<string, number>()
  const q = normalize(query)
  const visible: number[] = []
  for (const [i, c] of cases.entries()) {
    const { status } = results[i] ?? pending
    counts.set(status, (counts.get(status) ?? 0) + 1)
    if (
      (!filter || status === filter) &&
      (!q || normalize([c.component, c.location, c.action, c.expected].join(' ')).includes(q))
    )
      visible.push(i)
  }
  const done = cases.length - (counts.get(pending.status) ?? 0)
  const [error, fail] = useState(false)
  async function excel() {
    try {
      fail(false)
      const { recipeExcel } = await import('./core/recipeExcel')
      download(recipeExcel(title, cases, results), 'cahier-de-recette.xlsx')
    } catch {
      fail(true)
    }
  }
  if (!cases.length)
    return (
      <p role="status">
        Aucun scénario proposé pour ces éléments. Les écarts de score ou de métadonnées seuls ne génèrent
        pas de test.
      </p>
    )
  return (
    <section className="recipe" aria-label="Cahier de recette">
      <div className="vrow">
        <h2>Cahier de recette</h2>
        <div className="vtools">
          <button className="chip" onClick={excel} aria-label="Exporter la recette en Excel">
            <FileSpreadsheet size={16} /> Excel
          </button>
          <button
            className="chip"
            aria-label="Exporter la recette en Markdown"
            onClick={() =>
              download(recipeMarkdown(title, cases, results), 'cahier-de-recette.md', 'text/markdown')
            }
          >
            <FileText size={16} /> Markdown
          </button>
        </div>
      </div>
      <p className="subtle">
        {previous
          ? 'Scénarios proposés à partir des changements entre les deux versions.'
          : 'Scénarios proposés pour la solution actuelle. Utilisez Comparer pour cibler les changements.'}{' '}
        Utilisez des données fictives en environnement de test. Exportez vos résultats et commentaires
        avant de changer de fichier.
      </p>
      {error && (
        <p role="alert" className="notice">
          Export Excel impossible. Le cahier reste disponible en Markdown.
        </p>
      )}
      <div className="recipe-progress">
        <strong role="status">
          {done} / {cases.length} {cases.length === 1 ? 'scénario renseigné' : 'scénarios renseignés'}
        </strong>
        <progress value={done} max={cases.length} aria-label="Scénarios renseignés" />
        {statuses.slice(1).map(
          (s) =>
            counts.has(s) && (
              <span key={s} data-status={s}>
                {s} · {counts.get(s)}
              </span>
            ),
        )}
      </div>
      <div className="vrow recipe-filters">
        <input
          aria-label="Rechercher un scénario"
          className="vinput"
          type="search"
          value={query}
          placeholder="Rechercher un scénario…"
          onChange={(e) => {
            search(e.target.value)
            more(20)
          }}
        />
        <select
          aria-label="Filtrer par statut"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value)
            more(20)
          }}
        >
          <option value="">Tous les statuts</option>
          {statuses.map((s) => (
            <option key={s} value={s}>
              {s} · {counts.get(s) ?? 0}
            </option>
          ))}
        </select>
        {(query || filter) && (
          <button
            className="link"
            onClick={() => {
              search('')
              setFilter('')
            }}
          >
            Effacer les filtres
          </button>
        )}
      </div>
      {!visible.length && <p role="status">Aucun scénario pour ces filtres.</p>}
      {visible.slice(0, limit).map((i) => {
        const c = cases[i]
        const result = results[i] ?? pending
        const title = [c.component, c.location].filter(Boolean).join(' › ')
        return (
          <article className="recipe-case" key={i}>
            <div className="vrow">
              <div className="recipe-case-title">
                <small>
                  N° {i + 1} ·{' '}
                  <span data-priority={c.priority}>Priorité {c.priority.toLowerCase()}</span>
                </small>
                {c.target ? (
                  <button className="link" onClick={() => go(c.target!)}>
                    {title}
                    <ArrowUpRight />
                  </button>
                ) : (
                  <strong>{title}</strong>
                )}
              </div>
              <select
                aria-label={'Statut du scénario ' + (i + 1)}
                data-status={result.status}
                value={result.status}
                onChange={(e) => {
                  const status = statuses[e.target.selectedIndex]
                  setResults({ ...results, [i]: { ...result, status } })
                }}
              >
                {statuses.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
            <dl>
              <dt>Action</dt>
              <dd>{c.action}</dd>
              <dt>Résultat attendu</dt>
              <dd>{c.expected}</dd>
            </dl>
            <Comment
              number={i + 1}
              value={result.comment}
              onChange={(comment) => setResults({ ...results, [i]: { ...result, comment } })}
            />
          </article>
        )
      })}
      {visible.length > limit && (
        <button className="link" onClick={() => more(limit + 20)}>
          Afficher la suite · {visible.length - limit}
        </button>
      )}
    </section>
  )
}

function Comment({
  number,
  value,
  onChange,
}: {
  number: number
  value: string
  onChange: (text: string) => void
}) {
  const [open, setOpen] = useState(!!value)
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <MessageSquare size={14} /> Commentaire
      </summary>
      <textarea
        aria-label={'Commentaire du scénario ' + number}
        className="vinput"
        rows={2}
        maxLength={2000}
        placeholder="Résultat observé, anomalie à reproduire…"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </details>
  )
}
