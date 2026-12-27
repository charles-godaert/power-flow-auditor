# Journal des versions · Changelog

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
