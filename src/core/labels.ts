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

/** Un libellé est la seule donnée libre conservée dans un rapport. */
export function safeLabel(input: string): string {
  if (input.length > 512) return '[masqué]'
  const clean = input
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!clean) return 'Sans nom'
  if (
    email.test(clean) ||
    embeddedSecret.test(clean) ||
    /(?:https?:\/\/|[a-z\d+/=-]{48,}|(?:token|secret|password|api[_-]?key)\s*[:=]|(?:bearer|basic)[_\s]+[\w/+.=-]+)/i.test(
      clean,
    )
  )
    return '[masqué]'
  return clean.replace(/[<>`]/g, '').slice(0, 120) || 'Sans nom'
}
