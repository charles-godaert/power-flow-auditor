export type Category = 'quality' | 'performance' | 'security' | 'reliability'
export type Severity = 'critical' | 'warning' | 'info'

export interface Finding {
  rule: string
  category: Category
  severity: Severity
  title: string
  detail: string
  recommendation: string
  /** Readable, sanitized path including action name, or flow name for flow-wide findings. */
  path: string
}
export interface Step {
  id: string
  name: string
  type: string
  connector?: string
  operation?: string
  parentId?: string
  branch?: string
  trigger?: boolean
  after: { id: string; statuses: string[] }[]
}
export interface Assessment {
  id: string
  name: string
  findings: Finding[]
  score: number
  scores: Record<Category, number>
}
export interface Flow extends Assessment {
  steps: Step[]
}
export interface Column {
  origin: 'custom' | 'standard' | 'unknown'
  estimated?: boolean
  name: string
  logicalName: string
  type: string
  inferred: boolean
  required?: boolean
  primary?: boolean
  target?: string
}
export interface Usage {
  page: string
  control: string
  property: string
  mode: 'Lecture' | 'Écriture' | 'Suppression' | 'Liaison'
}
export interface DataSource {
  name: string
  logicalName?: string
  kind: 'SharePoint' | 'Dataverse' | 'Collection' | 'Autre' | 'Indéterminée'
  inferred: boolean
  columns: Column[]
  usages: Usage[]
  findings: Finding[]
}
export interface CanvasPage {
  name: string
  kind: 'Écran' | 'Application' | 'Composant'
  controls: { name: string; type: string; formulas: number }[]
  destinations: string[]
}
export interface CanvasApp extends Assessment {
  pages: CanvasPage[]
  sources: DataSource[]
  formulas: number
  format: 'pa.yaml' | 'Controls JSON'
}
export interface Audit {
  name: string
  flows: Flow[]
  apps?: CanvasApp[]
  warnings: string[]
}
