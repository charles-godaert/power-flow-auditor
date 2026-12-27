# Power Flow Auditor

[Read in English](README.en.md) · [Journal des versions](CHANGELOG.md) · [Contribuer](CONTRIBUTING.md)

[**Ouvrir l’application**](https://charles-godaert.github.io/power-flow-auditor/) · [Licence MIT](LICENSE) · [Tests et déploiement](https://github.com/charles-godaert/power-flow-auditor/actions/workflows/pages.yml)

Analysez vos flux cloud Power Automate avant la mise en production. Une solution ZIP ou une définition JSON suffit pour obtenir un score sur 100, localiser les actions à revoir et générer une documentation technique.

**Le fichier reste dans le navigateur.** Aucun compte, aucune API payante et aucune télémétrie applicative. L’interface, les polices et Mermaid sont servis ensemble.

![Accueil de Power Flow Auditor avec la zone d’import et les quatre axes de contrôle](docs/accueil.png)

## Premier audit

1. Dans Power Automate, exportez une solution contenant vos flux cloud, puis déposez le ZIP intact dans l’application. Pour un essai sans données métier, sélectionnez **Essayer la démo**.
2. Dans **Constats**, filtrez par flux, axe ou gravité. Dépliez une ligne pour voir son chemin, le motif du signalement et la recommandation.
3. Dans **Flux**, comparez les notes. Dans **Documentation**, inspectez les dépendances, les branches, les connecteurs et les opérations.
4. **Exporter** propose un rapport Markdown avec diagrammes Mermaid et un fichier JSON de résultats. Chaque diagramme est aussi disponible en SVG ou en source Mermaid.

La démo crée en mémoire une archive synthétique de trois flux et 18 actions. Elle passe par le même import que les fichiers utilisateur. Elle ne sert pas au déploiement dans Power Platform.

![Exemple de rapport sur les trois flux de démonstration](docs/rapport.png)

## Interpréter le score

| Axe         | Contrôles                                                                                                                                |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Qualité     | Noms génériques, blocs vides, plus de 50 actions                                                                                         |
| Performance | Boucles imbriquées, lectures statiques dans une boucle, listes sans filtre ni limite, requêtes identiques                                |
| Sécurité    | Secrets potentiels dans les entrées ou paramètres, URL HTTP, adresses e-mail fixes                                                       |
| Fiabilité   | Appels sans branche d’échec explicite, dépendances invalides, nouvelles tentatives désactivées, boucle sans borne, définition incomplète |

Chaque axe commence à 100 points pour chaque flux. Un constat critique retire 48 points à cet axe, un avertissement 16 et une information 4. Le minimum est zéro. Les quatre axes ont le même poids. Le score global est la moyenne des notes des flux analysés, arrondie à l’entier. Un import partiel déclenche un avertissement.

Ces pondérations sont propres au projet. Un risque critique peut coexister avec une bonne moyenne. **Vérifiez les alertes critiques avant de décider d’une mise en production.** Une lecture répétée peut, par exemple, être volontaire. Une branche configurée pour un échec ne prouve pas qu’elle corrige le problème.

Le moteur examine la définition statique. Il n’exécute aucun flux, ne vérifie ni les droits, ni les connexions réelles, ni les stratégies DLP. Il peut manquer un secret ou produire un faux positif. Utilisez-le en complément du vérificateur de flux Microsoft et des tests d’exécution.

## Confidentialité et fonctionnement hors ligne

Le premier chargement du site nécessite une connexion. Le service worker de production précache uniquement les ressources du site. Une fois le cache initialisé, l’application peut être rouverte hors connexion, y compris pour générer un diagramme. Une mise à jour prend effet après fermeture des onglets de la version précédente. La navigation privée ou les restrictions de stockage peuvent désactiver ce cache.

Le navigateur transmet le fichier à un Web Worker local. Celui-ci vérifie les limites, lit les définitions et renvoie un modèle réduit à l’interface. Les entrées brutes, les expressions et les URL d’appel sont exclues des exports. Les libellés, chemins d’actions et noms métier peuvent être confidentiels. **Relisez chaque export avant de le partager.**

Le rapport n’est pas enregistré par l’application. **Nouvel audit** quitte le rapport courant. Seuls les fichiers que vous téléchargez, le cache des ressources statiques et la préférence de thème persistent. Comme pour tout site statique, le chargement initial entraîne des requêtes vers l’hébergeur.

## Formats et limites

- ZIP standard, stocké ou Deflate, jusqu’à 50 Mio et 10 000 entrées. Les ZIP64 et les archives chiffrées ne sont pas pris en charge.
- Définitions cloud sous `Workflows/*.json`, `Flows/*.json` ou `definition.json`, ainsi que les définitions JSON directes, sous `properties.definition` ou dans `clientdata`. Les flux de bureau et les autres composants de la solution sont hors périmètre.
- 8 Mio par JSON et 32 Mio cumulés. Au plus 500 définitions et 20 000 étapes par import. Le traitement s’arrête après 30 secondes.
- 2 000 étapes, 10 000 dépendances et 32 niveaux de branches par flux. Les entrées imbriquées sont limitées à 80 niveaux.
- Chaque diagramme affiche au plus 60 étapes et 110 liens. L’inventaire Markdown conserve toutes les étapes analysées. Une flèche pleine traduit une dépendance et une flèche pointillée marque l’entrée dans une branche ou un bloc.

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

L’application est écrite en React et TypeScript avec Vite, fflate et Mermaid. Le [workflow GitHub Actions](.github/workflows/pages.yml) vérifie les changements et publie le contenu de `dist/` sur GitHub Pages depuis `main`.

| Module                                     | Rôle                                                       |
| ------------------------------------------ | ---------------------------------------------------------- |
| [Import](src/core/importer.ts)             | Index ZIP, contrôle des tailles et lecture des définitions |
| [Analyse](src/core/engine.ts)              | Parcours des actions, règles et notation                   |
| [Documentation](src/core/documentation.ts) | Graphe Mermaid et rapport Markdown                         |
| [Cache](scripts/offline.mjs)               | Génération du service worker versionné                     |

Le [guide de contribution](CONTRIBUTING.md) explique comment signaler un problème, proposer une règle et tester une modification. Utilisez des données fictives. Ne joignez jamais un export métier à une issue publique.

## Références et licence

Les contrôles s’appuient notamment sur les recommandations Microsoft concernant [la gestion des erreurs](https://learn.microsoft.com/en-us/power-automate/guidance/coding-guidelines/error-handling) et [la protection des données de flux](https://learn.microsoft.com/en-us/power-automate/guidance/coding-guidelines/use-secure-inputs-outputs-triggers).

Projet indépendant sous [licence MIT](LICENSE), sans affiliation avec Microsoft. Les bibliothèques et polices conservent leurs licences respectives.
