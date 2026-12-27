# Power Flow Auditor

[Lire en français](README.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md#english)

[**Open the app**](https://charles-godaert.github.io/power-flow-auditor/) · [MIT license](LICENSE) · [Tests and deployment](https://github.com/charles-godaert/power-flow-auditor/actions/workflows/pages.yml)

Review your Power Automate cloud flows before deploying them. Open a solution ZIP or a JSON definition to get a score out of 100, find the actions that need attention and generate technical documentation.

**Your file stays in your browser.** The app requires no account or paid API and collects no telemetry. The interface, fonts and Mermaid ship together.

![Power Flow Auditor home screen showing the file drop zone and four audit categories](docs/accueil.png)

## Run your first audit

The interface is in French. The steps below use the labels you’ll see on screen.

1. Export a solution containing your cloud flows from Power Automate and drop the ZIP into the app without extracting it. To try the app with sample data, select **Essayer la démo** (Try the demo).
2. In **Constats** (Findings), filter by flow, category or severity. Expand a finding to see the action path, why it was flagged and what to do next.
3. Compare scores in **Flux** (Flows). Open **Documentation** to inspect dependencies, branches, connectors and operations.
4. Choose **Exporter** (Export) to download a Markdown report with Mermaid diagrams or the results as JSON. You can also download each diagram as an SVG or Mermaid source file.

The demo builds a sample ZIP in memory with three flows and 18 actions. It uses the same importer as your files. Use the sample only to try the auditor. It isn’t designed for deployment to Power Platform.

![Sample audit report for the three demo flows](docs/rapport.png)

## Understand the score

| Category    | What the auditor flags                                                                                                  |
| ----------- | ----------------------------------------------------------------------------------------------------------------------- |
| Quality     | Generic names, empty blocks and flows with more than 50 actions                                                         |
| Performance | Nested loops, reads with fixed inputs inside loops, list queries with no filter or limit, and duplicate queries         |
| Security    | Potential secrets in inputs or parameters, plain HTTP URLs and hardcoded email addresses                                |
| Reliability | Calls with no explicit failure path, invalid dependencies, disabled retries, unbounded loops and incomplete definitions |

Each category starts at 100 points per flow. A critical finding deducts 48 points from its category, a warning deducts 16 and an informational finding deducts 4. No category can score below zero. The four categories carry equal weight. The overall score is the average of the analyzed flows’ scores, rounded to the nearest integer. The app warns you if it could only import part of a solution.

These weights are specific to this project. A high score can still hide a critical finding. **Review critical findings before deploying.** Consider the context of each finding. A repeated read may be intentional, and a branch that runs on failure may leave the problem unresolved.

The auditor inspects static definitions. It never runs your flows or checks permissions, live connections or data loss prevention (DLP) policies. It can miss secrets or flag harmless values. Use it alongside Microsoft’s Flow Checker and runtime tests.

## Privacy and offline use

You need a connection for the first visit. The production service worker caches only the site’s assets. Once the cache is ready, you can reopen the app and generate diagrams offline. Updates take effect once you close all tabs running the previous version. Private browsing or storage restrictions may disable the cache.

The browser passes your file to a local Web Worker. It checks limits, reads the definitions and returns a reduced data model to the interface. Exports omit raw inputs, expressions and request URLs. Labels, action paths and business names may still be sensitive. **Review each export before sharing it.**

The app does not save the report. Select **Nouvel audit** (New audit) to leave the current report. Only your downloads, cached site assets and theme preference persist. As with any static website, the initial page load sends requests to the hosting provider.

## Supported formats and limits

- Standard ZIP archives with stored or Deflate-compressed entries, up to 50 MiB and 10,000 entries. ZIP64 and encrypted archives are unsupported.
- Cloud flow definitions in `Workflows/*.json`, `Flows/*.json` or `definition.json`. You can also open a standalone JSON definition, including one nested under `properties.definition` or in `clientdata`. Desktop flows and other solution components are outside the scope of the audit.
- Up to 8 MiB per JSON file and 32 MiB in total after decompression. Each import allows up to 500 definitions and 20,000 steps. Processing stops after 30 seconds.
- Up to 2,000 steps, 10,000 dependencies and 32 levels of branches per flow. Inputs can be nested up to 80 levels deep.
- Each diagram shows up to 60 steps and 110 links. The Markdown inventory lists every analyzed step. Solid arrows indicate dependencies. Dotted arrows mark entry into a branch or block.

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

The app uses React, TypeScript, Vite, fflate and Mermaid. The [GitHub Actions workflow](.github/workflows/pages.yml) tests changes and publishes the contents of `dist/` to GitHub Pages from `main`.

| Module                                     | Responsibility                                               |
| ------------------------------------------ | ------------------------------------------------------------ |
| [Importer](src/core/importer.ts)           | Read the ZIP index, enforce size limits and load definitions |
| [Audit engine](src/core/engine.ts)         | Traverse actions, apply rules and calculate scores           |
| [Documentation](src/core/documentation.ts) | Generate Mermaid diagrams and Markdown reports               |
| [Cache](scripts/offline.mjs)               | Generate the versioned service worker                        |

See the [contribution guide](CONTRIBUTING.md#english) to report an issue, propose a rule or test a change. Use fictional data. Never attach a business export to a public issue.

## References and license

The checks draw on Microsoft’s guidance on [error handling](https://learn.microsoft.com/en-us/power-automate/guidance/coding-guidelines/error-handling) and [protecting flow data](https://learn.microsoft.com/en-us/power-automate/guidance/coding-guidelines/use-secure-inputs-outputs-triggers).

Power Flow Auditor is an independent project under the [MIT license](LICENSE) with no affiliation with Microsoft. Libraries and fonts retain their respective licenses.
