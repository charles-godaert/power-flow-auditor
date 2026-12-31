import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

// Exécuté après Vite. Les chunks différés (Mermaid, Web Worker) et les
// polices sont disponibles même s'ils n'ont pas encore été utilisés.
const dist = fileURLToPath(new URL('../dist/', import.meta.url))
// Vite identifie les paquets du graphe JavaScript principal. Les polices et
// les dépendances du worker sont distribuées avec leurs licences également.
const notices = join(dist, 'third-party-licenses.txt')
let licenses = (await readFile(notices, 'utf8')).split('\n## Ressources supplémentaires')[0]
for (const name of ['fflate', 'yaml', '@fontsource-variable/inter', '@fontsource-variable/manrope']) {
  if (licenses.includes('## ' + name + ' - ')) continue
  if (!licenses.includes('## Ressources supplémentaires'))
    licenses += '\n## Ressources supplémentaires\n'
  const license = await readFile(join(dist, '..', 'node_modules', name, 'LICENSE'), 'utf8')
  licenses += '\n### ' + name + '\n\n' + license + '\n'
}
await writeFile(notices, licenses)
const paths = (await readdir(dist, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile())
  .map((entry) => relative(dist, join(entry.parentPath, entry.name)))
  .filter(
    (path) =>
      path !== 'sw.js' &&
      !path.endsWith('.map') &&
      !path.split(sep).some((part) => part.startsWith('.')),
  )
  .sort()

if (!paths.includes('index.html'))
  throw new Error('Lancez vite build avant de générer le cache hors ligne.')
const assets = []
for (const path of paths) {
  const bytes = await readFile(join(dist, path))
  const url = path.split(sep).map(encodeURIComponent).join('/')
  assets.push([url, 'sha256-' + createHash('sha256').update(bytes).digest('base64')])
}

// Cette fonction est copiée telle quelle dans le service worker généré.
function offline(files, version) {
  const scope = self.registration.scope
  const suffix = ':' + encodeURIComponent(scope) + ':'
  const prefix = 'power-platform-auditor' + suffix
  const legacyPrefix = 'power-flow-auditor' + suffix
  const cacheName = prefix + version
  const index = new URL('index.html', scope).href
  const manifest = new Map(files.map(([path, hash]) => [new URL(path, scope).href, hash]))

  function resource(url) {
    return new Request(url, {
      integrity: manifest.get(url),
      mode: 'same-origin',
      credentials: 'omit',
      redirect: 'error',
      cache: 'reload',
    })
  }

  self.addEventListener('install', (event) => {
    // Installation atomique. Un déploiement incomplet conserve la version active.
    event.waitUntil(
      caches.open(cacheName).then((cache) => cache.addAll(Array.from(manifest.keys(), resource))),
    )
  })

  self.addEventListener('activate', (event) => {
    // Sans skipWaiting, les onglets ouverts gardent leurs propres chunks.
    event.waitUntil(
      (async () => {
        const stale = (await caches.keys()).filter(
          (name) => name.startsWith(legacyPrefix) || (name.startsWith(prefix) && name !== cacheName),
        )
        await Promise.all(stale.map((name) => caches.delete(name)))
        await self.clients.claim()
      })(),
    )
  })

  self.addEventListener('fetch', (event) => {
    const request = event.request
    if (request.method !== 'GET' || request.headers.has('range')) return
    const url = new URL(request.url)
    url.search = ''
    url.hash = ''
    const key = url.href === scope ? index : url.href
    if (!manifest.has(key)) return
    // Seules les URL du build sont admissibles. Aucun contenu choisi par
    // l'utilisateur, en-tête ou paramètre de navigation n'entre dans ce cache.
    event.respondWith(caches.match(key, { cacheName }).then((hit) => hit || fetch(resource(key))))
  })
}

const source = offline.toString()
const manifest = JSON.stringify(assets)
const version = createHash('sha256').update(source).update(manifest).digest('hex').slice(0, 20)
await writeFile(join(dist, 'sw.js'), '(' + source + ')(' + manifest + ', "' + version + '")\n')
console.log('Cache hors ligne généré pour ' + assets.length + ' fichiers.')
