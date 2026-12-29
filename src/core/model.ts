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
  stepId?: string
  location?: Location
}
export type Location = { page: string; control: string; property: string }
export interface Step {
  table?: {
    site?: string
    name: string
    kind: 'Dataverse' | 'SharePoint'
    mode: Usage['mode'] | 'Surveillance'
    columns: string[]
  }
  variables?: string[]
  child?: string
  reads?: { stepId: string; column: string }[]
  id: string
  name: string
  type: string
  connector?: string
  operation?: string
  parentId?: string
  branch?: string
  trigger?: boolean
  invalidAfter?: boolean
  after: { id: string; statuses: string[] }[]
}
export interface Assessment {
  id: string
  name: string
  findings: Finding[]
  score: number
  scores: Record<Category, number>
}
export const optimizationTitles = {
  parallel: 'Paralléliser les lectures volumineuses',
  columns: 'Limiter les colonnes récupérées',
  filter: 'Filtrer les données à la source',
  loop: 'Remplacer la boucle par une opération sur le tableau',
  batch: 'Regrouper les écritures',
}
export type Optimization = {
  kind: keyof typeof optimizationTitles
  stepIds: string[]
  detail: string
  recommendation: string
}
export interface Flow extends Assessment {
  optimizations?: Optimization[]
  reference?: string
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
export interface Usage extends Location {
  columns?: string[]
  mode: 'Lecture' | 'Écriture' | 'Suppression' | 'Liaison'
}
export interface DataSource {
  site?: string
  name: string
  logicalName?: string
  aliases?: string[]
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
  calls?: (Location & { name: string })[]
  pages: CanvasPage[]
  sources: DataSource[]
  collections: DataSource[]
  formulas: number
  format: 'pa.yaml' | 'Controls JSON'
}
export type DataGroup = Pick<CanvasApp, 'id' | 'name' | 'sources'>
export interface Audit {
  tables?: DataSource[]
  version?: string
  variables?: string[]
  name: string
  flows: Flow[]
  apps?: CanvasApp[]
  warnings: string[]
}
