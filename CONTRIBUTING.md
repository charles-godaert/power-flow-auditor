# Contribuer à Power Platform Auditor

[English](#english) · [README](README.md) · [Journal des versions](CHANGELOG.md)

## Signaler un problème

Recherchez un cas similaire dans les [issues](https://github.com/charles-godaert/power-flow-auditor/issues). Pour reproduire le problème, indiquez le navigateur, les étapes, le résultat attendu et le résultat obtenu. Pour un faux positif ou un cas manqué, précisez l’identifiant de la règle et le chemin de l’action.

**Utilisez uniquement des données fictives.** Essayez de reproduire le problème avec la démo ou un JSON minimal. Les noms de flux et d’actions peuvent être sensibles, même dans un rapport. Ne publiez aucun export métier, secret ou capture contenant des données réelles.

## Préparer une modification

Créez une branche depuis `main`. Avec Node.js 24 et npm, lancez `npm ci`, puis `npm run dev` à la racine du dépôt.

- Pour une règle, décrivez le risque et la correction proposée dans le [moteur d’analyse](src/core/engine.ts). Ajoutez dans [les tests du moteur](tests/engine.test.ts) un cas qui déclenche la règle et un contre-exemple. Par exemple, `PER-03` doit signaler une lecture `GetItems` sans filtre ni limite et laisser passer la même lecture avec `$top: 10`.
- Pour Power Apps, les [règles](src/core/appRules.ts) sont appliquées par [l’analyseur Power Fx](src/core/powerfx.ts). Les [tests canevas](tests/canvas.test.ts) construisent de petits exports fictifs. Distinguez les colonnes déclarées des déductions et gardez les lignes des extraits hors du rapport.
- Pour un changement d’import ou d’export, vérifiez que les fichiers restent dans le navigateur et que les valeurs brutes ne se retrouvent pas dans les rapports. Le ZIP direct **Export LLM** conserve les valeurs de la solution sans ajouter de constats. Vérifiez séparément le masquage facultatif du ZIP personnalisé et du schéma TXT. Utilisez les [tests de conversion](tests/llm.test.ts) et les [tests Playwright](e2e/audit.spec.ts) avec des valeurs fictives.
- Si le comportement documenté change, actualisez les README [français](README.md) et [anglais](README.en.md).

## Vérifier et proposer

Les tests navigateur utilisent Edge sous Windows. Sous Linux ou macOS, installez Chromium avec `npx playwright install chromium`. Sous Linux, `npx playwright install --with-deps chromium --only-shell` installe aussi les dépendances système nécessaires aux tests, comme dans la [CI](.github/workflows/pages.yml).

```sh
npm test
npm run build
npm run test:e2e
```

Les tests navigateur utilisent le contenu de `dist/`. Relancez la compilation après chaque changement du code à tester. Si vous modifiez uniquement la documentation, vérifiez les liens, puis contrôlez le format avec `npx prettier --check "*.md"`.

Ouvrez une pull request vers `main`. Résumez le problème, la modification et les vérifications effectuées. Pour un changement visuel, une capture réalisée avec la démo facilite la revue.

## English

[English README](README.en.md) · [Changelog](CHANGELOG.md)

### Report a problem

Check [existing issues](https://github.com/charles-godaert/power-flow-auditor/issues) first. Include your browser, steps to reproduce, what you expected and what happened. For a false positive or a missed finding, include the rule ID and action path.

**Use fictional data only.** Try to reproduce the problem with the demo or a minimal JSON file. Even a report can expose sensitive flow and action names. Never post business exports, secrets or screenshots containing real data.

### Make a change

Create a branch from `main`. With Node.js 24 and npm, run `npm ci` and then `npm run dev` from the repository root.

- For an audit rule, describe the risk and recommended fix in the [audit engine](src/core/engine.ts). Add both a matching case and a counterexample to the [engine tests](tests/engine.test.ts). For example, `PER-03` should flag a `GetItems` call with no filter or limit and accept the same call with `$top: 10`.
- For Power Apps, the [Power Fx analyzer](src/core/powerfx.ts) applies the [app rules](src/core/appRules.ts). The [canvas tests](tests/canvas.test.ts) build small fictional exports. Distinguish declared columns from inferred ones and keep sample rows out of reports.
- For import or export changes, check that files stay in the browser and raw values stay out of reports. The direct **Export LLM** ZIP must preserve solution values and exclude audit findings. Check optional masking for custom ZIPs and schema TXT files separately. Use the [conversion tests](tests/llm.test.ts) and [Playwright tests](e2e/audit.spec.ts) with fictional values.
- If documented behavior changes, update both the [French](README.md) and [English](README.en.md) READMEs.

### Test and submit

Browser tests use Edge on Windows. On Linux and macOS, install Chromium with `npx playwright install chromium`. On Linux, `npx playwright install --with-deps chromium --only-shell` also installs the required system libraries, as in [CI](.github/workflows/pages.yml).

```sh
npm test
npm run build
npm run test:e2e
```

The browser tests use the files in `dist/`. Rebuild after changing the code under test. For documentation-only changes, check the links and run `npx prettier --check "*.md"`.

Open a pull request against `main`. Summarize the problem, your change and the checks you ran. For a visual change, a screenshot using the demo helps reviewers.
