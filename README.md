# Power Platform Auditor

[Read in English](README.en.md) · [Journal des versions](CHANGELOG.md) · [Contribuer](CONTRIBUTING.md)

[**Ouvrir l’application**](https://charles-godaert.github.io/power-flow-auditor/) · [Licence MIT](LICENSE) · [Tests et déploiement](https://github.com/charles-godaert/power-flow-auditor/actions/workflows/pages.yml)

Auditez vos flux cloud Power Automate et vos applications canevas Power Apps. Déposez une solution ZIP, une définition de flux JSON ou un fichier Power Apps. Le rapport donne une note sur 100, localise les risques et documente les dépendances et les sources de données.

**Le fichier reste dans le navigateur.** Aucun compte, aucune API payante et aucune télémétrie applicative. L’interface, les polices et Mermaid sont servis ensemble.

![Accueil de Power Platform Auditor avec la zone d’import et les quatre axes de contrôle](docs/accueil.png)

## Prendre en main la solution

Les solutions mixtes s’ouvrent sur **Vue d’ensemble**. Pour un composant isolé, ouvrez cet onglet depuis son rapport. La démo permet de tester les outils sans importer de données métier.

- **Synthèse** rassemble les constats prioritaires, les connecteurs, les variables et les composants les plus utilisés. Sélectionnez **Tables Dataverse** ou **Listes SharePoint** pour ouvrir une source. Les totaux incluent les sources repérées uniquement dans les flux, dont le schéma peut manquer.
- **Power Fx** retrouve les fonctions, variables, propriétés et contrôles. Cliquez sur un résultat pour accéder à son emplacement. Les aperçus sont abrégés et les chaînes de texte sont masquées.
- **À vérifier** regroupe les références introuvables ou ambiguës, les risques de délégation, les formules répétées, les valeurs en dur et les éléments potentiellement inutilisés. Ouvrez une catégorie, puis un résultat pour retrouver son emplacement. Ces pistes ne changent pas les scores.
- **Mise en production** propose des vérifications manuelles adaptées au rapport. Cochez les vérifications réalisées, puis téléchargez **Documentation fonctionnelle** pour conserver leur état avec les écrans, étapes, sources et interactions. Les coches restent en mémoire le temps de l’audit. Aucune action sur un environnement n’est exécutée.

![Synthèse de la solution de démonstration](docs/synthese.png)

### Vérifier les références et améliorer Power Fx

- **Références à vérifier** localise les étapes absentes dans `runAfter` et dans des expressions telles que `outputs('Étape')`, les destinations directes de `Navigate` introuvables et les appels vers des flux absents ou ambigus. Confirmez le périmètre de l’export avant de conclure à une erreur. Les cibles dynamiques et les dépendances externes peuvent échapper à l’analyse.
- **Risques de délégation** recherche des opérations susceptibles d’ignorer des lignes sur les sources SharePoint et Dataverse reconnues. Par exemple, la démo copie la table Clients avec `ClearCollect`. Les contrôles dépendent du connecteur et du schéma disponible. Vérifiez la formule dans Power Apps Studio et essayez un jeu de données dépassant la limite de lignes de l’application.
- **Formules répétées** rapproche les expressions non triviales utilisées au moins deux fois dans une même application. Les espaces et commentaires sont ignorés, les valeurs littérales sont distinguées. Un calcul partagé peut devenir une formule nommée dans `App.Formulas`. Une action ou une expression liée au contrôle peut justifier un composant avec des entrées ou des événements. Dans la démo, ouvrez les deux usages de la couleur de fond des boutons.

Les chaînes interpolées sont traitées comme des littéraux masqués. Les expressions à l’intérieur peuvent donc échapper à ces vérifications. Les contrôles tiennent compte des alias simples (`As`, `ThisRecord`) et des variables de contexte transmises à un écran explicite par `Navigate`. Les destinations calculées restent à confirmer.

Dans **Power Fx**, sélectionnez une application pour limiter les raccourcis **Délégation** et **Formules répétées** à cette application. Dans **À vérifier**, **Voir toute la solution** rétablit la liste complète. La documentation fonctionnelle indique les emplacements et les conseils sans recopier les expressions.

## Auditer des flux Power Automate

1. Dans Power Automate, exportez une solution contenant vos flux cloud, puis déposez le ZIP intact dans l’application. Pour un essai sans données métier, sélectionnez **Essayer la démo**.
2. Sélectionnez **Flux**. Dans **Constats**, filtrez par flux, axe ou gravité. Dépliez une ligne pour voir son chemin, le motif du signalement et la recommandation.
3. Dans **Liste des flux**, comparez les notes. Dans **Documentation**, inspectez les dépendances, les branches, les connecteurs et les opérations.
4. Dans **Exporter**, choisissez **Rapport Markdown** pour lire les constats et les diagrammes, **Résultats JSON** pour traiter les résultats dans un script ou **Export LLM** pour télécharger les sources au format TXT. Chaque diagramme est aussi disponible en SVG ou en source Mermaid.

La démo crée en mémoire une archive synthétique avec une application canevas, trois sources, une collection locale et trois flux totalisant 18 actions. Elle passe par le même import que les fichiers utilisateur. Elle ne sert pas au déploiement dans Power Platform.

![Exemple de rapport sur les trois flux de démonstration](docs/rapport.png)

### Optimiser un flux

Dans **Flux → Constats**, une ligne dépliable apparaît lorsqu’une optimisation est repérée. Elle suit les filtres de flux, de recherche et de performance. Choisir une gravité la masque. Sélectionnez une étape pour la retrouver dans la documentation. Ces pistes figurent aussi dans les exports Word, Markdown et JSON, sans modifier le score.

- **Lectures en parallèle**. Seules les lectures SharePoint ou Dataverse consécutives, sur des cibles distinctes et sans dépendance de données détectée sont éligibles. Chaque lecture doit avoir une limite ou une pagination explicite d’au moins 500 lignes. Ce seuil est indicatif. Chronométrez les actions et vérifiez les chemins d’erreur avant toute modification.
- **Colonnes**. Vérifiez les lectures sans sélection dont un à trois champs sont exploités explicitement, ou les sélections dont au moins trois colonnes et la moitié des champs demandés n’ont pas d’usage direct repéré.
- **Lignes**. Étudiez la possibilité de remonter un filtre simple vers la source lorsque la lecture n’a qu’un consommateur. Comparez les résultats, y compris les valeurs vides et la pagination.
- **Boucles et écritures**. Évaluez une opération « Sélectionner » pour une projection simple vers un tableau. Pour les écritures successives compatibles sur une même cible, vérifiez la possibilité de les regrouper et le traitement des erreurs partielles.

## Générer la documentation technique Word

Sélectionnez **Exporter → Documentation Word**. Le document modifiable `.docx` couvre la version courante, indépendamment des filtres. Son sommaire cliquable mène à l’architecture, aux écrans et contrôles, aux flux, au dictionnaire de données, à la configuration et aux recommandations selon les éléments disponibles. Le chapitre Déploiement reprend les vérifications manuelles cochées et un tableau de suivi à compléter.

Les schémas intégrés résument jusqu’à sept liens pour l’architecture ou une application et sept niveaux de trois étapes pour un flux. Les légendes signalent les vues partielles. Au-delà de 40 schémas ou si le navigateur ne peut pas les dessiner, les inventaires textuels restent disponibles. Les numéros identifient les étapes. Les prérequis précisent l’ordre et les conditions d’exécution.

Dans l’inventaire, les champs sont regroupés par source et par opération. Un déclencheur qui surveille les suppressions ne supprime lui-même aucun élément. La documentation et le cahier de recette distinguent la fréquence de vérification des événements de l’intervalle entre deux exécutions planifiées.

## Auditer une application Power Apps

1. Dans Power Apps Studio, téléchargez l’application canevas au format `.msapp`. Vous pouvez aussi déposer une solution ZIP contenant plusieurs applications et des flux, ou choisir **Essayer la démo**.
2. Dans **Applications**, ouvrez **Constats**. Les règles `APP-01` à `APP-08` localisent les contrôles génériques, les copies potentiellement incomplètes, les appels en boucle, les secrets potentiels, les erreurs non traitées, les suppressions sans restriction, la navigation au démarrage et les liens HTTP.
3. Dans **Écrans et contrôles**, choisissez une application et un écran. Le diagramme relie les écrans aux sources. La liste montre les contrôles et les propriétés analysées. Sélectionnez une source pour voir ses usages.
4. Dans **Données**, choisissez une liste SharePoint Online ou une table Dataverse. Les collections locales restent dans **Applications**. Pour retrouver une source comme `suiviDesDemandesRH`, cherchez « suivi des demandes RH » ou son nom exact. Le bouton de copie conserve le nom d’origine. **Colonnes et relations** indique les noms techniques, les types, les clés, les champs obligatoires et les références disponibles. Dans la démo, suivez le lien de **Clients** vers **Contacts**.

![Carte de navigation entre les écrans et les sources Power Apps](docs/application.png)

![Aperçu de la liste SharePoint fictive Demandes et des contrôles qui la lisent ou la modifient](docs/donnees.png)

### Choisir les colonnes affichées

**Données** affiche par défaut les colonnes personnalisées. Cochez **Afficher les colonnes préconfigurées** pour retrouver, par exemple, les champs ID, Titre et Créé par. La sélection agit sur l’aperçu, les extraits locaux et l’export du schéma LLM. Les rapports Word, Markdown et JSON conservent toutes les colonnes identifiées.

L’auditeur utilise notamment les attributs [IsCustomAttribute de Dataverse](https://learn.microsoft.com/en-us/dotnet/api/microsoft.xrm.sdk.metadata.attributemetadata?view=dataverse-sdk-latest) et [FromBaseType de SharePoint](https://learn.microsoft.com/en-us/previous-versions/office/sharepoint-csom/ee541663%28v%3Doffice.15%29). Quand ils manquent, il estime l’origine à partir du nom technique. Le titre renommé d’une liste garde ainsi son nom interne `Title`. Les champs non classés restent masqués jusqu’à l’activation de **Origine indéterminée**. Ce classement ne permet pas de connaître l’auteur de la colonne.

**Constats sur les données** signale les structures indisponibles, les origines à confirmer et les sources sans utilisation directe détectée. Ces trois contrôles sont indépendants des notes des applications et des flux.

### D’où viennent les données ?

Le schéma est partiel. L’auditeur combine les métadonnées de l’export avec les références Power Fx, notamment `Items`, `DataSource`, `ThisItem`, `DataField`, `Filter` et `Patch`. Il indique les colonnes déduites. Les alias, les formules dynamiques et les relations absentes de l’export peuvent échapper à la détection. Les connexions ne sont jamais ouvertes.

**Les trois lignes par défaut sont fictives.** Pour afficher vos propres lignes, choisissez **Ouvrir un extrait** avec un CSV UTF-8 à en-têtes (virgule, point-virgule ou tabulation) ou un JSON (tableau d’objets ou propriété `value`). La grille associe les en-têtes aux noms techniques ou affichés. Elle garde les colonnes communes et montre jusqu’à 50 lignes, 100 colonnes à la fois et 160 caractères par cellule. Filtrez les colonnes pour voir les autres. L’extrait de 2 Mio maximum reste en mémoire dans cette vue. Changer de source ou quitter l’onglet Données le retire. Aucun extrait ni exemple n’entre dans les exports.

## Explorer les dépendances et comparer deux versions

La recherche globale (**Ctrl + K** ou **⌘ + K**) retrouve les applications, écrans, contrôles, flux, étapes, sources, colonnes et règles. Les noms exacts apparaissent en premier. Utilisez les flèches et Entrée pour ouvrir un résultat. Le retour conserve les listes dépliées dans la synthèse et la carte des dépendances.

La barre de navigation reste accessible en haut de l’écran lorsque vous faites défiler le rapport. Cliquez sur le nom de la rubrique pour en changer. Utilisez les flèches de la barre ou du navigateur pour revenir aux filtres, aux constats dépliés et à la colonne choisie. Depuis les usages d’une source, ouvrez le contrôle correspondant. Dans l’inventaire d’un flux, cliquez sur le nom du bloc ou de l’étape précédente pour y accéder. L’historique de l’audit reste en mémoire et les extraits locaux sont effacés en quittant la source.

Dans **Dépendances**, sélectionnez un composant. À gauche figurent les composants qui l’utilisent, à droite ceux dont il dépend. Cliquez sur un voisin pour recentrer la carte. Dans la démo, choisissez **Demandes**, puis **Traitée**. L’analyse d’impact montre la lecture dans la galerie et l’écriture dans le bouton. Cliquez sur une ligne pour retrouver la propriété correspondante. **Données → Colonnes et relations → Voir** mène directement à cette analyse.

![Carte du flux Appliquer les remises, de son application appelante et des tables utilisées](docs/dependances.png)

**Données** lit également les définitions de tables Dataverse dans `customizations.xml` et `Entity.xml` (32 Mio cumulés avec les définitions XML de variables). Les tables sans application apparaissent dans **Tables de la solution**. Une source uniquement citée par un flux peut figurer sur la carte sans schéma disponible. La carte exploite les noms et identifiants visibles dans les formules et les actions. Une référence dynamique, un alias ou un nom ambigu peut masquer un lien ou produire une correspondance incorrecte. Vérifiez les usages avant de supprimer une colonne.

Dans **Dépendances → Vue graphique**, déplacez la carte et utilisez le zoom pour suivre les liens. Les flèches vont du composant vers ce qu’il utilise. La carte affiche jusqu’à 80 composants à la fois. Une recherche parcourt tout le rapport et garde les voisins directs dans la limite des places disponibles. Cliquez sur une carte pour examiner l’impact.

![Carte des composants et de leurs dépendances](docs/graphe.png)

Ouvrez la version actuelle, puis **Comparer → Choisir la version précédente**. Trois vues permettent de préparer la validation.

- **Composants** montre les ajouts, modifications et retraits, même à score identique. Filtrez par type et dépliez un composant pour comparer les valeurs **Avant** et **Après**. Cliquez sur un élément encore présent pour retrouver l’étape, le contrôle ou la colonne dans le rapport.
- **Constats** regroupe les nouveaux constats, ceux qui ont disparu et les écarts de score. Recherchez une règle ou une étape, puis sélectionnez le chemin d’un nouveau constat pour le retrouver dans le rapport actuel. La suppression d’un composant peut faire disparaître un constat.
- **Recette** génère des scénarios pour les changements fonctionnels. Les différences de score et de métadonnées seules ne produisent pas de scénario.

Recherchez une étape ou une propriété, filtrez par catégorie et masquez les différences de métadonnées et d’origine des colonnes. Les exports **Markdown** et **JSON** du comparatif couvrent tous les composants et constats, même filtrés. La recette a ses propres exports. Le schéma XML Dataverse prime sur les propriétés correspondantes du cache Power Apps. Les sites SharePoint identifiés sont distingués par des numéros locaux, sans exposer leurs URL.

Pour essayer sans fichier, choisissez **Essayer la démo → Comparer → Essayer avec une version d’exemple**. Le flux passe d’une exécution toutes les quatre heures à une exécution par heure. Dans l’application, la galerie filtre désormais les demandes non traitées.

![Comparaison des propriétés d’une galerie et de la fréquence d’un flux](docs/comparaison.png)

La comparaison porte sur les définitions disponibles dans les exports, y compris les schémas de données et les définitions de variables d’environnement. Elle exclut les lignes métier. Les expressions sont abrégées, les chaînes de texte et les valeurs des variables sont masquées. Le rapprochement utilise les noms ou identifiants. Un renommage ou un import partiel peut apparaître comme un retrait.

## Préparer un cahier de recette

Avec un seul fichier, ouvrez **Vue d’ensemble → Mise en production → Ouvrir le cahier de recette**. Pour cibler les modifications, ouvrez **Comparer → Recette** après avoir choisi la version précédente. Les deux cahiers sont indépendants.

1. Recherchez un scénario ou filtrez par statut. Les priorités hautes apparaissent en premier. Cliquez sur un emplacement disponible pour retrouver l’élément dans le rapport.
2. En environnement de test, réalisez l’action avec des données fictives et comparez le résultat à celui proposé. Adaptez les scénarios à vos règles métier. Aucun flux ni aucune formule n’est exécuté par l’auditeur.
3. Renseignez le statut et, si nécessaire, un commentaire. **Excel** et **Markdown** exportent le cahier entier, même filtré, avec ces annotations. Relisez-les avant tout partage.

La progression reste en mémoire pendant la navigation. Un nouvel audit ou un rechargement efface les deux cahiers. Remplacer avec succès la version précédente réinitialise uniquement la recette comparative. Un import en erreur conserve la comparaison en cours.

![Exemple de cahier de recette de la démo avec deux résultats et un commentaire](docs/recette.png)

## Préparer des fichiers pour Copilot ou un autre LLM

**Exporter → Export LLM** télécharge directement l’ensemble. Pour un envoi ciblé, utilisez **Choisir les composants du ZIP**. Sélectionnez les fichiers par catégorie. Chaque application MSAPP est regroupée et un fichier source peut inclure plusieurs définitions. Vérifiez le contenu avant de le transmettre. Un document JSON isolé sans définition de flux est refusé.

Dans **Choisir les composants du ZIP**, deux options permettent de réduire les données identifiantes avant le téléchargement.

- **Masquer les valeurs sensibles** remplace les chemins, les valeurs de configuration, les chaînes de texte et certains identifiants. Le XML est réduit aux balises. Les contenus non pris en charge sont signalés et remplacés par une mention d’omission.
- **Masquer aussi les noms métier** remplace les noms repérés par des alias cohérents dans cet export. Les alias `Ref_` sont propres au ZIP. Le dictionnaire reste en mémoire pendant la conversion. Le ZIP masqué porte le nom `solution-LLM-masque-AAAA-MM-JJ.zip`.

Ces options réduisent le contexte disponible pour le LLM et ne garantissent pas l’anonymat. Relisez les TXT. Une recherche de fichiers laisse sélectionnés les éléments cochés hors filtre. **Export LLM** conserve son fonctionnement direct sans masquage.

![Formats disponibles dans le menu Exporter](docs/exports.png)

1. Dans **Exporter**, cliquez sur **Export LLM**. Le téléchargement démarre immédiatement. Si l’audit dépasse ses limites, l’export reste disponible sous le message d’erreur.
2. Décompressez le ZIP. Son nom reprend celui du rapport et la date locale du téléchargement, par exemple `solution-LLM-Commandes-clients-2026-12-29.zip`. Les fichiers TXT regroupent les sources par type de composant. Seules les rubriques présentes sont créées.
3. **Vérifiez les fichiers avant tout partage.** Sans masquage, les formules, paramètres et secrets éventuels restent lisibles. Joignez uniquement les TXT nécessaires à votre question. L’application n’envoie rien au LLM.

| Fichier                       | Contenu                                                                                                         |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `applications.txt`            | Écrans, contrôles, composants, formules Power Fx, propriétés et références aux sources des applications canevas |
| `flux.txt`                    | Définitions des flux, déclencheurs, actions, expressions et paramètres                                          |
| `variables-environnement.txt` | Définitions et valeurs de variables présentes dans les fichiers de la solution                                  |
| `connexions.txt`              | Références de connexion et correspondances des connecteurs                                                      |
| `tables.txt`                  | Définitions des tables, relations et choix                                                                      |
| `solution.txt`                | Manifeste et autres composants textuels de la solution                                                          |

Pour chaque `.msapp`, l’export privilégie les [sources Power Apps dans Src](https://learn.microsoft.com/fr-fr/power-apps/maker/canvas-apps/power-apps-yaml). Il utilise les anciens contrôles JSON en l’absence de sources `.pa.yaml`. Les médias, caches de l’éditeur, CSV et TXT annexes, extraits locaux et résultats d’audit sont exclus. Seuls les types et emplacements reconnus sont repris. Si une application imbriquée est illisible, la notification indique son nom, le nombre de TXT produits et la taille compressée totale. L’export partiel ne contient aucun diagnostic. Les en-têtes `@@` identifient les fichiers d’origine. Le JSON est minifié, le YAML lisible est converti en JSON compact et les blocs XML connus sont regroupés par type. Cet export de lecture ne permet pas de réimporter une solution dans Power Platform.

[Microsoft indique pour Copilot gratuit](https://support.microsoft.com/fr-fr/microsoft-365-copilot/file-upload-in-microsoft-copilot) jusqu’à **50 Mo par fichier** et **20 fichiers par conversation**. Le plafond s’applique au TXT décompressé, en-têtes compris, soit 50 000 000 octets UTF-8. Si les flux dépassent ce plafond, le premier ZIP contient `flux-01.txt` et un lien sous le titre du rapport permet de télécharger la suite. Cette archive reprend le même nom avec le suffixe `-flux-02.zip` et contient `flux-02.txt`. La même règle s’applique à chaque rubrique. Un composant individuel reste entier s’il tient dans un TXT. La taille acceptée au chargement ne garantit pas que le modèle lise tout le texte.

L’export accepte jusqu’à 128 Mio en entrée, 10 000 entrées par archive, 20 000 entrées au total et 128 Mio décompressés pour les fichiers sélectionnés, applications incluses. Les limites de l’audit sont distinctes.

### Obtenir uniquement le schéma

Dans **Données**, sélectionnez une application, choisissez les origines de colonnes à inclure et cliquez sur **Exporter le schéma LLM**. Cochez **Masquer les noms dans le TXT** pour remplacer les noms d’application, sources, colonnes et cibles de relations par des alias dans `schema-llm-masque.txt`. Ces alias `Schema_` sont propres au fichier et ne correspondent pas aux numéros du ZIP. Sans cette option, le fichier `schema-llm.txt` décrit toutes les sources de cette application, indépendamment de la recherche et de l’extrait ouvert. Il contient les noms techniques, libellés, types, clés, champs obligatoires, relations et indications d’origine. Par exemple, `ppa_referent` est une référence personnalisée vers `contact` dans la démo.

Le schéma utilise le modèle d’audit local. Les lignes, les formules brutes, les paramètres d’appel et les fichiers d’origine sont exclus. Les schémas reconstitués peuvent être incomplets.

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

Le navigateur transmet le fichier à un Web Worker local. Celui-ci vérifie les limites, lit les définitions et renvoie un modèle réduit à l’interface. Les rapports Word, Markdown et JSON excluent les entrées brutes, les expressions et les URL d’appel. **Export LLM** relit le fichier original et conserve ces valeurs par défaut. Les libellés, chemins d’actions, noms de contrôles, de tables et de colonnes peuvent être confidentiels. **Relisez chaque export avant de le partager.**

Le rapport n’est pas enregistré par l’application. **Nouvel audit** quitte le rapport courant. Seuls les fichiers que vous téléchargez, le cache des ressources statiques et la préférence de thème persistent. Comme pour tout site statique, le chargement initial entraîne des requêtes vers l’hébergeur.

## Formats et limites

- ZIP standard, stocké ou Deflate, jusqu’à 50 Mio et 10 000 entrées. Les ZIP64 et les archives chiffrées ne sont pas pris en charge.
- Définitions cloud sous `Workflows/*.json`, `Flows/*.json` ou `definition.json`, ainsi que les définitions JSON directes, sous `properties.definition` ou dans `clientdata`. Les flux de bureau et les applications pilotées par modèle sont hors périmètre.
- Applications canevas `.msapp` seules ou incluses dans un ZIP, un dossier `Src/` compressé ou un fichier isolé `.pa.yaml`. Les sources `Src/*.pa.yaml` sont prioritaires. En leur absence, l’auditeur tente de lire les anciens fichiers `Controls/*.json`. Un écran isolé peut manquer de contexte.
- 25 applications et 50 Mio de fichiers `.msapp` cumulés. Au plus 16 Mio par fichier interne sélectionné et 64 Mio décompressés pour les applications. Par application, jusqu’à 1 000 fichiers sélectionnés, 5 000 éléments, 50 000 propriétés, 200 sources, 10 000 colonnes et 15 000 usages.
- Pour les flux, 8 Mio par JSON et 32 Mio cumulés. Au plus 500 définitions et 20 000 étapes par import. Le traitement s’arrête après 30 secondes.
- 2 000 étapes, 10 000 dépendances et 32 niveaux de branches par flux. Les entrées imbriquées sont limitées à 80 niveaux.
- Chaque diagramme Mermaid affiche au plus 60 éléments et 110 liens. L’inventaire Markdown conserve toutes les étapes analysées. Pour les flux, une flèche pleine traduit une dépendance et une flèche pointillée marque l’entrée dans une branche ou un bloc.

## Développement

Utilisez Node.js 24 et npm. La version est indiquée dans [`.nvmrc`](.nvmrc).

```sh
git clone https://github.com/charles-godaert/power-flow-auditor.git power-platform-auditor
cd power-platform-auditor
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

Pour approfondir, consultez les guides Microsoft sur la délégation avec [SharePoint](https://learn.microsoft.com/en-us/power-apps/maker/canvas-apps/connections/connection-sharepoint-online) et [Dataverse](https://learn.microsoft.com/en-us/power-apps/maker/canvas-apps/connections/connection-common-data-service), les [formules nommées](https://learn.microsoft.com/en-us/power-platform/power-fx/reference/object-app) et les [propriétés de composants](https://learn.microsoft.com/en-us/power-apps/maker/canvas-apps/component-properties).

Projet indépendant sous [licence MIT](LICENSE), sans affiliation avec Microsoft. Les bibliothèques et polices conservent leurs licences respectives.
