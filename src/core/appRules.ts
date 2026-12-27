import type { Rule } from './engine'

export const appRules = {
  'APP-01': {
    category: 'quality',
    severity: 'info',
    title: 'Nom de contrôle générique',
    recommendation: 'Donnez au contrôle un nom qui décrit son rôle, par exemple « EnregistrerDemande ».',
  },
  'APP-02': {
    category: 'performance',
    severity: 'warning',
    title: 'Copie d’une source dans une collection',
    recommendation:
      'Vérifiez la délégation et le volume chargé. Préférez une galerie filtrée sur la source à une copie complète.',
  },
  'APP-03': {
    category: 'performance',
    severity: 'warning',
    title: 'Appels répétés dans ForAll',
    recommendation:
      'Mesurez le nombre de requêtes. Préparez les changements ensemble et privilégiez une opération groupée si la source le permet.',
  },
  'APP-04': {
    category: 'security',
    severity: 'critical',
    title: 'Secret potentiel dans une formule',
    recommendation:
      'Retirez la valeur de l’application cliente. Utilisez une connexion sécurisée et renouvelez le secret si nécessaire.',
  },
  'APP-05': {
    category: 'reliability',
    severity: 'warning',
    title: 'Modification sans gestion d’erreur visible',
    recommendation:
      'Traitez les erreurs avec IfError ou Errors et ne confirmez la modification qu’après réussite.',
  },
  'APP-06': {
    category: 'reliability',
    severity: 'critical',
    title: 'Suppression sans condition restrictive',
    recommendation:
      'Vérifiez le périmètre de RemoveIf, filtrez les enregistrements à supprimer et demandez une confirmation.',
  },
  'APP-07': {
    category: 'performance',
    severity: 'info',
    title: 'Navigation au démarrage',
    recommendation:
      'Étudiez App.StartScreen pour afficher le premier écran sans attendre la fin de OnStart.',
  },
  'APP-08': {
    category: 'security',
    severity: 'warning',
    title: 'Lien HTTP non chiffré',
    recommendation: 'Vérifiez la destination et utilisez une adresse HTTPS dans Launch ou Download.',
  },
} satisfies Record<string, Rule>
