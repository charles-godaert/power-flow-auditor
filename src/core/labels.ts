export type Fields = Record<string, unknown>

export const isRecord = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
export const fields = (value: unknown): Fields => (isRecord(value) ? value : {})
export const str = (value: unknown) => (typeof value === 'string' ? value : '')
export const compact = (value: string) => value.toLowerCase().replace(/[^a-z0-9éèàê]/g, '')

export const email = /[\w.%+-]@[\w.-]{1,250}\.[a-z]{2,}/i
export const embeddedSecret =
  /(?:^(?:bearer|basic)\s+(?!@)[\w/+.=-]{8,}|[?&](?:code|key)=(?!@)[^\s&;]{8,}|(?:^|[?&#;\s])(?:sig|access[_-]?token|api[_-]?key|subscription[_-]?key|client[_-]?secret|password|accountkey|sharedaccesssignature)\s*=\s*(?!@)[^\s&;]+|-----BEGIN [A-Z ]{0,30}PRIVATE KEY-----|\beyJ[\w-]{6,}\.[\w-]+\.[\w-]+|\b(?:gh[pousr]_|github_pat_|sk-)[\w-]{16,})/i
export const sensitiveKey = (name: string) =>
  /(?:password|passwd|passphrase|motdepasse|secret|apikey|accesskey|accountkey|privatekey|subscriptionkey|functionkey|authkey|token|connectionstring|authorization|signature|sas|credential|codepin|^sig)$/.test(
    compact(name),
  )

// Les noms d'origine restent les identifiants de liaison, de copie et d'export.
export function displayName(name: string) {
  return (
    name
      .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2')
      .replace(/([\p{Ll}\d])(\p{Lu})/gu, '$1 $2')
      .replace(/_+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || name
  )
}

/** Un libellé est la seule donnée libre conservée dans un rapport. */
export function safeLabel(input: string, context?: 'source'): string {
  if (input.length > 512) return '[masqué]'
  const clean = input
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!clean) return 'Sans nom'
  // Un nom de liste en camelCase peut dépasser 48 caractères sans être un jeton.
  // Seul le contrôle des longues chaînes opaques tient compte des frontières des mots.
  const readable =
    context === 'source' &&
    /^[\p{L}\d_ -]+$/u.test(clean) &&
    (clean.match(/\p{Lu}\p{Ll}{3,}/gu)?.length ?? 0) >= 3
  if (
    email.test(clean) ||
    embeddedSecret.test(clean) ||
    /[a-z\d+/=-]{48,}/i.test(readable ? displayName(clean) : clean) ||
    /(?:https?:\/\/|(?:token|secret|password|api[_-]?key)\s*[:=]|(?:bearer|basic)[_\s]+[\w/+.=-]+)/i.test(
      clean,
    )
  )
    return '[masqué]'
  return clean.replace(/[<>`]/g, '').slice(0, context === 'source' ? 512 : 120) || 'Sans nom'
}
