import { strToU8, zipSync } from 'fflate'
import { pending, statuses, type Results, type TestCase } from './recipe'

// Une feuille sans formule, macro ou lien externe. Les libellés et les commentaires
// restent des cellules texte même s’ils commencent par « = », « + » ou « @ ».
const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml'
function escapeXml(text: string) {
  return text
    .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/_x[\da-f]{4}_/gi, (s) => '_x005F_' + s.slice(1))
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}
function row(values: string[], n: number) {
  const cells = values.map(
    (value, i) =>
      '<c r="' +
      'ABCDEFGH'[i] +
      n +
      '" t="inlineStr" s="' +
      (n <= 2 ? 1 : 0) +
      '"><is><t xml:space="preserve">' +
      escapeXml(value) +
      '</t></is></c>',
  )
  return (
    '<row r="' + n + '" ht="' + (n <= 2 ? 26 : 84) + '" customHeight="1">' + cells.join('') + '</row>'
  )
}
function relations(...parts: [string, string][]) {
  return strToU8(
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      parts
        .map(
          ([kind, target], i) =>
            '<Relationship Id="rId' +
            (i + 1) +
            '" Type="' +
            rel +
            '/' +
            kind +
            '" Target="' +
            target +
            '"/>',
        )
        .join('') +
      '</Relationships>',
  )
}

export function recipeExcel(title: string, cases: TestCase[], results: Results) {
  const headers = [
    'N°',
    'Priorité',
    'Composant',
    'Emplacement',
    'Action',
    'Résultat attendu',
    'Statut',
    'Commentaire',
  ]
  const rows = [row(['Cahier de recette · ' + title], 1), row(headers, 2)]
  for (const [i, c] of cases.entries()) {
    const { status, comment } = results[i] ?? pending
    rows.push(
      row(
        [String(i + 1), c.priority, c.component, c.location, c.action, c.expected, status, comment],
        i + 3,
      ),
    )
  }
  const widths = [7, 13, 30, 30, 48, 48, 19, 40].map(
    (w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>',
  )
  const bytes = zipSync({
    '[Content_Types].xml':
      strToU8(`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/>
      <Override PartName="/xl/worksheets/sheet1.xml" ContentType="${type}.worksheet+xml"/>
      <Override PartName="/xl/styles.xml" ContentType="${type}.styles+xml"/></Types>`),
    '_rels/.rels': relations(['officeDocument', 'xl/workbook.xml']),
    'xl/_rels/workbook.xml.rels': relations(
      ['worksheet', 'worksheets/sheet1.xml'],
      ['styles', 'styles.xml'],
    ),
    'xl/workbook.xml': strToU8(
      `<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets><sheet name="Recette" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ),
    'xl/styles.xml': strToU8(`<styleSheet xmlns="${ns}">
      <fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>
      <fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF17477F"/><bgColor indexed="64"/></patternFill></fill></fills>
      <borders count="1"><border/></borders>
      <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
      <cellXfs count="2">
        <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
        <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf>
      </cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`),
    'xl/worksheets/sheet1.xml': strToU8(`<worksheet xmlns="${ns}">
      <sheetViews><sheetView workbookViewId="0"><pane ySplit="2" topLeftCell="A3" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
      <cols>${widths.join('')}</cols><sheetData>${rows.join('')}</sheetData>
      <autoFilter ref="A2:H${rows.length}"/><mergeCells count="1"><mergeCell ref="A1:H1"/></mergeCells>
      <dataValidations count="1"><dataValidation type="list" sqref="G3:G${rows.length}"><formula1>"${statuses.join(',')}"</formula1></dataValidation></dataValidations>
      </worksheet>`),
  })
  return new Blob([Uint8Array.from(bytes)], { type: type + '.sheet' })
}
