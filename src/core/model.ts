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
export interface Flow {
  id: string
  name: string
  steps: Step[]
  findings: Finding[]
  score: number
  scores: Record<Category, number>
}
export interface Audit {
  name: string
  flows: Flow[]
  warnings: string[]
}
