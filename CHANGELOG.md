# Journal des versions · Changelog

## [v1.1.0](https://github.com/charles-godaert/power-flow-auditor/releases/tag/v1.1.0) — 2026-12-27

### Français

Power Flow Auditor devient [Power Platform Auditor](https://charles-godaert.github.io/power-flow-auditor/). Sélectionnez **Essayer la démo** pour explorer une application canevas, trois flux et quatre sources de données dans une même solution.

- **Applications** — Importez un fichier `.msapp`, une source `.pa.yaml` ou une solution ZIP contenant des applications et des flux. Huit règles analysent les contrôles et les formules Power Fx. La carte relie les écrans entre eux et aux sources utilisées.
- **Flux** — Les 15 règles Power Automate conservent leur propre rubrique. Les applications et les flux ont désormais des scores, des filtres et des constats séparés.
- **Données** — Explorez les listes SharePoint, les tables Dataverse et les collections. Consultez les types, les relations et les contrôles qui lisent ou modifient les données. Trois contrôles de structure signalent les informations à vérifier sans modifier les scores.
- **Colonnes** — Seules les colonnes personnalisées s’affichent par défaut. Vous pouvez afficher séparément les colonnes préconfigurées et celles d’origine indéterminée. Le rapport signale les origines estimées.
- **Aperçu et exports** — La grille propose des exemples fictifs ou jusqu’à 50 lignes d’un extrait CSV ou JSON local de 2 Mio maximum. Les exports Markdown et JSON conservent le schéma complet identifié, sans les lignes ni les formules brutes.

L’analyse reste locale et fonctionne hors ligne après la première mise en cache. Elle couvre les applications canevas uniquement. Le schéma dépend des métadonnées et formules disponibles dans l’export. Aucune connexion à vos sources de données n’est nécessaire.

### English

Power Flow Auditor is now [Power Platform Auditor](https://charles-godaert.github.io/power-flow-auditor/). Select **Essayer la démo** (Try the demo) to explore one canvas app, three flows and four data sources in a single solution.

- **Apps** — Open a `.msapp` file, a `.pa.yaml` source file or a solution ZIP containing apps and flows. Eight rules check controls and Power Fx formulas. The map shows how screens connect to one another and to data sources.
- **Flows** — The 15 Power Automate rules have their own view. Apps and flows now have separate scores, filters and findings.
- **Data** — Explore SharePoint lists, Dataverse tables and collections. Inspect column types, relationships and the controls that read or change data. Three schema checks flag items for review without affecting scores.
- **Columns** — Only custom columns appear by default. You can show built-in columns and columns of unknown origin separately. The report marks estimated origins.
- **Preview and exports** — The grid displays fictional examples or up to 50 rows from a local CSV or JSON sample of up to 2 MiB. Markdown and JSON exports include the full identified schema and omit sample rows and raw formulas.

Analysis runs locally and works offline after the initial cache is ready. Power Apps support covers canvas apps only. Schema reconstruction depends on the metadata and formulas available in the export. The auditor never connects to your data sources.

## [v1.0.0](https://github.com/charles-godaert/power-flow-auditor/releases/tag/v1.0.0) — 2026-12-27

### Français

Première version stable de [Power Flow Auditor](https://charles-godaert.github.io/power-flow-auditor/). Pour découvrir le rapport sans importer de données métier, sélectionnez **Essayer la démo**. Elle contient trois flux et 18 actions.

- Analyse locale des flux cloud Power Automate à partir d’une solution ZIP ou d’une définition JSON.
- 15 règles de qualité, performance, sécurité et fiabilité. Chaque flux reçoit une note sur 100. Les constats se filtrent par flux, axe et gravité.
- Diagrammes des branches et dépendances, inventaire des étapes et recommandations par action. Export du rapport en Markdown, des résultats en JSON et des diagrammes en SVG ou en source Mermaid.
- Utilisation hors ligne après la mise en cache initiale, y compris pour générer les diagrammes.

L’analyse est statique. Elle ne lance aucun flux et ne vérifie ni les droits ni les connexions réelles. Relisez les noms de flux et d’actions avant de partager un rapport.

### English

First stable release of [Power Flow Auditor](https://charles-godaert.github.io/power-flow-auditor/). Select **Essayer la démo** (Try the demo) to explore a report covering three flows and 18 actions without importing business data.

- Audit Power Automate cloud flows locally from a solution ZIP or a JSON definition.
- Review 15 rules across quality, performance, security and reliability. Each flow gets a score out of 100. Filter findings by flow, category and severity.
- Inspect branches, dependencies, a step inventory and recommendations for individual actions. Export the report as Markdown, results as JSON and diagrams as SVG or Mermaid source.
- Reopen the app and generate diagrams offline once the initial cache is ready.

The audit is static. It never runs flows or checks permissions or live connections. Review flow and action names before sharing a report.
