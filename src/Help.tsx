import { useEffect, useRef, useState } from 'react'
import { X, BookOpen, ShieldCheck, HelpCircle, ChevronDown } from 'lucide-react'
import type { Category } from './core/model'
import { rules, penalties } from './core/engine'
import { categories, axes, levels, priorities } from './catalog'

export type Panel = Category | 'rules' | 'guide' | 'privacy'

export function Help({ panel, close }: { panel: Panel; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [filter, setFilter] = useState<Category | 'rules'>(
    panel === 'guide' || panel === 'privacy' ? 'rules' : panel,
  )
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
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
              ZIP intacte. Une définition JSON de flux est aussi acceptée.
            </p>
            <h3>2. Déposez le fichier</h3>
            <p>
              L’application cherche les définitions de flux cloud dans l’archive. Les flux de bureau et
              les autres composants de la solution sont exclus.
            </p>
            <p>
              Limites par import : ZIP de 50 Mio, 8 Mio par JSON et 32 Mio de JSON cumulés. Au plus 500
              définitions, 2 000 étapes par flux et 20 000 au total. Les ZIP chiffrés ou ZIP64 sont
              incompatibles.
            </p>
            <h3>3. Vérifiez le rapport</h3>
            <p>
              Commencez par les alertes critiques. Dépliez chaque constat pour localiser l’action et
              consulter la correction proposée. L’onglet Documentation permet d’examiner le diagramme et
              les étapes de chaque flux.
            </p>
            <p>
              Le score est un indicateur. Vérifiez les constats avec vos données métier et complétez la
              revue par des tests d’exécution et le vérificateur de flux Microsoft.
            </p>
          </div>
        ) : privacy ? (
          <div className="prose">
            <h3>Vos flux restent sur votre appareil</h3>
            <p>
              Le navigateur décompresse le fichier et analyse le JSON en mémoire. L’application n’envoie
              ni le fichier ni le rapport à un serveur. Elle n’utilise aucun service d’analyse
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
              Les entrées brutes sont exclues des exports. Les noms des flux et des étapes restent
              visibles et peuvent contenir des informations métier. Relisez le document avant de le
              transmettre.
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
                Chaque axe part de 100 points par flux. Les constats font baisser la note de l’axe
                concerné, jusqu’à zéro.
              </p>
              <div className="weights">
                {priorities.map((key) => (
                  <span className={'badge ' + key} key={key}>
                    {levels[key].label} −{penalties[key]}
                  </span>
                ))}
              </div>
              <p>
                La note d’un flux est la moyenne des quatre axes. Le score global est la moyenne arrondie
                des notes des flux analysés.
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
              {Object.entries(rules)
                .filter(([, r]) => filter === 'rules' || r.category === filter)
                .map(([id, r]) => (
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
            </div>
          </>
        )}
      </article>
    </dialog>
  )
}
