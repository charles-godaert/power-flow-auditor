import mermaid from 'mermaid/slim'
import { flowchart } from '@mermaid-js/diagram-flowchart'

const ready = mermaid.registerPlugins([flowchart])
export async function render(source: string) {
  await ready
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    themeVariables: {
      primaryColor: '#edf4ff',
      primaryTextColor: '#102952',
      nodeTextColor: '#102952',
      primaryBorderColor: '#7ba7e5',
      lineColor: '#778cb5',
      fontFamily: 'Segoe UI, Arial, sans-serif',
      fontSize: '15px',
    },
  })
  const { svg } = await mermaid.render('flowDiagram', source)
  // Give the standalone SVG an intrinsic size even when Mermaid uses responsive output.
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const el = doc.documentElement
  if (el.localName !== 'svg') throw new Error('Invalid SVG')
  const [, , w, h] = (el.getAttribute('viewBox') ?? '').split(/[ ,]+/).map(Number)
  if (w > 0 && h > 0) {
    el.setAttribute('width', String(w))
    el.setAttribute('height', String(h))
    // Mermaid also stores the color and font custom properties on the root.
    el.setAttribute('style', (el.getAttribute('style') ?? '').replace(/max-width:[^;]+;?/, ''))
  }
  return { svg: new XMLSerializer().serializeToString(el), width: w || 600 }
}
