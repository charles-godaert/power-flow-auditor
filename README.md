# Power Platform Auditor

[Read in English](README.en.md) · [Journal des versions](CHANGELOG.md) · [Contribuer](CONTRIBUTING.md)

[**Ouvrir l’application**](https://charles-godaert.github.io/power-flow-auditor/) · [Licence MIT](LICENSE) · [Tests et déploiement](https://github.com/charles-godaert/power-flow-auditor/actions/workflows/pages.yml)

Auditez vos flux cloud Power Automate et vos applications canevas Power Apps. Déposez une solution ZIP, une définition de flux JSON ou un fichier Power Apps. Le rapport donne une note sur 100, localise les risques et documente les dépendances et les sources de données.

**Le fichier reste dans le navigateur.** Aucun compte, aucune API payante et aucune télémétrie applicative. L’interface, les polices et Mermaid sont servis ensemble.

![Accueil de Power Platform Auditor avec la zone d’import et les quatre axes de contrôle](docs/accueil.png)

## Auditer des flux Power Automate

1. Dans Power Automate, exportez une solution contenant vos flux cloud, puis déposez le ZIP intact dans l’application. Pour un essai sans données métier, sélectionnez **Essayer la démo**.
2. Sélectionnez **Flux**. Dans **Constats**, filtrez par flux, axe ou gravité. Dépliez une ligne pour voir son chemin, le motif du signalement et la recommandation.
3. Dans **Liste des flux**, comparez les notes. Dans **Documentation**, inspectez les dépendances, les branches, les connecteurs et les opérations.
4. **Exporter** propose un rapport Markdown avec diagrammes Mermaid et un fichier JSON de résultats. Chaque diagramme est aussi disponible en SVG ou en source Mermaid.

La démo crée en mémoire une archive synthétique avec une application canevas, quatre sources et trois flux totalisant 18 actions. Elle passe par le même import que les fichiers utilisateur. Elle ne sert pas au déploiement dans Power Platform.

![Exemple de rapport sur les trois flux de démonstration](docs/rapport.png)

## Auditer une application Power Apps

1. Dans Power Apps Studio, téléchargez l’application canevas au format `.msapp`. Vous pouvez aussi déposer une solution ZIP contenant plusieurs applications et des flux, ou choisir **Essayer la démo**.
2. Dans **Applications**, ouvrez **Constats**. Les règles `APP-01` à `APP-08` localisent les contrôles génériques, les copies potentiellement incomplètes, les appels en boucle, les secrets potentiels, les erreurs non traitées, les suppressions sans restriction, la navigation au démarrage et les liens HTTP.
3. Dans **Écrans et contrôles**, choisissez une application et un écran. Le diagramme relie les écrans aux sources. La liste montre les contrôles et les propriétés analysées. Sélectionnez une source pour voir ses usages.
4. Dans **Données**, choisissez une liste SharePoint Online, une table Dataverse ou une collection. **Colonnes et relations** indique les noms techniques, les types, les clés, les champs obligatoires et les références disponibles. Dans la démo, suivez le lien de **Clients** vers **Contacts**.

![Carte de navigation entre les écrans et les sources Power Apps](docs/application.png)

![Aperçu de la liste SharePoint fictive Demandes et des contrôles qui la lisent ou la modifient](docs/donnees.png)

### Choisir les colonnes affichées

**Données** affiche par défaut les colonnes personnalisées. Cochez **Afficher les colonnes préconfigurées** pour retrouver, par exemple, les champs ID, Titre et Créé par. La sélection agit sur l’aperçu, les extraits locaux et le schéma. Les rapports exportés conservent toutes les colonnes identifiées.

L’auditeur utilise notamment les attributs [IsCustomAttribute de Dataverse](https://learn.microsoft.com/en-us/dotnet/api/microsoft.xrm.sdk.metadata.attributemetadata?view=dataverse-sdk-latest) et [FromBaseType de SharePoint](https://learn.microsoft.com/en-us/previous-versions/office/sharepoint-csom/ee541663%28v%3Doffice.15%29). Quand ils manquent, il estime l’origine à partir du nom technique. Le titre renommé d’une liste garde ainsi son nom interne `Title`. Les champs non classés restent masqués jusqu’à l’activation de **Origine indéterminée**. Ce classement ne permet pas de connaître l’auteur de la colonne.

**Constats sur les données** signale les structures indisponibles, les origines à confirmer et les sources sans utilisation directe détectée. Ces trois contrôles sont indépendants des notes des applications et des flux.

### D’où viennent les données ?

Le schéma est partiel. L’auditeur combine les métadonnées de l’export avec les références Power Fx, notamment `Items`, `DataSource`, `ThisItem`, `DataField`, `Filter` et `Patch`. Il indique les colonnes déduites. Les alias, les formules dynamiques et les relations absentes de l’export peuvent échapper à la détection. Les connexions ne sont jamais ouvertes.

**Les trois lignes par défaut sont fictives.** Pour afficher vos propres lignes, choisissez **Ouvrir un extrait** avec un CSV UTF-8 à en-têtes (virgule, point-virgule ou tabulation) ou un JSON (tableau d’objets ou propriété `value`). La grille associe les en-têtes aux noms techniques ou affichés. Elle garde les colonnes communes et montre jusqu’à 50 lignes, 100 colonnes à la fois et 160 caractères par cellule. Filtrez les colonnes pour voir les autres. L’extrait de 2 Mio maximum reste en mémoire dans cette vue. Changer de source ou quitter l’onglet Données le retire. Aucun extrait ni exemple n’entre dans les exports.

## Interpréter le score

| Axe         | Contrôles sur les flux                                                                                                                   |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Qualité     | Noms génériques, blocs vides, plus de 50 actions                                                                                         |
| Performance | Boucles imbriquées, lectures statiques dans une boucle, listes sans filtre ni limite, requêtes identiques                                |
| Sécurité    | Secrets potentiels dans les entrées ou paramètres, URL HTTP, adresses e-mail fixes                                                       |
| Fiabilité   | Appels sans branche d’échec explicite, dépendances invalides, nouvelles tentatives désactivées, boucle sans borne, définition incomplète |

Chaque axe commence à 100 points pour chaque flux ou application. Un constat critique retire 48 points à cet axe, un avertissement 16 et une information 4. Le minimum est zéro. Les quatre axes ont le même poids. Les rubriques **Applications** et **Flux** ont chacune leurs constats, filtres et moyenne arrondie. Sélectionnez un élément pour afficher sa note. Un import partiel déclenche un avertissement.

Ces pondérations sont propres au projet. Un risque critique peut coexister avec une bonne moyenne. **Vérifiez les alertes critiques avant de décider d’une mise en production.** Une lecture répétée peut, par exemple, être volontaire. Une branche configurée pour un échec ne prouve pas qu’elle corrige le problème.

Le moteur examine la définition statique. Il n’exécute ni flux ni formule Power Fx, ne vérifie ni les droits, ni les connexions réelles, ni les stratégies DLP. Il peut manquer un secret ou produire un faux positif. Utilisez-le en complément du vérificateur de flux Microsoft et des tests d’exécution.

## Confidentialité et fonctionnement hors ligne

Le premier chargement du site nécessite une connexion. Le service worker de production précache uniquement les ressources du site. Une fois le cache initialisé, l’application peut être rouverte hors connexion, y compris pour générer un diagramme. Une mise à jour prend effet après fermeture des onglets de la version précédente. La navigation privée ou les restrictions de stockage peuvent désactiver ce cache.

Le navigateur transmet le fichier à un Web Worker local. Celui-ci vérifie les limites, lit les définitions et renvoie un modèle réduit à l’interface. Les entrées brutes, les expressions et les URL d’appel sont exclues des exports. Les libellés, chemins d’actions, noms de contrôles, de tables et de colonnes peuvent être confidentiels. **Relisez chaque export avant de le partager.**

Le rapport n’est pas enregistré par l’application. **Nouvel audit** quitte le rapport courant. Seuls les fichiers que vous téléchargez, le cache des ressources statiques et la préférence de thème persistent. Comme pour tout site statique, le chargement initial entraîne des requêtes vers l’hébergeur.

## Formats et limites

- ZIP standard, stocké ou Deflate, jusqu’à 50 Mio et 10 000 entrées. Les ZIP64 et les archives chiffrées ne sont pas pris en charge.
- Définitions cloud sous `Workflows/*.json`, `Flows/*.json` ou `definition.json`, ainsi que les définitions JSON directes, sous `properties.definition` ou dans `clientdata`. Les flux de bureau et les applications pilotées par modèle sont hors périmètre.
- Applications canevas `.msapp` seules ou incluses dans un ZIP, un dossier `Src/` compressé ou un fichier isolé `.pa.yaml`. Les sources `Src/*.pa.yaml` sont prioritaires. En leur absence, l’auditeur tente de lire les anciens fichiers `Controls/*.json`. Un écran isolé peut manquer de contexte.
- 25 applications et 50 Mio de fichiers `.msapp` cumulés. Au plus 16 Mio par fichier interne sélectionné et 64 Mio décompressés pour les applications. Par application, jusqu’à 1 000 fichiers sélectionnés, 5 000 éléments, 50 000 propriétés, 200 sources, 10 000 colonnes et 15 000 usages.
- Pour les flux, 8 Mio par JSON et 32 Mio cumulés. Au plus 500 définitions et 20 000 étapes par import. Le traitement s’arrête après 30 secondes.
- 2 000 étapes, 10 000 dépendances et 32 niveaux de branches par flux. Les entrées imbriquées sont limitées à 80 niveaux.
- Chaque diagramme affiche au plus 60 éléments et 110 liens. L’inventaire Markdown conserve toutes les étapes analysées. Pour les flux, une flèche pleine traduit une dépendance et une flèche pointillée marque l’entrée dans une branche ou un bloc.

## Développement

Utilisez Node.js 24 et npm. La version est indiquée dans [`.nvmrc`](.nvmrc).

```sh
npm ci
npm run dev
```

Pour tester la version de production avec cache hors ligne, lancez les commandes suivantes. Les tests navigateur utilisent Edge sous Windows et Chromium sous Linux ou macOS. Hors Windows, installez d’abord Chromium avec `npx playwright install chromium`.

```sh
npm test
npm run build
npm run test:e2e
npm run preview
```

L’application est écrite en React et TypeScript avec Vite, fflate, YAML et Mermaid. Le [workflow GitHub Actions](.github/workflows/pages.yml) vérifie les changements et publie le contenu de `dist/` sur GitHub Pages depuis `main`.

| Module                                     | Rôle                                                                           |
| ------------------------------------------ | ------------------------------------------------------------------------------ |
| [Import](src/core/importer.ts)             | Index ZIP, contrôle des tailles et lecture des définitions                     |
| [Analyse](src/core/engine.ts)              | Parcours des actions, règles et notation                                       |
| [Power Apps](src/core/canvas.ts)           | Lecture des écrans et composants, avec [analyse Power Fx](src/core/powerfx.ts) |
| [Données](src/core/sources.ts)             | Métadonnées SharePoint et Dataverse, colonnes et relations                     |
| [Documentation](src/core/documentation.ts) | Graphe Mermaid et rapport Markdown                                             |
| [Cache](scripts/offline.mjs)               | Génération du service worker versionné                                         |

Le [guide de contribution](CONTRIBUTING.md) explique comment signaler un problème, proposer une règle et tester une modification. Utilisez des données fictives. Ne joignez jamais un export métier à une issue publique.

## Références et licence

Les contrôles s’appuient notamment sur les recommandations Microsoft concernant [la gestion des erreurs](https://learn.microsoft.com/en-us/power-automate/guidance/coding-guidelines/error-handling) et [la protection des données de flux](https://learn.microsoft.com/en-us/power-automate/guidance/coding-guidelines/use-secure-inputs-outputs-triggers).

Voir aussi les références Microsoft sur les [sources des applications canevas](https://learn.microsoft.com/power-apps/maker/canvas-apps/power-apps-yaml) et la [délégation de ClearCollect](https://learn.microsoft.com/en-us/power-platform/power-fx/reference/function-clear-collect-clearcollect).

Projet indépendant sous [licence MIT](LICENSE), sans affiliation avec Microsoft. Les bibliothèques et polices conservent leurs licences respectives.
