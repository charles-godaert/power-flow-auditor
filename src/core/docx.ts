import { strToU8, zipSync } from 'fflate'
import type { Diagram } from './wordDiagrams'

// Paquet OOXML autonome. Les noms de parties, relations et signets restent internes.
const w = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const r = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const d = 'http://schemas.openxmlformats.org/drawingml/2006'
const pkg = 'http://schemas.openxmlformats.org/package/2006'
const mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.'
const width = 9520 // A4 avec marges de 21 mm, en vingtièmes de point
const navy = '102744',
  blue = '145ECB',
  teal = '00786F',
  ink = '233F5D',
  muted = '4C627B',
  ice = 'EFF4FA'

function escape(value: string) {
  return value
    .replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}
function run(text: string, color = ink, size = 22, bold = false) {
  return `<w:r><w:rPr>${bold ? '<w:b/>' : ''}<w:color w:val="${color}"/><w:sz w:val="${size}"/></w:rPr><w:t xml:space="preserve">${escape(text)}</w:t></w:r>`
}
const tabs = `<w:tabs><w:tab w:val="right" w:pos="${width}"/></w:tabs>`
const tab = '<w:r><w:tab/></w:r>'
const keep = '<w:keepNext/>'
const page = '<w:pageBreakBefore/>'
const gap = (before: number, after: number) => `<w:spacing w:before="${before}" w:after="${after}"/>`
const line = (side: string) =>
  `<w:pBdr><w:${side} w:val="single" w:sz="8" w:space="7" w:color="CBDCED"/></w:pBdr>`
function para(body: string, props = '') {
  return `<w:p><w:pPr>${props}</w:pPr>${body}</w:p>`
}
const styles = `<w:styles xmlns:w="${w}">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:lang w:val="fr-FR"/></w:rPr></w:rPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:pPr><w:widowControl/><w:spacing w:after="110" w:line="270" w:lineRule="auto"/></w:pPr></w:style>
${[1, 2, 3].map((n) => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr>${keep}<w:keepLines/>${gap(n === 1 ? 0 : 210, 110)}<w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:color w:val="${navy}"/><w:sz w:val="${[0, 46, 31, 25][n]}"/></w:rPr></w:style>`).join('')}
</w:styles>`

const rel = (id: string, kind: string, path: string) =>
  `<Relationship Id="${id}" Type="${r}/${kind}" Target="${path}"/>`
const rels = (body: string) => `<Relationships xmlns="${pkg}/relationships">${body}</Relationships>`
const parts = ['document', 'styles', 'header', 'footer']
const types = `<Types xmlns="${pkg}/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>
${parts.map((p) => `<Override PartName="/word/${p}.xml" ContentType="${mime}${p === 'document' ? 'document.main' : p}+xml"/>`).join('')}
</Types>`

function grid(
  widths: number[],
  rows: string[][],
  color: (i: number, j: number) => string,
  padding = 100,
) {
  const sizes = widths.map((v) => Math.round((width * v) / 100))
  sizes[0] += width - sizes.reduce((a, b) => a + b)
  const margin = ['top', 'left', 'bottom', 'right']
    .map((k) => `<w:${k} w:w="${padding}" w:type="dxa"/>`)
    .join('')
  return `<w:tbl><w:tblPr><w:tblW w:w="${width}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar>${margin}</w:tblCellMar></w:tblPr>
<w:tblGrid>${sizes.map((n) => `<w:gridCol w:w="${n}"/>`).join('')}</w:tblGrid>
${rows.map((row, i) => `<w:tr><w:trPr>${row.some((cell) => cell.length > 6000) ? '' : '<w:cantSplit/>'}${!i && rows.length > 1 ? '<w:tblHeader/>' : ''}</w:trPr>${row.map((cell, j) => `<w:tc><w:tcPr><w:tcW w:w="${sizes[j]}" w:type="dxa"/><w:shd w:val="clear" w:fill="${color(i, j)}"/></w:tcPr>${cell}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`
}
const number = (n: number) => String(n).padStart(2, '0')
const field = (name: string) =>
  `<w:fldSimple w:instr="${name}">${run('1', navy, 18, true)}</w:fldSimple>`
const link = (anchor: string, body: string) => `<w:hyperlink w:anchor="${anchor}">${body}</w:hyperlink>`

export class Docx {
  private pages: string[] = []
  private contents: string[] = []
  private images: Diagram[] = []

  chapter(title: string, summary: string) {
    const id = this.contents.length + 1
    this.contents.push(
      para(
        link(
          'chapter' + id,
          run(number(id) + '     ', teal, 21, true) +
            run(title, blue, 23, true) +
            tab +
            run(summary, muted, 19),
        ),
        tabs + gap(150, 150),
      ),
    )
    this.pages.push(
      para(
        `<w:bookmarkStart w:id="${id}" w:name="chapter${id}"/>` +
          run(number(id) + '   /   ', teal, 28, true) +
          run(title, navy, 44, true) +
          `<w:bookmarkEnd w:id="${id}"/>`,
        '<w:pStyle w:val="Heading1"/>' + page,
      ),
    )
  }

  heading(title: string, level: 2 | 3 = 2, newPage = false) {
    this.pages.push(
      para(
        run(title, level === 2 ? navy : teal, level === 2 ? 31 : 25, true),
        `<w:pStyle w:val="Heading${level}"/>` + (newPage ? page : ''),
      ),
    )
  }
  text(text: string, small = false, withNext = false) {
    this.pages.push(para(run(text, muted, small ? 19 : 22), withNext ? keep : ''))
  }
  table(headers: string[], sizes: number[], rows: string[][], padding = 95) {
    if (!rows.length) return
    const compact = rows.length <= 7 && rows.every((row) => row.join('').length < 95)
    const body = [headers, ...rows].map((row, i) =>
      row.map((cell, j) => {
        const header = i === 0
        return (cell || '—')
          .split('\n')
          .map((part, k) =>
            para(
              run(
                part,
                header ? 'FFFFFF' : k ? muted : j ? ink : navy,
                header || k ? 18 : 20,
                header || (!j && !k),
              ),
              (header || (compact && i < rows.length) || i === rows.length - 1 ? keep : '') +
                `<w:wordWrap w:val="0"/><w:spacing w:before="${k ? 30 : 0}" w:after="0" w:line="244" w:lineRule="auto"/>`,
            ),
          )
          .join('')
      }),
    )
    this.pages.push(grid(sizes, body, (i) => (!i ? navy : i % 2 ? ice : 'FAFCFE'), padding))
  }
  figure(img: Diagram) {
    const id = this.images.push(img)
    const extent = `cx="${width * 635}" cy="${Math.round((width * 635 * img.height) / img.width)}"`
    this.pages.push(
      para(
        `<w:r><w:drawing><wp:inline xmlns:wp="${d}/wordprocessingDrawing" xmlns:a="${d}/main">
<wp:extent ${extent}/><wp:docPr id="${id}" name="Schéma ${id}" descr="${escape(img.caption)}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>
<a:graphic><a:graphicData uri="${d}/picture"><pic:pic xmlns:pic="${d}/picture">
<pic:nvPicPr><pic:cNvPr id="${id}" name="schema${id}.png"/><pic:cNvPicPr/></pic:nvPicPr>
<pic:blipFill><a:blip r:embed="image${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${extent}/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>
</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`,
        keep + '<w:spacing w:after="45" w:line="240" w:lineRule="auto"/>',
      ),
    )
    this.text(img.caption, true)
  }
  async build(title: string, subtitle: string, stats: [number, string][], signal?: AbortSignal) {
    const cover = [
      para(run('DOCUMENTATION TECHNIQUE', blue, 23, true), gap(580, 240)),
      grid(
        [100],
        [
          [
            para(run(title, 'FFFFFF', title.length > 65 ? 42 : 60, true), gap(110, 170)) +
              para(run(subtitle, 'C8E1FE', 23), gap(0, 130)),
          ],
        ],
        () => navy,
        330,
      ),
      para('', gap(0, 0) + '<w:rPr><w:sz w:val="6"/></w:rPr>'),
      grid(
        stats.map(() => 100 / stats.length),
        [
          stats.map(
            ([n, s], i) =>
              para(run(n.toLocaleString('fr-FR'), i % 2 ? teal : blue, 38, true), gap(0, 25)) +
              para(run(s, ink, 20), gap(0, 0)),
          ),
        ],
        (_, j) => (j % 2 ? 'E6F5F3' : ice),
        185,
      ),
      para(
        `<w:bookmarkStart w:id="0" w:name="sommaire"/>` +
          run('Sommaire', navy, 32, true) +
          '<w:bookmarkEnd w:id="0"/>',
        keep + gap(570, 175),
      ),
      ...this.contents,
      para(
        run(
          'Document généré localement à partir des composants lisibles de l’export. Les noms métier restent visibles. Relisez le document avant de le partager.',
          muted,
          19,
        ),
        gap(500, 0),
      ),
    ]
    const sect = `<w:sectPr><w:headerReference w:type="default" r:id="header"/><w:footerReference w:type="default" r:id="footer"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1250" w:right="1193" w:bottom="1230" w:left="1193" w:header="595" w:footer="580" w:gutter="0"/></w:sectPr>`
    const header = para(
      run('POWER PLATFORM', navy, 19, true) +
        run('   /   AUDITOR', teal, 19, true) +
        tab +
        link('sommaire', run('Sommaire', blue, 19, true)),
      line('bottom') + tabs,
    )
    const footer = para(
      run('DOCUMENTATION TECHNIQUE', muted, 17, true) +
        tab +
        field('PAGE') +
        run('   /   ', teal, 18) +
        field('NUMPAGES'),
      line('top') + tabs,
    )
    const files: Record<string, Uint8Array> = {}
    const prolog = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    const xml = (name: string, body: string) => {
      files[name] = strToU8(prolog + body)
    }
    xml('[Content_Types].xml', types)
    xml('_rels/.rels', rels(rel('main', 'officeDocument', 'word/document.xml')))
    xml('word/styles.xml', styles)
    xml('word/header.xml', `<w:hdr xmlns:w="${w}">${header}</w:hdr>`)
    xml('word/footer.xml', `<w:ftr xmlns:w="${w}">${footer}</w:ftr>`)
    // Le navigateur encode les sections sans concaténer toute la solution en une chaîne.
    const main = new Blob([
      prolog,
      '<w:document xmlns:w="' + w + '" xmlns:r="' + r + '"><w:body>',
      ...cover,
      ...this.pages,
      sect,
      '</w:body></w:document>',
    ])
    this.pages = []
    files['word/document.xml'] = new Uint8Array(await main.arrayBuffer())
    signal?.throwIfAborted()
    const relations = parts.slice(1).map((p) => rel(p, p, p + '.xml'))
    this.images.forEach(({ png }, i) => {
      const path = `media/schema${i + 1}.png`
      files['word/' + path] = png
      relations.push(rel('image' + (i + 1), 'image', path))
    })
    xml('word/_rels/document.xml.rels', rels(relations.join('')))
    // Les tailles doivent figurer dans les en-têtes ZIP locaux pour certains lecteurs bureautiques.
    return new Blob([zipSync(files, { level: 4 })], { type: mime + 'document' })
  }
}
