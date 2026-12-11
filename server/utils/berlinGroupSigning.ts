/**
 * Which request headers a Berlin Group Signature covers, and the string that gets signed.
 *
 * NextGenPSD2 Implementation Guidelines 1.3.12, section 12.2: the Signature header's
 * `headers` list must contain digest and x-request-id. It must also contain psu-id,
 * psu-corporate-id and tpp-redirect-uri when the request sends that header. No other
 * header may be listed, so date is not signed even though the request sends it.
 */

export const ALWAYS_SIGNED_HEADERS = ['digest', 'x-request-id']
export const SIGNED_WHEN_SENT_HEADERS = ['psu-id', 'psu-corporate-id', 'tpp-redirect-uri']

type Headers = Record<string, string | undefined>

const valueOf = (headers: Headers, name: string): string | undefined =>
  Object.entries(headers).find(([key]) => key.toLowerCase() === name)?.[1]

/** The header names to sign, lower-cased, in the order they appear in the signing string. */
export function signedHeaderNames(headers: Headers): string[] {
  const sent = SIGNED_WHEN_SENT_HEADERS.filter((name) => {
    const value = valueOf(headers, name)
    return value !== undefined && value !== ''
  })
  return [...ALWAYS_SIGNED_HEADERS, ...sent]
}

/** The signing string: one "name: value" line for each signed header, joined by newlines. */
export function signingString(headers: Headers, names: string[]): string {
  return names
    .map((name) => {
      const value = valueOf(headers, name)
      if (value === undefined)
        throw new Error(`Cannot sign header ${name}: the request does not send it`)
      return `${name}: ${value}`
    })
    .join('\n')
}
