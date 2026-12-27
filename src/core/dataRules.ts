import type { Rule } from './engine'
import type { DataSource, Finding } from './model'

// Ces constats portent sur la couverture du schéma, jamais sur le contenu des lignes.
export const dataRules = {
  'DAT-01': {
    category: 'quality',
    severity: 'warning',
    title: 'Structure indisponible',
    recommendation:
      'Vérifiez le schéma dans la source et exportez l’application complète avec ses métadonnées.',
  },
  'DAT-02': {
    category: 'reliability',
    severity: 'info',
    title: 'Origine des colonnes à confirmer',
    recommendation:
      'Affichez les colonnes d’origine indéterminée et vérifiez leur définition dans la source.',
  },
  'DAT-03': {
    category: 'quality',
    severity: 'info',
    title: 'Aucune utilisation directe détectée',
    recommendation: 'Recherchez les usages indirects ou dynamiques avant de retirer cette source.',
  },
} satisfies Record<string, Rule>

export function dataFindings(source: DataSource) {
  const findings: Finding[] = []
  function add(rule: keyof typeof dataRules, detail: string) {
    findings.push({ rule, ...dataRules[rule], path: source.name, detail })
  }
  if (!source.columns.length)
    add('DAT-01', 'Aucune colonne n’a pu être reconstituée à partir de cet export.')
  if (source.columns.some((c) => c.origin === 'unknown'))
    add(
      'DAT-02',
      'L’export ne permet pas de distinguer toutes les colonnes personnalisées des colonnes préconfigurées.',
    )
  if (!source.usages.length)
    add('DAT-03', 'La source est présente, mais aucune propriété analysée ne la référence directement.')
  return findings
}
