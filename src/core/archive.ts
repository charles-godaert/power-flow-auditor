import { inflateSync } from 'fflate'

const utf8 = new TextDecoder('utf-8', { fatal: true })

const invalidZip = 'Archive ZIP illisible ou endommagée. Exportez à nouveau la solution.'
export function decode(data: Uint8Array) {
  if (data[0] === 0xff && data[1] === 0xfe)
    return new TextDecoder('utf-16le', { fatal: true }).decode(data)
  if (data[0] === 0xfe && data[1] === 0xff)
    return new TextDecoder('utf-16be', { fatal: true }).decode(data)
  return utf8.decode(data)
}

// Contrôle d'intégrité des fichiers lus, y compris les entrées non compressées.
const table = Uint32Array.from({ length: 256 }, (_, x) => {
  for (let bit = 0; bit < 8; bit++) x = (x >>> 1) ^ (x & 1 ? 0xedb88320 : 0)
  return x
})
function crc32(data: Uint8Array) {
  let crc = 0xffffffff
  for (const byte of data) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8)
  return ~crc >>> 0
}

// L'audit ne lit que les composants analysables. Seul l'export explicite
// de la solution parcourt l'ensemble des fichiers, avec son propre budget.
export function zipIndex(data: Uint8Array, mode: 'audit' | 'export' = 'audit') {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const u16 = (p: number) => view.getUint16(p, true)
  const u32 = (p: number) => view.getUint32(p, true)
  let end = data.length - 22
  const limit = Math.max(0, end - 65535)
  while (end >= limit && (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== data.length)) end--
  if (end < limit) throw new Error(invalidZip)
  const count = u16(end + 10)
  let cursor = u32(end + 16)
  const directoryOffset = cursor
  if (count === 65535 || cursor === 0xffffffff || u32(end + 4) !== 0 || count !== u16(end + 8)) {
    throw new Error('Choisissez un ZIP standard en un seul fichier, sans ZIP64.')
  }
  if (count > 10_000) throw new Error('Une archive est limitée à 10 000 entrées.')
  if (cursor + u32(end + 12) !== end) throw new Error(invalidZip)

  const entries = []
  const seen = new Set<string>()
  let compressedBytes = 0
  for (let index = 0; index < count; index++) {
    if (cursor + 46 > end || u32(cursor) !== 0x02014b50) throw new Error(invalidZip)
    const pos = cursor
    const nameSize = u16(pos + 28)
    cursor += 46 + nameSize + u16(pos + 30) + u16(pos + 32)
    if (cursor > end || nameSize > 2048) throw new Error(invalidZip)
    const original = new TextDecoder('utf-8', { fatal: mode === 'export' }).decode(
      data.subarray(pos + 46, pos + 46 + nameSize),
    )
    let path = original
    try {
      path = decodeURIComponent(path)
    } catch {
      /* Le caractère % peut être littéral. */
    }
    path = path.replaceAll('\\', '/').replace(/^(\.\/)+/, '')
    if (/^(\/|[a-z]:)|(^|\/)\.\.(\/|$)|\0/i.test(path)) throw new Error(invalidZip)
    if (mode === 'export') {
      if (original.endsWith('/')) continue
    } else if (
      !/(\.(?:json|msapp|pa\.yaml)|(^|\/)(?:solution|customizations|entity|environmentvariabledefinition|environmentvariablevalues?)\.xml)$/i.test(
        path,
      ) ||
      /(^|\/)(__MACOSX|\.)/i.test(path)
    )
      continue
    if (seen.has(path)) throw new Error('Le ZIP contient plusieurs fichiers au même emplacement.')
    seen.add(path)
    const size = u32(pos + 24)

    function read() {
      const local = u32(pos + 42)
      const method = u16(pos + 10)
      const compressed = u32(pos + 20)
      if (local + 30 > directoryOffset || u32(local) !== 0x04034b50 || u16(local + 8) !== method)
        throw new Error(invalidZip)
      if ((u16(pos + 8) | u16(local + 6)) & 1)
        throw new Error('Choisissez une archive ZIP sans mot de passe.')
      if (method !== 0 && method !== 8)
        throw new Error('Compression non prise en charge. Utilisez un ZIP standard avec Deflate.')
      const start = local + 30 + u16(local + 26) + u16(local + 28)
      compressedBytes += compressed
      if (start + compressed > directoryOffset || compressedBytes > data.length)
        throw new Error(invalidZip)
      const payload = data.subarray(start, start + compressed)
      let output: Uint8Array
      try {
        // Un octet supplémentaire révèle un dépassement de la taille annoncée.
        output = method === 0 ? payload : inflateSync(payload, { out: new Uint8Array(size + 1) })
      } catch {
        throw new Error(invalidZip)
      }
      if (output.length !== size || crc32(output) !== u32(pos + 16)) throw new Error(invalidZip)
      return output
    }
    entries.push({ path, size, read })
  }
  if (cursor !== end) throw new Error(invalidZip)
  return entries
}

export type ArchiveEntry = ReturnType<typeof zipIndex>[number]
