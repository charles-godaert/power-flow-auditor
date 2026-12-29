# Idées pour de futures versions

Ces pistes restent ouvertes. Elles sont à réexaminer après la version 1.5.0.

- **Analyse d’impact automatique.** Croiser les différences entre deux versions avec leurs dépendances pour repérer les composants susceptibles de régresser. Avant d’ajouter une vue, vérifier son utilité sur des cas réels et évaluer la charge visuelle. La consultation manuelle des dépendances reste disponible.
- **Estimation des appels aux connecteurs.** Évaluer les appels par exécution, puis par période si la fréquence est connue. Rendre explicites les hypothèses pour les boucles, les branches, la pagination et les nouvelles tentatives.

## Points à confirmer avant d’ajouter des contrôles

- **Échanges Power Apps et Power Automate.** Vérifier sur des exports réels si l’on peut repérer une signature de flux obsolète côté application, au-delà des contrôles Microsoft et des références déjà signalées. Éviter les alertes sur les contrats impossibles à reconstituer.
- **Performances Power Apps.** Évaluer les lectures répétées dans une galerie et les séquences de chargement initial. Mesurer ce qu’elles apportent en plus des règles existantes sur les collections, les boucles, la navigation au démarrage et la délégation.

## Autres pistes

- Repérer les incohérences de nommage dans une solution.
- Localiser les formules Power Fx inutilement complexes.
- Étendre la recherche globale au contenu des expressions Power Automate.
- Repérer les flux susceptibles de se déclencher récursivement.
- Générer des diagrammes de séquence pour les échanges entre composants.
- Permettre de personnaliser les règles d’audit.
- Comparer plusieurs applications d’une même solution.
