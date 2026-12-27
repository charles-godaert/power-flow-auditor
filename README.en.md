# Power Platform Auditor

[Lire en français](README.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md#english)

[**Open the app**](https://charles-godaert.github.io/power-flow-auditor/) · [MIT license](LICENSE) · [Tests and deployment](https://github.com/charles-godaert/power-flow-auditor/actions/workflows/pages.yml)

Audit Power Automate cloud flows and Power Apps canvas apps. Drop in a solution ZIP, flow JSON definition or Power Apps file. Get a score out of 100, locate risks and document dependencies and data sources.

**Your file stays in your browser.** The app requires no account or paid API and collects no telemetry. The interface, fonts and Mermaid ship together.

![Power Platform Auditor home screen showing the file drop zone and four audit categories](docs/accueil.png)

## Audit Power Automate flows

The interface is in French. The steps below use the labels you’ll see on screen.

1. Export a solution containing your cloud flows from Power Automate and drop the ZIP into the app without extracting it. To try the app with sample data, select **Essayer la démo** (Try the demo).
2. Select **Flux** (Flows). In **Constats** (Findings), filter by flow, category or severity. Expand a finding to see the action path, why it was flagged and what to do next.
3. Compare scores in **Liste des flux** (Flow list). Open **Documentation** to inspect dependencies, branches, connectors and operations.
4. Choose **Exporter** (Export) to download a Markdown report with Mermaid diagrams or the results as JSON. You can also download each diagram as an SVG or Mermaid source file.

The demo builds a sample ZIP in memory with a canvas app, four sources and three flows totaling 18 actions. It uses the same importer as your files. Use the sample only to try the auditor. It isn’t designed for deployment to Power Platform.

![Sample audit report for the three demo flows](docs/rapport.png)

## Audit a Power Apps canvas app

1. Download the `.msapp` file from Power Apps Studio, open a solution ZIP containing apps and flows, or try **Essayer la démo**.
2. In **Applications** (Apps), open **Constats** (Findings). Rules `APP-01` through `APP-08` flag generic controls, potentially incomplete copies, calls in loops, possible secrets, unhandled errors, unrestricted deletes, navigation on startup and plain HTTP links.
3. In **Écrans et contrôles** (Screens and controls), choose an app and a screen. The diagram connects screens to sources. The inventory shows controls and the number of properties analyzed. Select a source to inspect its usage.
4. In **Données** (Data), choose a SharePoint Online list, Dataverse table or collection. **Colonnes et relations** (Columns and relationships) shows technical names, types, keys, required fields and available references. In the demo, follow the link from **Clients** to **Contacts**.

![Power Apps screen navigation and data sources](docs/application.png)

![Preview of a fictional SharePoint list and the controls that read or update it](docs/donnees.png)

### Choose which columns to display

**Données** (Data) shows custom columns by default. Check **Afficher les colonnes préconfigurées** (Show built-in columns) to include fields such as ID, Title and Created By. The filter applies to the preview, local samples and schema. Exported reports retain all identified columns.

The auditor uses metadata such as [Dataverse IsCustomAttribute](https://learn.microsoft.com/en-us/dotnet/api/microsoft.xrm.sdk.metadata.attributemetadata?view=dataverse-sdk-latest) and [SharePoint FromBaseType](https://learn.microsoft.com/en-us/previous-versions/office/sharepoint-csom/ee541663%28v%3Doffice.15%29). When unavailable, it estimates origin from technical names. For example, a renamed title field retains the internal name `Title`. Unclassified columns stay hidden until you enable **Origine indéterminée** (Unknown origin). Classification cannot identify who created a column.

**Constats sur les données** (Data findings) flags missing schemas, uncertain column origins and sources with no direct usage detected. These three checks have no effect on app or flow scores.

### Where does the data come from?

The schema is partial. The auditor combines export metadata with Power Fx references such as `Items`, `DataSource`, `ThisItem`, `DataField`, `Filter` and `Patch`. It marks inferred columns. It may miss aliases, dynamic formulas and relationships absent from the export. It never connects to your data sources.

**The three default rows are fictional.** To view your own rows, use **Ouvrir un extrait** (Open a sample) with a UTF-8 CSV with headers (comma, semicolon or tab) or JSON (an array of objects or a `value` array). The grid matches headers to display or technical names. It shows only matching columns and up to 50 rows, 100 columns at a time and 160 characters per cell. Filter columns to see the rest. The sample must be at most 2 MiB. It stays in memory until you change sources or leave the Data tab. Exports exclude both sample and fictional rows.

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

The browser passes your file to a local Web Worker. It checks limits, reads the definitions and returns a reduced data model to the interface. Exports omit raw inputs, expressions and request URLs. Labels, action paths, control names, table names and column names may still be sensitive. **Review each export before sharing it.**

The app does not save the report. Select **Nouvel audit** (New audit) to leave the current report. Only your downloads, cached site assets and theme preference persist. As with any static website, the initial page load sends requests to the hosting provider.

## Supported formats and limits

- Standard ZIP archives with stored or Deflate-compressed entries, up to 50 MiB and 10,000 entries. ZIP64 and encrypted archives are unsupported.
- Cloud flow definitions in `Workflows/*.json`, `Flows/*.json` or `definition.json`. You can also open a standalone JSON definition, including one nested under `properties.definition` or in `clientdata`. Desktop flows and model-driven apps are outside the scope of the audit.
- Canvas apps as individual `.msapp` files or inside a ZIP, a zipped `Src/` directory or an individual `.pa.yaml` file. The auditor prefers `Src/*.pa.yaml` and attempts to read legacy `Controls/*.json` files if YAML is absent. A single screen may lack context.
- Up to 25 apps and 50 MiB of `.msapp` files combined. Up to 16 MiB per selected internal file and 64 MiB total decompressed app content. Each app allows up to 1,000 selected files, 5,000 elements, 50,000 properties, 200 sources, 10,000 columns and 15,000 usages.
- For flows, up to 8 MiB per JSON file and 32 MiB in total after decompression. Each import allows up to 500 definitions and 20,000 steps. Processing stops after 30 seconds.
- Up to 2,000 steps, 10,000 dependencies and 32 levels of branches per flow. Inputs can be nested up to 80 levels deep.
- Each diagram shows up to 60 elements and 110 links. The Markdown inventory lists every analyzed step. For flows, solid arrows indicate dependencies. Dotted arrows mark entry into a branch or block.

## Development

Use Node.js 24 and npm. The project specifies the Node.js version in [`.nvmrc`](.nvmrc).

```sh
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

The checks draw on Microsoft’s guidance on [error handling](https://learn.microsoft.com/en-us/power-automate/guidance/coding-guidelines/error-handling) and [protecting flow data](https://learn.microsoft.com/en-us/power-automate/guidance/coding-guidelines/use-secure-inputs-outputs-triggers).

See Microsoft’s references on [canvas app source files](https://learn.microsoft.com/power-apps/maker/canvas-apps/power-apps-yaml) and [ClearCollect delegation](https://learn.microsoft.com/en-us/power-platform/power-fx/reference/function-clear-collect-clearcollect).

Power Platform Auditor is an independent project under the [MIT license](LICENSE) with no affiliation with Microsoft. Libraries and fonts retain their respective licenses.
