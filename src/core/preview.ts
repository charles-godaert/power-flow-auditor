import type { Column } from './model'

// Ces valeurs sont construites uniquement pour illustrer la grille, jamais pour le rapport.
export function example(column: Column, i: number) {
  const name = column.name.toLowerCase()
  if (column.primary || /^id$/.test(name)) return String(i + 1)
  if (column.target) return column.target + ' n° ' + (i + 1)
  if (column.type === 'Oui / Non') return ['Non', 'Oui', 'Non'][i]
  if (column.type === 'Date') return ['02/04/2026', '05/04/2026', '11/04/2026'][i]
  if (column.type === 'Nombre') return String([12, 36, 24][i])
  if (/e-?mail|courriel/.test(name)) return 'exemple' + (i + 1) + '@example.invalid'
  if (column.type === 'Personne' || /^(nom complet|contact)$/.test(name))
    return ['Camille D.', 'Alex B.', 'Lou M.'][i]
  if (/^(titre|title|objet)$/.test(name)) return ['Accès au site', 'Nouveau poste', 'Badge visiteur'][i]
  if (/^(service|équipe)$/.test(name)) return ['Direction', 'Support', 'Accueil'][i]
  if (column.type === 'Choix' || /^(statut|status|état)$/.test(name))
    return ['À traiter', 'Validé', 'En attente'][i]
  if (column.type === 'Identifiant') return 'ID-00' + (i + 1)
  return column.name + ' ' + (i + 1)
}

export interface Preview {
  columns: Column[]
  rows: string[][]
}

// Lecture bornée des exports Excel/SharePoint, avec guillemets doublés et champs multilignes.
function csv(text: string): string[][] {
  const head = text.split(/\r?\n/, 1)[0].replace(/"[^"]*"/g, '')
  const separator = head.includes(';') ? ';' : head.includes('\t') ? '\t' : ','
  const rows: string[][] = []
  let row: string[] = [],
    cell = '',
    quoted = false
  for (let i = 0; i <= text.length; i++) {
    const ch = text[i]
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"'
        i++
      } else quoted = !quoted
    } else if (i === text.length || (!quoted && (ch === separator || ch === '\n' || ch === '\r'))) {
      if (row.length >= 1000 || quoted) throw new Error()
      row.push(cell)
      cell = ''
      if (ch === separator) continue
      if (ch === '\r' && text[i + 1] === '\n') i++
      if (row.some(Boolean)) rows.push(row)
      if (rows.length === 51) break
      row = []
    } else cell += ch
  }
  return rows
}

export function previewRows(text: string, format: 'json' | 'csv', columns: Column[]): Preview {
  let records: Record<string, unknown>[]
  const clean = text.replace(/^\uFEFF/, '')
  if (format === 'json') {
    const data = JSON.parse(clean)
    const list = Array.isArray(data) ? data : data?.value
    if (!Array.isArray(list)) throw new Error()
    records = list.slice(0, 50)
    if (records.some((r) => !r || typeof r !== 'object' || Array.isArray(r))) throw new Error()
  } else {
    const [names, ...rows] = csv(clean)
    if (!names || rows.some((r) => r.length !== names.length)) throw new Error()
    records = rows.map((r) => Object.fromEntries(names.map((name, i) => [name, r[i]])))
  }
  if (!records.length) throw new Error()
  const normalize = (s: string) => s.trim().normalize('NFC').toLowerCase()
  const headers = new Map(
    records.flatMap((row) => Object.keys(row).map((key) => [normalize(key), key] as const)),
  )
  const pairs = columns.flatMap((column) => {
    const key = headers.get(normalize(column.logicalName)) ?? headers.get(normalize(column.name))
    return key ? [{ key, column }] : []
  })
  if (!pairs.length) throw new Error()
  return {
    columns: pairs.map((p) => p.column),
    rows: records.map((row) =>
      pairs.map(({ key }) => {
        const v = Object.hasOwn(row, key) ? row[key] : null
        if (typeof v === 'boolean') return v ? 'Oui' : 'Non'
        if (typeof v === 'object') return v === null ? '—' : 'Valeur complexe'
        return String(v).slice(0, 160) || '—'
      }),
    ),
  }
}
