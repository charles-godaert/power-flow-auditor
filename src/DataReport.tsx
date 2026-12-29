import { useView } from './navigation'
import { useState, useRef, useEffect } from 'react'
import { ArrowRight, Check, Copy, Database, FileUp, List, Network, Search, X } from 'lucide-react'
import { included, originLabels } from './core/columns'
import { example, previewRows, type Preview } from './core/preview'
import type { Column, DataSource, DataGroup, Usage } from './core/model'
import { AppPicker, type CanvasProps } from './CanvasReport'
import { SchemaExport } from './Exports'
import { displayName } from './core/labels'

function searchKey(value: string) {
  return value
    .normalize('NFD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
}

export default function DataReport({
  apps,
  app,
  change,
  source,
  choose,
  column,
  impact,
}: CanvasProps<DataGroup> & {
  source: number
  column?: string
  impact: (index: number, column?: string) => void
}) {
  const origin = app.sources[source]?.columns.find((c) => c.logicalName === column)?.origin
  const sources = app.sources
  const { view, visit, edit, go } = useView()
  const {
    standard = origin === 'standard',
    unknown = origin === 'unknown',
    checks = false,
    query = '',
  } = view
  function showChecks(next: boolean) {
    if (checks !== next) visit({ ...view, checks: next })
  }
  const filter = searchKey(query)
  const matches = sources
    .map((s, i) => ({ s, i }))
    .filter(
      ({ s }) =>
        !filter || [s.name, s.logicalName, s.kind].some((n) => n && searchKey(n).includes(filter)),
    )
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = list.current
    const active = box?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!box || !active) return
    const bounds = box.getBoundingClientRect()
    const item = active.getBoundingClientRect()
    if (item.top < bounds.top || item.bottom > bounds.bottom) box.scrollTop += item.top - bounds.top
  }, [source, checks, filter])
  return (
    <div className="documentation apps">
      <div className="doc-select">
        <AppPicker app={app} apps={apps} change={change} />
        <small>
          {sources.length} source{sources.length > 1 ? 's' : ''}{' '}
          {app.id === 'tables' ? 'dans la solution' : 'dans cette application'}
        </small>
        {sources.length > 0 && !checks && (
          <SchemaExport
            key={[standard, unknown].join()}
            app={app}
            standard={standard}
            unknown={unknown}
          />
        )}
      </div>
      {!sources.length ? (
        <p className="empty">Aucune source de données externe identifiée pour cette application.</p>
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
                    onChange={(e) => edit({ standard: e.target.checked })}
                  />{' '}
                  Afficher les colonnes préconfigurées
                </label>
                {sources.some((s) => s.columns.some((c) => c.origin === 'unknown')) && (
                  <label>
                    <input
                      type="checkbox"
                      checked={unknown}
                      onChange={(e) => edit({ unknown: e.target.checked })}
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
                        {displayName(s.name)} · {f.title}
                      </strong>
                      <p>
                        {f.detail} {f.recommendation}
                      </p>
                      <button className="link" onClick={() => choose(i)}>
                        Voir la source <ArrowRight />
                      </button>
                    </div>
                  </article>
                )),
              )}
            </div>
          ) : (
            <div className="data-layout">
              <aside className="source-picker" aria-label="Sources de données">
                {sources.length > 1 && (
                  <label className="search">
                    <Search size={16} />
                    <input
                      type="search"
                      aria-label="Rechercher une source"
                      placeholder="Rechercher une source"
                      value={query}
                      onChange={(e) => {
                        const query = e.target.value
                        const key = searchKey(query)
                        const match = (s: DataSource) =>
                          [s.name, s.logicalName, s.kind].some((n) => n && searchKey(n).includes(key))
                        const index = sources.findIndex(match)
                        if (index >= 0 && !match(sources[source]))
                          edit({
                            query,
                            columns: undefined,
                            limit: undefined,
                            target: { scope: 'data', id: app.id, index },
                          })
                        else edit({ query })
                      }}
                    />
                  </label>
                )}
                <div className="source-list" ref={list}>
                  {matches.map(({ s, i }) => {
                    const Icon = s.kind === 'SharePoint' ? List : Database
                    const count = s.columns.filter((c) => included(c, standard, unknown)).length
                    return (
                      <button
                        key={i}
                        title={s.name}
                        aria-pressed={i === source}
                        onClick={() => {
                          if (i !== source) choose(i)
                        }}
                      >
                        <Icon size={17} />
                        <span>
                          <b>{displayName(s.name)}</b>
                          <small>
                            {s.kind} · {count} colonne{count > 1 ? 's' : ''}
                          </small>
                        </span>
                      </button>
                    )
                  })}
                  {!matches.length && (
                    <p className="no-sources" role="status">
                      Aucune source trouvée.
                    </p>
                  )}
                </div>
              </aside>
              {!!matches.length && (
                <SourceDetail
                  key={source}
                  column={column}
                  impact={(c) => impact(source, c)}
                  locate={(u) => go({ scope: 'apps', id: app.id, location: u })}
                  standalone={app.id === 'tables'}
                  standard={standard}
                  unknown={unknown}
                  source={sources[source]}
                  sources={sources}
                  choose={(index) =>
                    visit(
                      {
                        ...view,
                        query: '',
                        columns: undefined,
                        limit: undefined,
                        target: { scope: 'data', id: app.id, index },
                      },
                      'target',
                    )
                  }
                />
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}

function SourceName({ source }: { source: DataSource }) {
  const [copyState, setCopyState] = useState<'ready' | 'copied' | 'manual'>('ready')
  const name = displayName(source.name)
  async function copy() {
    try {
      await navigator.clipboard.writeText(source.name)
      setCopyState('copied')
    } catch {
      setCopyState('manual')
    }
  }
  return (
    <>
      <h3>{name}</h3>
      {name !== source.name && (
        <div className="source-original">
          <code>{source.name}</code>
          <button
            className="link"
            onClick={copy}
            aria-label={copyState === 'copied' ? 'Nom copié' : 'Copier le nom exact'}
            title="Copier le nom exact"
          >
            {copyState === 'copied' ? <Check /> : <Copy />}
          </button>
          {copyState === 'manual' && <small role="status">Sélectionnez le nom pour le copier.</small>}
        </div>
      )}
    </>
  )
}

function SourceDetail({
  standard,
  unknown,
  source,
  sources,
  choose,
  column,
  impact,
  standalone,
  locate,
}: {
  locate: (usage: Usage) => void
  column?: string
  standalone: boolean
  impact: (column?: string) => void
  source: DataSource
  standard: boolean
  unknown: boolean
  sources: DataSource[]
  choose: CanvasProps['choose']
}) {
  const [preview, setPreview] = useState<Preview | null>(null)
  const [error, setError] = useState('')
  const { view, edit, visit } = useView()
  const { columns: query = column ?? '', limit = 40, grid = !column } = view
  function showGrid(next: boolean) {
    if (next !== grid) visit({ ...view, grid: next })
  }
  function search(text: string) {
    edit({ columns: text })
  }
  const [busy, loading] = useState(false)
  const columns = [...source.columns].sort((a, b) => Number(!!b.primary) - Number(!!a.primary))
  const available = grid && preview ? preview.columns : columns
  const allowed = available
    .map((column, i) => ({ column, i }))
    .filter(({ column: c }) => included(c, standard, unknown))
  const filter = searchKey(query)
  const matched = allowed.filter(
    ({ column: c }) =>
      !filter ||
      [c.name, c.logicalName, c.type, c.target].some((n) => n && searchKey(n).includes(filter)),
  )
  const visible = grid ? matched.slice(0, 100) : matched
  async function load(file: File) {
    setError('')
    setPreview(null)
    loading(true)
    try {
      if (file.size > 2 * 1024 * 1024 || !/\.(csv|json)$/i.test(file.name)) throw new Error()
      setPreview(previewRows(await file.text(), /\.csv$/i.test(file.name) ? 'csv' : 'json', columns))
      edit({ grid: true, columns: '' })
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
        {displayName(sources[target].name)}
        <ArrowRight />
      </button>
    )
  }
  const uses = source.usages
  return (
    <div className="source-detail">
      <div className="data-title">
        <span className="source-kind">
          {source.kind === 'SharePoint'
            ? 'Liste SharePoint'
            : source.kind === 'Dataverse'
              ? 'Table Dataverse'
              : source.kind}
        </span>
        <SourceName source={source} />
        <button className="link" onClick={() => impact()}>
          <Network />
          Voir l’impact
        </button>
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
                      <th>Impact</th>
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
                        <td>
                          <button
                            className="link"
                            aria-label={'Impact de ' + c.name}
                            onClick={() => impact(c.logicalName)}
                          >
                            Voir <ArrowRight />
                          </button>
                        </td>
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
      {!standalone && (
        <>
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
                    (u.mode === 'Lecture'
                      ? 'read-access'
                      : u.mode === 'Suppression'
                        ? 'delete-access'
                        : '')
                  }
                >
                  {u.mode}
                </span>
                <button className="link" onClick={() => locate(u)}>
                  {[u.page, u.control, u.property].filter(Boolean).join(' › ')}
                  <ArrowRight />
                </button>
              </div>
            ))}
            {uses.length > limit && (
              <button className="link" onClick={() => edit({ limit: limit + 40 })}>
                Afficher plus
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )
}
