import { useState } from 'react'
import { ArrowRight, Database, FileUp, Network, Search, X } from 'lucide-react'
import { originLabels } from './core/columns'
import { example, previewRows, type Preview } from './core/preview'
import type { Column, DataSource } from './core/model'
import { AppPicker, type CanvasProps } from './CanvasReport'

export default function DataReport({
  apps,
  app,
  change,
  source,
  choose,
}: CanvasProps & { source: number }) {
  const sources = app.sources
  const [standard, showStandard] = useState(false)
  const [unknown, showUnknown] = useState(false)
  const [checks, showChecks] = useState(false)
  return (
    <div className="documentation apps">
      <div className="doc-select">
        <AppPicker app={app} apps={apps} change={change} />
        <small>
          {sources.length} source{sources.length > 1 ? 's' : ''} dans cette application
        </small>
      </div>
      {!sources.length ? (
        <p className="empty">
          Aucune source identifiable dans les métadonnées ou les formules de cette application.
        </p>
      ) : (
        <>
          <div className="data-settings">
            <div className="data-modes">
              <button className="chip" aria-pressed={!checks} onClick={() => showChecks(false)}>
                Sources
              </button>
              <button className="chip" aria-pressed={checks} onClick={() => showChecks(true)}>
                Constats sur les données · {sources.reduce((n, s) => n + s.findings.length, 0)}
              </button>
            </div>
            {!checks && (
              <div className="column-options">
                <label>
                  <input
                    type="checkbox"
                    checked={standard}
                    onChange={(e) => showStandard(e.target.checked)}
                  />{' '}
                  Afficher les colonnes préconfigurées
                </label>
                {sources.some((s) => s.columns.some((c) => c.origin === 'unknown')) && (
                  <label>
                    <input
                      type="checkbox"
                      checked={unknown}
                      onChange={(e) => showUnknown(e.target.checked)}
                    />{' '}
                    Origine indéterminée
                  </label>
                )}
              </div>
            )}
          </div>
          {checks ? (
            <div className="data-checks">
              <p>
                Ces constats concernent la structure et les usages visibles dans l’export. Ils ne
                modifient aucun score.
              </p>
              {!sources.some((s) => s.findings.length) && <h3>Aucun constat sur les données</h3>}
              {sources.flatMap((s, i) =>
                s.findings.map((f) => (
                  <article key={i + f.rule}>
                    <span className={'badge ' + f.severity}>{f.rule}</span>
                    <div>
                      <strong>
                        {s.name} · {f.title}
                      </strong>
                      <p>
                        {f.detail} {f.recommendation}
                      </p>
                      <button
                        className="link"
                        onClick={() => {
                          choose(i)
                          showChecks(false)
                        }}
                      >
                        Voir la source <ArrowRight />
                      </button>
                    </div>
                  </article>
                )),
              )}
            </div>
          ) : (
            <div className="data-layout">
              <div className="source-list" aria-label="Sources de données">
                {sources.map((s, i) => (
                  <button key={i} aria-pressed={i === source} onClick={() => choose(i)}>
                    <Database size={17} />
                    <span>
                      <b>{s.name}</b>
                      <small>
                        {s.kind} · {s.columns.filter((c) => included(c, standard, unknown)).length} col.
                      </small>
                    </span>
                  </button>
                ))}
              </div>
              <SourceDetail
                key={source}
                standard={standard}
                unknown={unknown}
                source={sources[source]}
                sources={sources}
                choose={choose}
              />
            </div>
          )}
        </>
      )}
    </div>
  )
}
function included(c: Column, standard: boolean, unknown: boolean) {
  return c.origin === 'custom' || (c.origin === 'standard' ? standard : unknown)
}

function SourceDetail({
  standard,
  unknown,
  source,
  sources,
  choose,
}: {
  source: DataSource
  standard: boolean
  unknown: boolean
  sources: DataSource[]
  choose: CanvasProps['choose']
}) {
  const [preview, setPreview] = useState<Preview | null>(null)
  const [error, setError] = useState('')
  const [query, search] = useState('')
  const [limit, more] = useState(40)
  const [grid, showGrid] = useState(true)
  const [busy, loading] = useState(false)
  const columns = [...source.columns].sort((a, b) => Number(!!b.primary) - Number(!!a.primary))
  const available = grid && preview ? preview.columns : columns
  const allowed = available
    .map((column, i) => ({ column, i }))
    .filter(({ column: c }) => included(c, standard, unknown))
  const matched = allowed.filter(({ column: c }) =>
    [c.name, c.logicalName, c.type, c.target]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  )
  const visible = grid ? matched.slice(0, 100) : matched
  async function load(file: File) {
    setError('')
    setPreview(null)
    loading(true)
    try {
      if (file.size > 2 * 1024 * 1024 || !/\.(csv|json)$/i.test(file.name)) throw new Error()
      setPreview(previewRows(await file.text(), /\.csv$/i.test(file.name) ? 'csv' : 'json', columns))
      showGrid(true)
      search('')
    } catch {
      setError(
        'Extrait illisible ou sans colonne commune. Choisissez un CSV avec en-têtes ou un tableau JSON de 2 Mio maximum.',
      )
    } finally {
      loading(false)
    }
  }
  function relation(c: Column) {
    if (!c.target) return '—'
    const target = sources.findIndex((s) =>
      [s.logicalName, s.name].some((n) => n?.toLowerCase() === c.target?.toLowerCase()),
    )
    return target < 0 ? (
      c.target
    ) : (
      <button className="link" onClick={() => choose(target)}>
        {sources[target].name}
        <ArrowRight />
      </button>
    )
  }
  const uses = source.usages
  return (
    <div className="source-detail">
      <div className="data-title">
        <h3>{source.name}</h3>
        <span>
          {source.kind === 'SharePoint'
            ? 'Liste SharePoint'
            : source.kind === 'Dataverse'
              ? 'Table Dataverse'
              : source.kind}
        </span>
        <small>
          {source.inferred ? 'Source déduite des formules' : 'Source déclarée'}
          {source.logicalName ? ' · ' + source.logicalName : ''}
          {available.length > 0 && (
            <>
              {' '}
              · {allowed.length} sur {available.length} colonnes
            </>
          )}
        </small>
      </div>
      {columns.length ? (
        <>
          <div className="data-tools">
            <button className="chip" aria-pressed={grid} onClick={() => showGrid(true)}>
              Aperçu
            </button>
            <button className="chip" aria-pressed={!grid} onClick={() => showGrid(false)}>
              Colonnes et relations
            </button>
            <label className="search">
              <Search size={16} />
              <input
                aria-label="Rechercher une colonne"
                type="search"
                placeholder="Filtrer les colonnes"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </label>
          </div>
          {grid && (
            <div className="data-note">
              <span>
                {preview ? (
                  <>
                    <b>
                      Extrait local · {preview.rows.length} ligne{preview.rows.length > 1 ? 's' : ''}
                    </b>{' '}
                    · 50 maximum, colonnes communes uniquement. Effacé en quittant la source. Exclu des
                    exports.
                  </>
                ) : (
                  <>
                    <b>Exemples fictifs</b> · Aucune connexion au système source. Pour voir vos données,
                    ouvrez un CSV ou JSON local de 2 Mio maximum.
                  </>
                )}
              </span>
              {preview ? (
                <button
                  className="link"
                  onClick={() => {
                    setPreview(null)
                    search('')
                  }}
                >
                  <X />
                  Effacer l’extrait
                </button>
              ) : (
                <label className="link file-button">
                  <FileUp />
                  Ouvrir un extrait
                  <input
                    aria-label="Ouvrir un extrait CSV ou JSON"
                    type="file"
                    accept=".csv,.json"
                    disabled={busy}
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      e.target.value = ''
                      if (file) void load(file)
                    }}
                  />
                </label>
              )}
            </div>
          )}
          {error && <p role="alert">{error}</p>}
          {matched.length > visible.length && (
            <p className="data-note">
              Aperçu limité aux 100 premières colonnes sur {matched.length}. Affinez la recherche ou
              ouvrez « Colonnes et relations ».
            </p>
          )}
          {!allowed.length ? (
            <p className="data-note" role="status">
              Aucune colonne personnalisée identifiée{grid && preview ? ' dans cet extrait' : ''}.{' '}
              {available.some((c) => c.origin === 'standard')
                ? 'Activez « Afficher les colonnes préconfigurées » pour les consulter.'
                : 'Activez « Origine indéterminée » pour consulter les colonnes non classées.'}
            </p>
          ) : !visible.length ? (
            <p>Aucune colonne pour cette recherche.</p>
          ) : (
            <div
              className="data-scroll"
              role="region"
              aria-label={grid ? 'Aperçu des lignes' : 'Structure des données'}
              tabIndex={0}
            >
              {grid ? (
                <table>
                  <thead>
                    <tr>
                      {visible.map(({ column: c, i }) => (
                        <th key={i} scope="col">
                          {c.name}
                          <small>
                            {c.type}
                            {c.inferred ? ' · Déduite' : ''}
                            {c.origin === 'standard'
                              ? ' · Préconfigurée'
                              : c.origin === 'unknown'
                                ? ' · Indéterminée'
                                : ''}
                            {c.estimated ? ' · Origine estimée' : ''}
                            {c.primary ? ' · Clé' : ''}
                            {c.required ? ' · Obligatoire' : ''}
                          </small>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(preview?.rows ?? [null, null, null]).map((row, r) => (
                      <tr key={r}>
                        {visible.map(({ column, i }) => (
                          <td key={i}>{row ? row[i] : example(column, r)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Colonne</th>
                      <th>Type</th>
                      <th>Origine</th>
                      <th>Relation</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map(({ column: c, i }) => (
                      <tr key={i}>
                        <td>
                          <b>{c.name}</b>
                          {c.logicalName !== c.name && <small>{c.logicalName}</small>}
                        </td>
                        <td>
                          {c.type}
                          {c.primary ? ' · Clé' : ''}
                          {c.required ? ' · Obligatoire' : ''}
                        </td>
                        <td>
                          {originLabels[c.origin]}
                          {c.estimated ? ' (estimée)' : ''}
                          <small>{c.inferred ? 'Déduite des formules' : 'Métadonnées'}</small>
                        </td>
                        <td>{relation(c)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </>
      ) : (
        <p className="data-note">
          Aucune colonne identifiable. L’export ne permet pas de reconstituer cette structure.
        </p>
      )}
      <h4>
        <Network size={17} />
        Utilisation dans l’application · {uses.length}
      </h4>
      <div className="usage-list">
        {!uses.length && <p>Aucun accès direct identifié dans les formules analysées.</p>}
        {uses.slice(0, limit).map((u, i) => (
          <div key={i}>
            <span
              className={
                'access ' +
                (u.mode === 'Lecture' ? 'read-access' : u.mode === 'Suppression' ? 'delete-access' : '')
              }
            >
              {u.mode}
            </span>
            <span>{[u.page, u.control, u.property].filter(Boolean).join(' › ')}</span>
          </div>
        ))}
        {uses.length > limit && (
          <button className="link" onClick={() => more(limit + 40)}>
            Afficher plus
          </button>
        )}
      </div>
    </div>
  )
}
