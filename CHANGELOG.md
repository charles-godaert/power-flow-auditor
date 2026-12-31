# Power Platform Auditor · Journal des versions · Changelog

## [v1.6.1](https://github.com/charles-godaert/power-flow-auditor/releases/tag/v1.6.1) — 2026-12-31

### Français

- **Power Platform Auditor** — Le nom du projet reflète le périmètre de l’audit des applications Power Apps, des flux Power Automate et des sources SharePoint et Dataverse. Les adresses du dépôt et de l’application restent identiques.
- **Démo et mise à jour** — Les colonnes personnalisées de la démo utilisent le préfixe `ppa_`. Le navigateur conserve votre thème et remplace l’ancien cache à l’activation de la nouvelle version.

### English

- **Power Platform Auditor** — The project name reflects support for Power Apps, Power Automate flows, SharePoint lists and Dataverse tables. The repository and app URLs stay the same.
- **Demo and update** — Custom columns in the demo now use the `ppa_` prefix. The browser keeps your theme and replaces the old offline cache when the new version activates.

## [v1.6.0](https://github.com/charles-godaert/power-flow-auditor/releases/tag/v1.6.0) — 2026-12-29

### Français

- **Navigation** — Retrouvez la ligne consultée après un retour et les listes dépliées dans la synthèse ou la carte. La documentation s’adapte aux petits écrans et la recherche privilégie les noms exacts.
- **Comparaison** — Filtrez chaque constat par règle ou emplacement et ouvrez un nouveau constat dans le rapport actuel.
- **Power Fx** — Les raccourcis de revue respectent le filtre d’application. L’analyse distingue les écritures sur une source des affectations locales et reconnaît davantage de colonnes qualifiées et de variables de contexte.
- **Documentation et recette** — Les déclencheurs qui surveillent un événement sont distingués des actions et des exécutions planifiées. Les tableaux Word séparent les champs lus et écrits par source. Les schémas précisent les prérequis lorsque les branches se croisent.

### English

- **Navigation** — Return to the selected item and keep expanded lists in the summary and dependency map. Documentation adapts to narrow screens and search prioritizes exact names.
- **Comparison** — Filter individual findings by rule or location and open a new finding in the current report.
- **Power Fx** — Review shortcuts respect the selected app. Analysis distinguishes writes to a data source from local assignments and recognizes more qualified columns and context variables.
- **Documentation and acceptance tests** — Event triggers are distinguished from actions and scheduled runs. Word tables separate fields read and written by source. Diagrams label prerequisites where branches would cross.

## [v1.5.0](https://github.com/charles-godaert/power-flow-auditor/releases/tag/v1.5.0) — 2026-12-29

### Français

- **Documentation Word** — Générez localement un document avec sommaire cliquable, schémas intégrés, inventaires modifiables, recommandations et suivi du déploiement.
- **Performances des flux** — Retrouvez les pistes hors score dans Flux → Constats. Elles ciblent les lectures lourdes indépendantes, les colonnes inutilisées, les filtres locaux, les projections en boucle et les écritures groupées.

### English

- **Word documentation** — Generate an offline document with linked contents, embedded diagrams, editable inventories, recommendations and deployment checks.
- **Flow performance** — Expand suggestions under Flux → Constats for independent heavy reads, unused columns, local filters, array projections and bulk writes. Scores are unchanged.

## [v1.4.0](https://github.com/charles-godaert/power-flow-auditor/releases/tag/v1.4.0) — 2026-12-29

### Français

- **Cahier de recette** — Préparez des tests manuels pour la solution dans Mise en production, ou pour les changements dans Comparer → Recette. Filtrez les scénarios, renseignez les résultats et commentaires et exportez le cahier complet en Excel ou Markdown.
- **À vérifier** — Retrouvez les références introuvables ou ambiguës, les risques de délégation SharePoint et Dataverse et les expressions Power Fx répétées. Les suggestions distinguent formules nommées et composants réutilisables. Ces contrôles restent hors score.
- **Export LLM** — Le ZIP personnalisé propose le masquage des valeurs sensibles et des alias pour les noms métier. Le schéma TXT peut aussi remplacer les noms par des alias. L’export direct reste inchangé. Relisez les fichiers avant partage.

### English

- **Acceptance test plans** — Prepare manual tests for the current solution or for changes between versions. Filter cases, record results and comments, then export the complete plan to Excel or Markdown.
- **Review** — Locate missing or ambiguous references, SharePoint and Dataverse delegation risks and repeated Power Fx expressions. Suggestions cover named formulas and reusable components. Scores remain unchanged.
- **LLM export** — Mask sensitive values and optionally replace business names with aliases in custom ZIPs. The schema TXT has its own alias option. Direct exports remain unchanged. Review files before sharing.

## [v1.3.0](https://github.com/charles-godaert/power-flow-auditor/releases/tag/v1.3.0) — 2026-12-29

### Français

- La synthèse ouvre les composants prioritaires, les sources et les usages les plus fréquents. La carte globale propose recherche, filtres, déplacement et zoom.
- L’explorateur Power Fx recherche les fonctions et variables. La revue signale les valeurs fixes et les éléments potentiellement inutilisés. La documentation fonctionnelle Markdown inclut la liste de vérifications avant mise en production.
- La comparaison ajoute les totaux par type, la recherche, le masquage des différences techniques, le dépliage groupé, les unités de fréquence et les rapports Markdown et JSON.
- Le moteur distingue les sites SharePoint, suit les lectures dans les boucles et prend en compte les schémas Dataverse, les conditions Switch et les valeurs des variables d’environnement. Renommer un ZIP de sources conserve la correspondance entre les versions. Un import invalide conserve la dernière comparaison réussie.
- La recherche de sources et le retour après un nouvel audit sont corrigés. Le ZIP LLM accepte une sélection de fichiers, signale les applications sans sources et refuse les JSON isolés sans flux.

### English

- The overview links to priority findings, sources and frequently used components. The global dependency graph supports search, filters, panning and zoom.
- Search Power Fx functions and variables, review hardcoded values and potentially unused components, and export a functional Markdown guide with the deployment checklist.
- Compare versions with category totals, search, technical change filters, group expansion, recurrence units and Markdown or JSON reports.
- The analyzer distinguishes SharePoint sites, follows loop reads and checks Dataverse schemas, Switch conditions and environment variable values. Renaming a source ZIP or loading an invalid comparison file no longer disrupts comparisons.
- Improved data source filtering and history across audits. Custom LLM exports select files, report missing app sources and reject standalone JSON without a flow.

## v1.2.0 · GitHub Pages — 2026-12-29

### Français

- **Dépendances** — Explorez les liens entre applications, flux, sources, connecteurs et paramètres. Sélectionnez une colonne pour retrouver ses usages directs et les composants concernés indirectement.
- **Comparer** — Filtrez les ajouts, modifications et retraits. La vue Composants détaille les différences avant/après des flux, applications, schémas et variables. La vue Constats regroupe les écarts de score et les constats nouveaux ou disparus.
- **Recherche et navigation** — Retrouvez un composant avec Ctrl + K ou ⌘ + K. Depuis un constat, ouvrez le contrôle, l’étape ou la source en cause. La barre de navigation reste accessible au défilement. Les flèches du navigateur retrouvent les filtres et les constats dépliés.
- **Dataverse** — Consultez les tables décrites dans les fichiers XML de la solution même sans application canevas.
- **Export partiel** — Les CSV et TXT annexes sont exclus. Une application illisible dans le ZIP n’empêche plus l’export des composants lisibles. Une notification précise les omissions, le nombre de TXT et la taille compressée.
- **Exporter** — Le menu réunit les rapports Markdown, les résultats JSON et l’export LLM. Le ZIP se télécharge directement avec le nom de la solution et la date locale.
- **Export LLM** — Téléchargez un TXT compact par type de composant. Au-delà de 50 Mo par TXT, la suite se télécharge dans un ZIP supplémentaire. Les formules, paramètres et secrets éventuels restent visibles. Les résultats d’audit sont exclus.
- **Données** — Recherchez les noms longs avec ou sans espaces, copiez le nom exact et téléchargez le schéma selon les colonnes sélectionnées. Les collections restent dans Applications.

### English

- **Dependencies** — Explore links between apps, flows, data sources, connectors and parameters. Select a column to review direct references and indirectly affected components.
- **Compare** — Filter additions, edits and removals. The Components view shows before and after details for flows, apps, schemas and variables. The Findings view shows score changes and new or missing findings.
- **Search and navigation** — Find components with Ctrl + K or ⌘ + K. Jump from a finding to the relevant control, step or data source. Use the sticky navigation bar or browser history to return to your filters and expanded findings.
- **Dataverse** — Browse tables from the solution XML even when no canvas app is present.
- **Partial exports** — Exclude additional CSV and TXT files. When an embedded app is unreadable, export the other components and report skipped apps, TXT count and compressed size.
- **Export menu** — Markdown reports, JSON results and LLM exports share one menu. ZIP downloads start immediately and include the solution name and local date in the filename.
- **LLM export** — Get one compact TXT per component type. Content beyond 50 MB per TXT is available in additional ZIP downloads. Formulas, parameters and any embedded secrets remain visible. Audit results are excluded.
- **Data** — Search long names with or without spaces, copy the exact name and download the schema using the selected column filters. Collections stay in Applications.

## [v1.1.0](https://github.com/charles-godaert/power-flow-auditor/releases/tag/v1.1.0) — 2026-12-27

### Français

Le projet adopte le nom [Power Platform Auditor](https://charles-godaert.github.io/power-flow-auditor/). Sélectionnez **Essayer la démo** pour explorer une application canevas, trois flux et quatre sources de données dans une même solution.

- **Applications** — Importez un fichier `.msapp`, une source `.pa.yaml` ou une solution ZIP contenant des applications et des flux. Huit règles analysent les contrôles et les formules Power Fx. La carte relie les écrans entre eux et aux sources utilisées.
- **Flux** — Les 15 règles Power Automate conservent leur propre rubrique. Les applications et les flux ont désormais des scores, des filtres et des constats séparés.
- **Données** — Explorez les listes SharePoint, les tables Dataverse et les collections. Consultez les types, les relations et les contrôles qui lisent ou modifient les données. Trois contrôles de structure signalent les informations à vérifier sans modifier les scores.
- **Colonnes** — Seules les colonnes personnalisées s’affichent par défaut. Vous pouvez afficher séparément les colonnes préconfigurées et celles d’origine indéterminée. Le rapport signale les origines estimées.
- **Aperçu et exports** — La grille propose des exemples fictifs ou jusqu’à 50 lignes d’un extrait CSV ou JSON local de 2 Mio maximum. Les exports Markdown et JSON conservent le schéma complet identifié, sans les lignes ni les formules brutes.

L’analyse reste locale et fonctionne hors ligne après la première mise en cache. Elle couvre les applications canevas uniquement. Le schéma dépend des métadonnées et formules disponibles dans l’export. Aucune connexion à vos sources de données n’est nécessaire.

### English

The project is now called [Power Platform Auditor](https://charles-godaert.github.io/power-flow-auditor/). Select **Essayer la démo** (Try the demo) to explore one canvas app, three flows and four data sources in a single solution.

- **Apps** — Open a `.msapp` file, a `.pa.yaml` source file or a solution ZIP containing apps and flows. Eight rules check controls and Power Fx formulas. The map shows how screens connect to one another and to data sources.
- **Flows** — The 15 Power Automate rules have their own view. Apps and flows now have separate scores, filters and findings.
- **Data** — Explore SharePoint lists, Dataverse tables and collections. Inspect column types, relationships and the controls that read or change data. Three schema checks flag items for review without affecting scores.
- **Columns** — Only custom columns appear by default. You can show built-in columns and columns of unknown origin separately. The report marks estimated origins.
- **Preview and exports** — The grid displays fictional examples or up to 50 rows from a local CSV or JSON sample of up to 2 MiB. Markdown and JSON exports include the full identified schema and omit sample rows and raw formulas.

Analysis runs locally and works offline after the initial cache is ready. Power Apps support covers canvas apps only. Schema reconstruction depends on the metadata and formulas available in the export. The auditor never connects to your data sources.

## [v1.0.0](https://github.com/charles-godaert/power-flow-auditor/releases/tag/v1.0.0) — 2026-12-27

### Français

Première version stable du projet aujourd’hui nommé [Power Platform Auditor](https://charles-godaert.github.io/power-flow-auditor/). Pour découvrir le rapport sans importer de données métier, sélectionnez **Essayer la démo**. Elle contient trois flux et 18 actions.

- Analyse locale des flux cloud Power Automate à partir d’une solution ZIP ou d’une définition JSON.
- 15 règles de qualité, performance, sécurité et fiabilité. Chaque flux reçoit une note sur 100. Les constats se filtrent par flux, axe et gravité.
- Diagrammes des branches et dépendances, inventaire des étapes et recommandations par action. Export du rapport en Markdown, des résultats en JSON et des diagrammes en SVG ou en source Mermaid.
- Utilisation hors ligne après la mise en cache initiale, y compris pour générer les diagrammes.

L’analyse est statique. Elle ne lance aucun flux et ne vérifie ni les droits ni les connexions réelles. Relisez les noms de flux et d’actions avant de partager un rapport.

### English

First stable release of the project now called [Power Platform Auditor](https://charles-godaert.github.io/power-flow-auditor/). Select **Essayer la démo** (Try the demo) to explore a report covering three flows and 18 actions without importing business data.

- Audit Power Automate cloud flows locally from a solution ZIP or a JSON definition.
- Review 15 rules across quality, performance, security and reliability. Each flow gets a score out of 100. Filter findings by flow, category and severity.
- Inspect branches, dependencies, a step inventory and recommendations for individual actions. Export the report as Markdown, results as JSON and diagrams as SVG or Mermaid source.
- Reopen the app and generate diagrams offline once the initial cache is ready.

The audit is static. It never runs flows or checks permissions or live connections. Review flow and action names before sharing a report.
