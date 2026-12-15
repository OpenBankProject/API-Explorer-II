import { describe, it, expect } from 'vitest'
import { signedHeaderNames, signingString } from '../utils/berlinGroupSigning'

// NextGenPSD2 IG 1.3.12, section 12.2: the Signature header's headers list contains digest and
// x-request-id, plus psu-id, psu-corporate-id and tpp-redirect-uri when the request sends them.
// No other header may be signed, so date must not be in the list.

const base = {
  'Content-Type': 'application/json',
  Date: 'Tue, 08 Dec 2026 10:00:00 GMT',
  'X-Request-ID': '99391c7e-ad88-49ec-a2ad-99ddcb1f7721',
  Digest: 'SHA-256=47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=',
  'PSU-IP-Address': '192.168.8.78'
}

describe('signedHeaderNames', () => {
  it('signs digest and x-request-id, and never date', () => {
    expect(signedHeaderNames(base)).toEqual(['digest', 'x-request-id'])
  })

  it('adds tpp-redirect-uri when the request sends TPP-Redirect-URI', () => {
    const headers = { ...base, 'TPP-Redirect-URI': 'https://tpp.example.com/ok' }
    expect(signedHeaderNames(headers)).toEqual(['digest', 'x-request-id', 'tpp-redirect-uri'])
  })

  it('adds psu-id and psu-corporate-id when the request sends them', () => {
    const headers = { ...base, 'PSU-ID': 'alice', 'PSU-Corporate-ID': 'acme' }
    expect(signedHeaderNames(headers)).toEqual([
      'digest',
      'x-request-id',
      'psu-id',
      'psu-corporate-id'
    ])
  })

  it('does not sign a conditional header that is empty or not sent', () => {
    expect(signedHeaderNames({ ...base, 'TPP-Redirect-URI': '' })).toEqual([
      'digest',
      'x-request-id'
    ])
    expect(signedHeaderNames({ ...base, 'TPP-Redirect-URI': undefined })).toEqual([
      'digest',
      'x-request-id'
    ])
  })

  it('does not sign TPP-Nok-Redirect-URI', () => {
    const headers = { ...base, 'TPP-Nok-Redirect-URI': 'https://tpp.example.com/nok' }
    expect(signedHeaderNames(headers)).toEqual(['digest', 'x-request-id'])
  })
})

describe('signingString', () => {
  it('has one lower-case "name: value" line per signed header, in the given order', () => {
    const headers = { ...base, 'TPP-Redirect-URI': 'https://tpp.example.com/ok' }
    expect(signingString(headers, signedHeaderNames(headers))).toBe(
      'digest: SHA-256=47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU=\n' +
        'x-request-id: 99391c7e-ad88-49ec-a2ad-99ddcb1f7721\n' +
        'tpp-redirect-uri: https://tpp.example.com/ok'
    )
  })

  it('refuses to sign a header the request does not send', () => {
    expect(() => signingString(base, ['digest', 'psu-id'])).toThrow(/psu-id/)
  })
})
