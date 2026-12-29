import { useState } from 'react'
import {
  ArrowUpRight,
  FileText,
  CodeXml,
  ListChecks,
  LayoutDashboard,
  Rocket,
  Workflow,
  Database,
  PanelsTopLeft,
  Link2,
  Plug,
  SlidersHorizontal,
  TriangleAlert,
  ScanSearch,
} from 'lucide-react'
import { normalize, type Explorer } from './core/explore'
import { functionalGuide, type Entry, type Insights } from './core/insights'
import type { Snapshot } from './core/compare'
import { useView, type View } from './navigation'
import { download } from './catalog'
import { levels } from './catalog'

function Rows({ items, empty, step = 5 }: { items: Entry[]; empty: string; step?: number }) {
  const { go } = useView()
  const [n, set] = useState(step)
  return (
    <>
      {!items.length && <p className="subtle">{empty}</p>}
      {items.slice(0, n).map((r, i) => (
        <button key={i} className="vitem" onClick={() => go(r.target)}>
          {'severity' in r && (
            <span className={'badge ' + r.severity}>
              {levels[r.severity as keyof typeof levels].label}
            </span>
          )}
          <span>
            <strong>{r.name}</strong>
            <small>{r.detail}</small>
          </span>
          <ArrowUpRight size={16} />
        </button>
      ))}
      {items.length > n && (
        <button className="link" onClick={() => set(n + 20)}>
          Afficher la suite · {items.length - n}
        </button>
      )}
    </>
  )
}
function Block({
  title,
  icon: Icon,
  items,
  empty = 'Aucun élément repéré.',
}: {
  title: string
  icon: typeof Database
  items: Entry[]
  empty?: string
}) {
  return (
    <section className="vblock">
      <h3>
        <Icon size={18} />
        {title} <small>{items.length}</small>
      </h3>
      <Rows items={items} empty={empty} />
    </section>
  )
}
export default function Overview({
  snapshot,
  explorer,
  info,
  checked,
  check,
}: {
  snapshot: Snapshot
  explorer: Explorer
  info: Insights
  checked: number[]
  check: (n: number[]) => void
}) {
  const { view, visit, edit, go } = useView()
  const { audit } = snapshot
  const { overview: tab = 'summary', fxQuery = '', fxApp = '', limit = 40 } = view
  const q = normalize(fxQuery)
  const fx =
    tab === 'fx'
      ? info.formulas.filter((f) => (!fxApp || fxApp === f.app) && (!q || f.keywords.includes(q)))
      : []
  const tabs = [
    { id: 'summary', name: 'Synthèse', Icon: LayoutDashboard },
    ...(audit.apps?.length ? [{ id: 'fx', name: 'Power Fx', Icon: CodeXml }] : []),
    { id: 'review', name: 'À vérifier', Icon: ScanSearch },
    { id: 'deploy', name: 'Mise en production', Icon: Rocket },
  ]
  const nodes = [...explorer.nodes.values()]
  const sources = nodes.filter((n) => n.kind === 'Données')
  const picked = view.sourceKind
  const flowOnly = sources.filter((n) => !n.target).length
  const inventory = nodes
    .filter((n) => n.kind === 'Application' || n.kind === 'Flux' || n.kind === 'Données')
    .map((n) => ({
      name: n.name,
      detail: n.subtitle,
      target: n.target ?? { scope: 'map' as const, id: n.id },
    }))
  const overview = (overview: View['overview']) => visit({ ...view, overview })
  const reviewCount = info.unused.length + info.fixed.length + info.unresolved.length
  return (
    <section className="card overview-panel">
      <div className="vrow">
        <div className="vtools overview-tabs">
          {tabs.map(({ id, name, Icon }) => (
            <button
              key={id}
              aria-pressed={tab === id}
              onClick={() => tab !== id && overview(id as View['overview'])}
            >
              <Icon size={17} />
              {name}
              {id === 'review' && reviewCount > 0 && <b>{reviewCount}</b>}
            </button>
          ))}
        </div>
        <button
          className="link"
          onClick={() =>
            download(
              functionalGuide(snapshot, explorer, info, checked),
              'documentation-fonctionnelle.md',
              'text/markdown',
            )
          }
        >
          <FileText size={17} />
          Documentation fonctionnelle
        </button>
      </div>
      {tab === 'summary' && (
        <>
          <div className="vstats">
            {[
              {
                Icon: PanelsTopLeft,
                label: 'Applications',
                value: audit.apps?.length ?? 0,
                scope: 'apps',
              },
              { Icon: Workflow, label: 'Flux', value: audit.flows.length, scope: 'flows' },
              {
                Icon: Database,
                label: 'Listes SharePoint',
                value: sources.filter((s) => s.subtitle.startsWith('SharePoint')).length,
                scope: 'data',
              },
              {
                Icon: Database,
                label: 'Tables Dataverse',
                value: sources.filter((s) => s.subtitle.startsWith('Dataverse')).length,
                scope: 'data',
              },
            ].map(({ Icon, label, value, scope }) => (
              <button
                key={label}
                aria-expanded={scope === 'data' ? !!picked && label.includes(picked) : undefined}
                disabled={!value}
                onClick={() => {
                  if (scope === 'data') {
                    const kind = label.includes('SharePoint') ? 'SharePoint' : 'Dataverse'
                    edit({ sourceKind: picked === kind ? undefined : kind })
                  } else visit({ scope: scope === 'flows' ? 'flows' : 'apps' }, 'section')
                }}
              >
                <Icon size={19} />
                <strong>{value}</strong>
                <span>{label}</span>
              </button>
            ))}
          </div>
          {picked && (
            <section className="vblock">
              <div className="vrow">
                <h3>{picked}</h3>
                <button className="link" onClick={() => edit({ sourceKind: undefined })}>
                  Fermer
                </button>
              </div>
              <Rows
                items={inventory.filter((r) => r.detail.startsWith(picked))}
                step={15}
                empty="Aucune source"
              />
            </section>
          )}
          {!!flowOnly && (
            <p className="subtle">
              Ces totaux incluent {flowOnly} source{flowOnly > 1 ? 's' : ''} citée
              {flowOnly > 1 ? 's' : ''} uniquement dans les flux. La rubrique Données présente les
              schémas disponibles.
            </p>
          )}
          <div className="vgrid">
            <Block
              title="Constats prioritaires"
              icon={TriangleAlert}
              items={info.findings}
              empty="Aucun constat dans les éléments analysés."
            />
            <Block title="Composants les plus utilisés" icon={Link2} items={info.popular} />
            <Block title="Connecteurs" icon={Plug} items={info.connectors} />
            <Block title="Variables et paramètres" icon={SlidersHorizontal} items={info.variables} />
          </div>
          <details>
            <summary>Inventaire complet · {inventory.length}</summary>
            <Rows step={25} items={inventory} empty="Aucun composant" />
          </details>
        </>
      )}
      {tab === 'fx' && (
        <>
          <h2>Explorateur Power Fx</h2>
          <p className="subtle">
            Recherchez une propriété, un contrôle, une fonction ou une variable. Les aperçus abrègent les
            expressions et masquent les chaînes de texte.
          </p>
          <div className="vrow">
            <input
              className="vinput"
              type="search"
              aria-label="Rechercher dans Power Fx"
              placeholder="Ex. Patch, OnSelect, colClients…"
              value={fxQuery}
              onChange={(e) => edit({ fxQuery: e.target.value, limit: 40 })}
            />
            <select
              aria-label="Filtrer par application"
              value={fxApp}
              onChange={(e) => edit({ fxApp: e.target.value, limit: 40 })}
            >
              <option value="">Toutes les applications</option>
              {audit.apps?.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <small role="status">
              {fx.length} résultat{fx.length > 1 ? 's' : ''}
            </small>
          </div>
          {fx.slice(0, limit).map((f, i) => (
            <button className="vitem fx-row" key={i} onClick={() => go(f.target)}>
              <span>
                <small>{f.detail}</small>
                <strong>{f.name}</strong>
              </span>
              <code>{f.preview || 'Expression masquée ou trop longue'}</code>
              <ArrowUpRight size={16} />
            </button>
          ))}
          {!fx.length && <p>Aucune formule trouvée. Essayez le nom d’un contrôle ou d’une propriété.</p>}
          {fx.length > limit && (
            <button className="link" onClick={() => edit({ limit: limit + 40 })}>
              Afficher la suite
            </button>
          )}
        </>
      )}
      {tab === 'review' && (
        <>
          <h2>Points à vérifier</h2>
          <p className="subtle">
            Ces indices sont hors score. Confirmez les usages dynamiques et les références externes avant
            toute suppression. Les valeurs fixes sont masquées.
          </p>
          <div className="vgrid">
            <Block title="Valeurs en dur" icon={SlidersHorizontal} items={info.fixed} />
            <Block title="Potentiellement inutilisés" icon={ScanSearch} items={info.unused} />
            {!!info.unresolved.length && (
              <Block title="Appels non résolus" icon={Link2} items={info.unresolved} />
            )}
          </div>
        </>
      )}
      {tab === 'deploy' && (
        <>
          <div className="vrow">
            <h2>Préparer la mise en production</h2>
            <strong>
              {checked.length} / {info.checks.length} vérifications
            </strong>
          </div>
          <progress value={checked.length} max={info.checks.length} />
          <p className="subtle">
            Cochez les vérifications effectuées. Votre progression reste dans cet audit et figure dans la
            documentation fonctionnelle. Aucun déploiement n’est lancé.
          </p>
          {info.checks.map((c, i) => (
            <label className="vcheck" key={i}>
              <input
                type="checkbox"
                checked={checked.includes(i)}
                onChange={(e) =>
                  check(e.target.checked ? [...checked, i] : checked.filter((v) => v !== i))
                }
              />
              <span>
                <strong>{c.title}</strong>
                <small>{c.detail}</small>
              </span>
            </label>
          ))}
          <button className="link" onClick={() => overview('review')}>
            <ListChecks size={17} />
            Examiner les points à vérifier
          </button>
        </>
      )}
    </section>
  )
}
