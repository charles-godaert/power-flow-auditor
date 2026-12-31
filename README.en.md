# Power Platform Auditor

[Lire en français](README.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md#english)

[**Open the app**](https://charles-godaert.github.io/power-flow-auditor/) · [MIT license](LICENSE) · [Tests and deployment](https://github.com/charles-godaert/power-flow-auditor/actions/workflows/pages.yml)

Audit Power Automate cloud flows and Power Apps canvas apps. Drop in a solution ZIP, flow JSON definition or Power Apps file. Get a score out of 100, locate risks and document dependencies and data sources.

**Your file stays in your browser.** The app requires no account or paid API and collects no telemetry. The interface, fonts and Mermaid ship together.

![Power Platform Auditor home screen showing the file drop zone and four audit categories](docs/accueil.png)

## Explore the solution

Mixed solutions open in **Vue d’ensemble** (Overview). For standalone files, open it from the report. Try the demo to explore these tools with fictional data.

- **Synthèse** lists priority findings, connectors, variables and frequently used components. Select a SharePoint or Dataverse total to browse the sources. Totals include sources referenced only by flows, whose schemas may be unavailable.
- **Power Fx** searches functions, variables, properties and controls. Select a match to open its location. Previews are abbreviated and hide string literals.
- **À vérifier** groups missing and ambiguous references, delegation risks, repeated formulas, hardcoded values and potentially unused items. Expand a category and select a result to inspect its location. These suggestions do not change scores.
- **Mise en production** provides manual checks tailored to the report. Check completed items and select **Documentation fonctionnelle** to download a Markdown guide including progress, screens, steps, sources and interactions. Progress is kept in memory for the current audit. No deployment occurs.

![Demo solution overview](docs/synthese.png)

### Review references and improve Power Fx

- **Références à vérifier** locates missing steps in `runAfter` and expressions such as `outputs('Step')`, unresolved direct `Navigate` destinations and calls to missing or ambiguous flows. Check export completeness and external dependencies first. The analyzer can miss dynamic references.
- **Risques de délégation** flags operations that may miss rows on identified SharePoint or Dataverse sources. The demo copies Clients with `ClearCollect`. Checks depend on connector and schema metadata. Confirm in Power Apps Studio with data beyond the app’s row limit.
- **Formules répétées** groups nontrivial expressions appearing at least twice in one app. Matching ignores whitespace and comments but distinguishes literals. Consider a named formula in `App.Formulas` for shared calculations or a component with inputs and events for control-specific behavior. The demo shares a background color expression between two buttons.

Interpolated strings are masked as a whole, so expressions inside them may escape detection. Checks account for simple aliases (`As`, `ThisRecord`) and context variables passed to a named screen through `Navigate`. Confirm calculated destinations manually.

In **Power Fx**, filter by app to narrow the **Délégation** and **Formules répétées** shortcuts. Under **À vérifier**, choose **Voir toute la solution** to restore the full list. The functional guide lists locations and recommendations without copying formulas.

## Audit Power Automate flows

The interface is in French. The steps below use the labels you’ll see on screen.

1. Export a solution containing your cloud flows from Power Automate and drop the ZIP into the app without extracting it. To try the app with sample data, select **Essayer la démo** (Try the demo).
2. Select **Flux** (Flows). In **Constats** (Findings), filter by flow, category or severity. Expand a finding to see the action path, why it was flagged and what to do next.
3. Compare scores in **Liste des flux** (Flow list). Open **Documentation** to inspect dependencies, branches, connectors and operations.
4. Under **Exporter** (Export), choose **Rapport Markdown** to read findings and diagrams, **Résultats JSON** to process results in a script, or **Export LLM** to download the sources as TXT files. You can also download each diagram as an SVG or Mermaid source file.

The demo builds a sample ZIP in memory with a canvas app, three sources, one local collection and three flows totaling 18 actions. It uses the same importer as your files. Use the sample only to try the auditor. It isn’t designed for deployment to Power Platform.

![Sample audit report for the three demo flows](docs/rapport.png)

### Optimize a flow

Under **Flux → Constats**, expand the optimization suggestions when available. They follow the flow, search and performance filters. Selecting a severity hides them. Click a step to locate it in the documentation. Word, Markdown and JSON exports include suggestions. They do not affect scores.

- **Parallel reads**. Consecutive SharePoint or Dataverse reads must target distinct sources without detected data dependencies. Each must have an explicit limit or pagination threshold of at least 500 rows. This is a heuristic. Measure actual durations and check error handling before changing the flow.
- **Columns**. Review unrestricted reads with only one to three fields explicitly used, or projections where at least three columns and at least half the requested fields have no detected direct use.
- **Rows**. Consider moving a simple filter to the source if the read has a single consumer. Compare the results, including null values and pagination.
- **Loops and writes**. Consider Select for simple array projections. For consecutive compatible writes to the same target, check support for bulk operations and partial failures.

## Generate Word documentation

Select **Exporter → Documentation Word**. The editable French `.docx` covers the current version regardless of filters. The linked contents lead to the relevant chapters on architecture, controls and screens, flows, data dictionary, configuration and recommendations. The deployment chapter includes the current manual checks and a table to complete in Word.

Embedded diagrams show up to seven links for the architecture or an app and seven levels of three steps each for a flow. Captions flag partial views. Text inventories remain available beyond 40 diagrams or when the browser cannot render images. Numbers identify steps. Prerequisites describe execution order and conditions.

The inventory groups fields by source and operation. A trigger watching for deletions does not delete items itself. Documentation and acceptance tests distinguish how often a connector checks for events from how often a scheduled flow runs.

## Audit a Power Apps canvas app

1. Download the `.msapp` file from Power Apps Studio, open a solution ZIP containing apps and flows, or try **Essayer la démo**.
2. In **Applications** (Apps), open **Constats** (Findings). Rules `APP-01` through `APP-08` flag generic controls, potentially incomplete copies, calls in loops, possible secrets, unhandled errors, unrestricted deletes, navigation on startup and plain HTTP links.
3. In **Écrans et contrôles** (Screens and controls), choose an app and a screen. The diagram connects screens to sources. The inventory shows controls and the number of properties analyzed. Select a source to inspect its usage.
4. In **Données** (Data), choose a SharePoint Online list or Dataverse table. Local collections stay in **Applications**. You can find `suiviDesDemandesRH` by searching for “suivi des demandes RH” or its exact name. The copy button preserves the original name. **Colonnes et relations** (Columns and relationships) shows technical names, types, keys, required fields and available references. In the demo, follow the link from **Clients** to **Contacts**.

![Power Apps screen navigation and data sources](docs/application.png)

![Preview of a fictional SharePoint list and the controls that read or update it](docs/donnees.png)

### Choose which columns to display

**Données** (Data) shows custom columns by default. Check **Afficher les colonnes préconfigurées** (Show built-in columns) to include fields such as ID, Title and Created By. The filter applies to the preview, local samples and LLM schema export. The Word, Markdown and JSON reports retain all identified columns.

The auditor uses metadata such as [Dataverse IsCustomAttribute](https://learn.microsoft.com/en-us/dotnet/api/microsoft.xrm.sdk.metadata.attributemetadata?view=dataverse-sdk-latest) and [SharePoint FromBaseType](https://learn.microsoft.com/en-us/previous-versions/office/sharepoint-csom/ee541663%28v%3Doffice.15%29). When unavailable, it estimates origin from technical names. For example, a renamed title field retains the internal name `Title`. Unclassified columns stay hidden until you enable **Origine indéterminée** (Unknown origin). Classification cannot identify who created a column.

**Constats sur les données** (Data findings) flags missing schemas, uncertain column origins and sources with no direct usage detected. These three checks have no effect on app or flow scores.

### Where does the data come from?

The schema is partial. The auditor combines export metadata with Power Fx references such as `Items`, `DataSource`, `ThisItem`, `DataField`, `Filter` and `Patch`. It marks inferred columns. It may miss aliases, dynamic formulas and relationships absent from the export. It never connects to your data sources.

**The three default rows are fictional.** To view your own rows, use **Ouvrir un extrait** (Open a sample) with a UTF-8 CSV with headers (comma, semicolon or tab) or JSON (an array of objects or a `value` array). The grid matches headers to display or technical names. It shows only matching columns and up to 50 rows, 100 columns at a time and 160 characters per cell. Filter columns to see the rest. The sample must be at most 2 MiB. It stays in memory until you change sources or leave the Data tab. Exports exclude both sample and fictional rows.

## Explore dependencies and compare versions

Use **Ctrl + K** or **⌘ + K** to search apps, screens, controls, flows, steps, sources, columns and rule IDs. Exact names come first. Use the arrow keys and Enter to open a result. Going back preserves expanded lists in the summary and dependency map.

The navigation bar stays at the top as you scroll. Select the section name to switch views. Use its arrows or the browser’s Back and Forward buttons to restore filters, expanded findings and column selections. Open the corresponding control from a source usage, or follow a parent block or previous step in the flow inventory. Audit navigation details live in memory. Leaving a source clears its local sample.

Under **Dépendances** (Dependencies), select a component. The left side shows what uses it and the right side shows what it uses. Click a neighbor to center the map on it. In the demo, choose **Demandes**, then **Traitée**. The impact analysis shows the gallery reading the field and the button updating it. Click a row to locate the property. **Données → Colonnes et relations → Voir** opens this analysis directly.

![The discount flow, its calling app and the tables it uses](docs/dependances.png)

**Données** also reads Dataverse tables from `customizations.xml` and `Entity.xml` (32 MiB combined with variable definition XML). Tables without an app appear under **Tables de la solution**. A source mentioned only by a flow may appear on the map without a schema. The map uses names and identifiers visible in formulas and actions. Dynamic references, aliases and ambiguous names can lead to missing or incorrect links. Check usage before dropping a column.

In **Dépendances → Vue graphique**, pan or zoom to follow links from each component to the components it uses. The graph shows up to 80 components. Filters search the entire report and include direct neighbors up to the display limit. Select a node to open the impact view.

![Interactive dependency graph](docs/graphe.png)

Open the current version and select **Comparer → Choisir la version précédente**. Three views help you prepare for validation.

- **Composants** (Components) lists additions, edits and removals, even when scores stay the same. Filter by type and expand a component to see **Avant** (Before) and **Après** (After). Select a linked step, control or column to open it in the current report.
- **Constats** (Findings) shows new and missing findings and score changes. Search for a rule or step and select the path of a new finding to open it in the current report. Removing a component can also make a finding disappear.
- **Recette** (Acceptance tests) generates test scenarios for functional changes. Score and metadata changes alone do not generate scenarios.

Search by step or property, filter by category and hide technical changes to metadata or column origins. The **Markdown** and **JSON** comparison reports include all component and finding changes regardless of filters. The test plan has separate downloads. Dataverse XML properties take precedence over cached Power Apps metadata. Identified SharePoint sites use local numbers to distinguish them without revealing their URLs.

Try **Essayer la démo → Comparer → Essayer avec une version d’exemple** without uploading a file. The flow now runs every hour instead of every four hours. The app gallery now shows only unprocessed requests.

![Before and after comparison of a gallery property and a flow schedule](docs/comparaison.png)

The comparison covers definitions available in the exports, including data schemas and environment variable definitions. It excludes business records. Expression previews are abbreviated and hide string literals and variable values. The auditor matches names or identifiers. Renames and partial imports may appear as removals.

## Prepare an acceptance test plan

For one file, use **Vue d’ensemble → Mise en production → Ouvrir le cahier de recette**. For a plan based on changes, select a previous file under **Comparer**, then open **Recette**. The plans have separate results.

1. Search scenarios or filter by status. High priorities come first. Follow a link to inspect the corresponding component in the report.
2. Use fictional data in a test environment and compare the actual outcome with the suggested result. Adapt the scenarios to your business rules. The auditor never runs a flow or formula.
3. Record each status and optional comment. **Excel** and **Markdown** export the entire plan, including filtered scenarios and comments. Review it before sharing.

Progress stays in memory during navigation. Starting a new audit or reloading the page clears both plans. Successfully replacing the previous file resets only the comparison plan. A failed import keeps the current comparison.

![Demo acceptance test plan with two recorded outcomes and a comment](docs/recette.png)

## Prepare files for Copilot or another LLM

**Exporter → Export LLM** downloads all sources immediately. Choose **Choisir les composants du ZIP** for a custom archive. Select files by category. Each MSAPP is grouped and a source file may contain several definitions. Check the contents before sending. Standalone JSON documents without a flow definition are rejected.

In **Choisir les composants du ZIP**, two optional settings reduce identifying information.

- **Masquer les valeurs sensibles** masks paths, configuration values, string literals and selected identifiers. XML is reduced to tags. Unsupported content is marked as omitted.
- **Masquer aussi les noms métier** replaces recognized business names with consistent aliases for this export. The mapping is kept in memory during conversion. Masked archives use `solution-LLM-masque-YYYY-MM-DD.zip`.

Masking removes context and cannot guarantee anonymity. Check every TXT before sharing. Filtering the file list preserves selections outside the filter. The direct **Export LLM** action remains unmasked.

![Available formats in the export menu](docs/exports.png)

1. Under **Exporter**, select **Export LLM** to start the download immediately. If the audit exceeds its limits, you can still export the source under the error message.
2. Extract the ZIP. Its filename uses the report title and the local download date, for example `solution-LLM-Commandes-clients-2026-12-29.zip`. Each TXT groups one component type. Empty categories are omitted.
3. **Review the files before sharing.** Without masking, formulas, parameters and any embedded secrets remain visible. Attach only the TXT files needed for your question. The app sends nothing to the LLM.

| File                          | Contents                                                                                           |
| ----------------------------- | -------------------------------------------------------------------------------------------------- |
| `applications.txt`            | Canvas app screens, controls, components, Power Fx formulas, properties and data source references |
| `flux.txt`                    | Flow definitions, triggers, actions, expressions and parameters                                    |
| `variables-environnement.txt` | Environment variable definitions and values present in the solution files                          |
| `connexions.txt`              | Connection references and connector mappings                                                       |
| `tables.txt`                  | Table definitions, relationships and choices                                                       |
| `solution.txt`                | Manifest and other text-based solution components                                                  |

For each `.msapp`, the export prioritizes [Power Apps sources in Src](https://learn.microsoft.com/en-us/power-apps/maker/canvas-apps/power-apps-yaml). It falls back to legacy JSON controls if there are no `.pa.yaml` sources. Media, editor caches, unrelated CSV and TXT files, local samples and audit results are excluded. Only recognized types and paths are included. For unreadable embedded apps, a notification lists the skipped names, TXT count and total compressed size. The partial ZIP contains no diagnostics. Each `@@` header identifies the original path. JSON is minified, readable YAML is converted to compact JSON and recognized XML sections are grouped by type. This reading format cannot be reimported into Power Platform.

[Microsoft lists free Copilot upload limits](https://support.microsoft.com/en-us/microsoft-365-copilot/file-upload-in-microsoft-copilot) of **50 MB per file** and **20 files per conversation**. Each uncompressed TXT is limited to 50,000,000 UTF-8 bytes including headers. If the flows exceed this limit, the main ZIP contains `flux-01.txt` and a link below the report title downloads the next ZIP. This archive uses the same filename with the suffix `-flux-02.zip` and contains `flux-02.txt`. The same rule applies to every category. Individual components stay intact whenever they fit in a TXT. The upload limit does not guarantee that the model will read all the text.

The export accepts up to 128 MiB of input, 10,000 entries per archive, 20,000 entries overall and 128 MiB of selected decompressed files including embedded apps. Audit limits are separate.

### Export just the schema

Choose **Masquer les noms dans le TXT** for aliases covering app, source, column and relationship target names in `schema-llm-masque.txt`. The `Schema_` aliases belong to this file and are independent of the ZIP’s `Ref_` numbering.

Under **Données**, select an app, choose which column origins to include and click **Exporter le schéma LLM**. The resulting `schema-llm.txt` covers all sources in the selected app, regardless of search terms or an open sample. It lists logical names, labels, types, keys, required fields, relationships and origins. For example, the demo’s `ppa_referent` is a custom lookup to `contact`.

The schema export uses the local audit model. It excludes rows, raw formulas, request parameters and original files. Reconstructed schemas can be incomplete.

## Understand the score

| Category    | What the auditor flags in flows                                                                                         |
| ----------- | ----------------------------------------------------------------------------------------------------------------------- |
| Quality     | Generic names, empty blocks and flows with more than 50 actions                                                         |
| Performance | Nested loops, reads with fixed inputs inside loops, list queries with no filter or limit, and duplicate queries         |
| Security    | Potential secrets in inputs or parameters, plain HTTP URLs and hardcoded email addresses                                |
| Reliability | Calls with no explicit failure path, invalid dependencies, disabled retries, unbounded loops and incomplete definitions |

Each category starts at 100 points per flow or app. A critical finding deducts 48 points from its category, a warning deducts 16 and an informational finding deducts 4. No category can score below zero. The four categories carry equal weight. Apps and flows each have their own findings, filters and rounded average. Select an item to see its score. The app warns you if it could only import part of a solution.

These weights are specific to this project. A high score can still hide a critical finding. **Review critical findings before deploying.** Consider the context of each finding. A repeated read may be intentional, and a branch that runs on failure may leave the problem unresolved.

The auditor inspects static definitions. It never runs flows or Power Fx formulas or checks permissions, live connections or data loss prevention (DLP) policies. It can miss secrets or flag harmless values. Use it alongside Microsoft’s Flow Checker and runtime tests.

## Privacy and offline use

You need a connection for the first visit. The production service worker caches only the site’s assets. Once the cache is ready, you can reopen the app and generate diagrams offline. Updates take effect once you close all tabs running the previous version. Private browsing or storage restrictions may disable the cache.

The browser passes your file to a local Web Worker. It checks limits, reads the definitions and returns a reduced data model to the interface. The Word, Markdown and JSON reports omit raw inputs, expressions and request URLs. **Export LLM** reads the original file and preserves those values by default. Labels, action paths, control names, table names and column names may still be sensitive. **Review each export before sharing it.**

The app does not save the report. Select **Nouvel audit** (New audit) to leave the current report. Only your downloads, cached site assets and theme preference persist. As with any static website, the initial page load sends requests to the hosting provider.

## Supported formats and limits

- Standard ZIP archives with stored or Deflate-compressed entries, up to 50 MiB and 10,000 entries. ZIP64 and encrypted archives are unsupported.
- Cloud flow definitions in `Workflows/*.json`, `Flows/*.json` or `definition.json`. You can also open a standalone JSON definition, including one nested under `properties.definition` or in `clientdata`. Desktop flows and model-driven apps are outside the scope of the audit.
- Canvas apps as individual `.msapp` files or inside a ZIP, a zipped `Src/` directory or an individual `.pa.yaml` file. The auditor prefers `Src/*.pa.yaml` and attempts to read legacy `Controls/*.json` files if YAML is absent. A single screen may lack context.
- Up to 25 apps and 50 MiB of `.msapp` files combined. Up to 16 MiB per selected internal file and 64 MiB total decompressed app content. Each app allows up to 1,000 selected files, 5,000 elements, 50,000 properties, 200 sources, 10,000 columns and 15,000 usages.
- For flows, up to 8 MiB per JSON file and 32 MiB in total after decompression. Each import allows up to 500 definitions and 20,000 steps. Processing stops after 30 seconds.
- Up to 2,000 steps, 10,000 dependencies and 32 levels of branches per flow. Inputs can be nested up to 80 levels deep.
- Each Mermaid diagram shows up to 60 elements and 110 links. The Markdown inventory lists every analyzed step. For flows, solid arrows indicate dependencies. Dotted arrows mark entry into a branch or block.

## Development

Use Node.js 24 and npm. The project specifies the Node.js version in [`.nvmrc`](.nvmrc).

```sh
git clone https://github.com/charles-godaert/power-flow-auditor.git power-platform-auditor
cd power-platform-auditor
npm ci
npm run dev
```

To check the production build and its offline cache, run the commands below. Browser tests use Edge on Windows and Chromium on Linux and macOS. On Linux and macOS, install Chromium first with `npx playwright install chromium`.

```sh
npm test
npm run build
npm run test:e2e
npm run preview
```

The app uses React, TypeScript, Vite, fflate, YAML and Mermaid. The [GitHub Actions workflow](.github/workflows/pages.yml) tests changes and publishes the contents of `dist/` to GitHub Pages from `main`.

| Module                                     | Responsibility                                                          |
| ------------------------------------------ | ----------------------------------------------------------------------- |
| [Importer](src/core/importer.ts)           | Read the ZIP index, enforce size limits and load definitions            |
| [Audit engine](src/core/engine.ts)         | Traverse actions, apply rules and calculate scores                      |
| [Power Apps](src/core/canvas.ts)           | Read screens and components and [analyze Power Fx](src/core/powerfx.ts) |
| [Data](src/core/sources.ts)                | SharePoint and Dataverse metadata, columns and relationships            |
| [Documentation](src/core/documentation.ts) | Generate Mermaid diagrams and Markdown reports                          |
| [Cache](scripts/offline.mjs)               | Generate the versioned service worker                                   |

See the [contribution guide](CONTRIBUTING.md#english) to report an issue, propose a rule or test a change. Use fictional data. Never attach a business export to a public issue.

## References and license

See Microsoft’s guides on delegation for [SharePoint](https://learn.microsoft.com/en-us/power-apps/maker/canvas-apps/connections/connection-sharepoint-online) and [Dataverse](https://learn.microsoft.com/en-us/power-apps/maker/canvas-apps/connections/connection-common-data-service), [named formulas](https://learn.microsoft.com/en-us/power-platform/power-fx/reference/object-app) and [component properties](https://learn.microsoft.com/en-us/power-apps/maker/canvas-apps/component-properties).

The checks draw on Microsoft’s guidance on [error handling](https://learn.microsoft.com/en-us/power-automate/guidance/coding-guidelines/error-handling) and [protecting flow data](https://learn.microsoft.com/en-us/power-automate/guidance/coding-guidelines/use-secure-inputs-outputs-triggers).

See Microsoft’s references on [canvas app source files](https://learn.microsoft.com/power-apps/maker/canvas-apps/power-apps-yaml) and [ClearCollect delegation](https://learn.microsoft.com/en-us/power-platform/power-fx/reference/function-clear-collect-clearcollect).

Power Platform Auditor is an independent project under the [MIT license](LICENSE) with no affiliation with Microsoft. Libraries and fonts retain their respective licenses.
