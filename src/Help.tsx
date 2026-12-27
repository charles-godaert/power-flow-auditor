import { dataRules } from './core/dataRules'
import { useEffect, useRef, useState } from 'react'
import { X, BookOpen, ShieldCheck, HelpCircle, ChevronDown } from 'lucide-react'
import type { Category } from './core/model'
import { appRules } from './core/appRules'
import { rules, penalties } from './core/engine'
import { categories, axes, levels, priorities } from './catalog'

export type Panel = Category | 'rules' | 'guide' | 'privacy' | 'apps' | 'flows'

export function Help({ panel, close }: { panel: Panel; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [filter, setFilter] = useState<Category | 'rules'>(
    panel === 'guide' || panel === 'privacy' || panel === 'apps' || panel === 'flows' ? 'rules' : panel,
  )
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  const groups = [
    { id: 'apps', title: 'Applications · Power Apps', checks: appRules },
    { id: 'flows', title: 'Flux · Power Automate', checks: rules },
    { id: 'data', title: 'Données · Hors notation', checks: dataRules },
  ]
  const guide = panel === 'guide'
  const privacy = panel === 'privacy'
  const Icon = guide ? HelpCircle : privacy ? ShieldCheck : BookOpen
  return (
    <dialog
      aria-labelledby="modal-heading"
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <article className="dialog-body">
        <div className="modal-top">
          <h2 id="modal-heading">
            <Icon size={22} />
            {guide ? 'Guide de démarrage' : privacy ? 'Confidentialité' : 'Règles d’audit'}
          </h2>
          <button className="icon-btn" onClick={close} aria-label="Fermer">
            <X />
          </button>
        </div>
        {guide ? (
          <div className="prose">
            <h3>1. Exportez votre solution</h3>
            <p>
              Dans Power Automate, ouvrez <strong>Solutions</strong>, sélectionnez la solution contenant
              vos flux cloud, puis choisissez <strong>Exporter la solution</strong>. Conservez l’archive
              ZIP intacte. Vous pouvez aussi importer un flux JSON ou télécharger une application canevas
              au format .msapp depuis Power Apps Studio.
            </p>
            <h3>2. Déposez le fichier</h3>
            <p>
              Une même solution peut contenir des flux cloud et des applications canevas. Les fichiers
              .pa.yaml sont acceptés seuls ou dans le dossier Src d’un ZIP.
            </p>
            <p>
              Limites par import : 50 Mio, 25 applications, 16 Mio par source d’application et 64 Mio
              cumulés. Pour les flux, 8 Mio par JSON et 32 Mio cumulés. Au plus 500 définitions, 2 000
              étapes par flux et 20 000 au total. Les ZIP chiffrés ou ZIP64 sont incompatibles.
            </p>
            <h3>3. Vérifiez le rapport</h3>
            <p>
              Commencez par les alertes critiques. Dépliez chaque constat pour localiser l’action et
              consulter la correction proposée. L’onglet Documentation permet d’examiner le diagramme et
              les étapes de chaque flux.
            </p>
            <p>
              Les applications et les flux ont chacun leurs constats et leur score. Dans Applications,
              ouvrez Écrans et contrôles. Dans Données, seules les colonnes personnalisées sont visibles
              au départ. Activez les colonnes préconfigurées ou d’origine indéterminée pour les voir. Si
              les métadonnées sont incomplètes, l’origine estimée est signalée. Les exemples sont
              fictifs. Vous pouvez afficher un extrait CSV ou JSON local, sans connexion à SharePoint ni
              Dataverse.
            </p>
            <p>
              Le score est un indicateur. Vérifiez les constats avec vos données métier et complétez la
              revue par des tests d’exécution et le vérificateur de flux Microsoft.
            </p>
          </div>
        ) : privacy ? (
          <div className="prose">
            <h3>Vos fichiers restent sur votre appareil</h3>
            <p>
              Le navigateur décompresse le fichier et analyse les définitions en mémoire. L’application
              n’envoie ni le fichier ni le rapport à un serveur. Elle n’utilise aucun service d’analyse
              d’audience.
            </p>
            <h3>Utilisation hors ligne</h3>
            <p>
              Après le premier chargement, si le navigateur autorise le cache hors ligne, l’application
              conserve localement ses ressources statiques. Seule votre préférence de thème est
              enregistrée en plus de ces ressources.
            </p>
            <h3>Avant de partager un rapport</h3>
            <p>
              Les formules brutes et les extraits locaux sont exclus des exports. Les noms des flux,
              étapes, applications, contrôles et colonnes restent visibles et peuvent contenir des
              informations métier. Relisez le document avant de le transmettre.
            </p>
            <p>
              Choisissez « Nouvel audit » ou fermez l’onglet pour quitter le rapport. Les fichiers
              téléchargés restent sur votre appareil.
            </p>
          </div>
        ) : (
          <>
            <div className="prose">
              <p>
                Chaque axe part de 100 points par flux ou application. Les constats font baisser la note
                de l’axe concerné, jusqu’à zéro.
              </p>
              <div className="weights">
                {priorities.map((key) => (
                  <span className={'badge ' + key} key={key}>
                    {levels[key].label} −{penalties[key]}
                  </span>
                ))}
              </div>
              <p>
                La note de chaque élément est la moyenne des quatre axes. Chaque rubrique affiche sa
                propre moyenne. Les constats sur les données sont hors notation.
              </p>
            </div>
            <div className="filters">
              {(['rules', ...axes] as const).map((key) => (
                <button
                  key={key}
                  className="chip"
                  aria-pressed={filter === key}
                  onClick={() => setFilter(key)}
                >
                  {key === 'rules' ? 'Toutes' : categories[key].label}
                </button>
              ))}
            </div>
            <div className="rule-list">
              {groups.map((group) => {
                if ((panel === 'apps' || panel === 'flows') && group.id !== panel) return null
                const entries = Object.entries(group.checks).filter(
                  ([, r]) => filter === 'rules' || r.category === filter,
                )
                if (!entries.length) return null
                return (
                  <section key={group.id}>
                    <h3>{group.title}</h3>
                    {entries.map(([id, r]) => (
                      <details key={id}>
                        <summary>
                          <span className={'rule-id ' + r.severity}>{id}</span>
                          {r.title}
                          <ChevronDown size={16} />
                        </summary>
                        <p>
                          <strong>
                            {categories[r.category].label} · {levels[r.severity].label}
                          </strong>{' '}
                          — {r.recommendation}
                        </p>
                      </details>
                    ))}
                  </section>
                )
              })}
            </div>
          </>
        )}
      </article>
    </dialog>
  )
}
