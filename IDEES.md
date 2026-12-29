# Idées pour de futures versions

Ces pistes restent ouvertes. Elles ne font pas partie de la version 1.4.0.

- **Analyse d’impact automatique.** Croiser les différences entre deux versions avec leurs dépendances pour repérer les composants susceptibles de régresser. Avant d’ajouter une vue, vérifier son utilité sur des cas réels et évaluer la charge visuelle. La consultation manuelle des dépendances reste disponible.
- **Estimation des appels aux connecteurs.** Évaluer les appels par exécution, puis par période si la fréquence est connue. Rendre explicites les hypothèses pour les boucles, les branches, la pagination et les nouvelles tentatives.
