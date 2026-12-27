import { CodeXml, Gauge, ShieldCheck, Activity, CircleAlert, TriangleAlert, Info } from 'lucide-react'
import type { Category, Severity } from './core/model'

export const categories = {
  quality: { label: 'Qualité', icon: CodeXml, summary: 'Nommage des actions et structure du flux' },
  performance: { label: 'Performance', icon: Gauge, summary: 'Boucles et requêtes redondantes' },
  security: { label: 'Sécurité', icon: ShieldCheck, summary: 'Secrets et données sensibles en dur' },
  reliability: { label: 'Fiabilité', icon: Activity, summary: 'Gestion des erreurs et des échecs' },
} as const
export const axes = Object.keys(categories) as Category[]
export const levels = {
  critical: { label: 'Critique', icon: CircleAlert },
  warning: { label: 'Avertissement', icon: TriangleAlert },
  info: { label: 'Information', icon: Info },
} as const
export const priorities = Object.keys(levels) as Severity[]
export const repo = 'https://github.com/charles-godaert/power-flow-auditor'
export function download(text: string, name: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }))
  const link = document.createElement('a')
  link.download = name
  link.href = url
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
