import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { OAuth2ClientWithConfig } from '../services/OAuth2ClientWithConfig'
import { berlinGroupBearerToken } from '../utils/berlinGroupAuthorization'

// A Berlin Group call identifies the TPP. API Explorer II sends its own client-credentials token
// from the identity provider the user signed in with, so OBP-API takes the TPP from the token and
// the PSU from the consent. With the person's token instead, OBP-API can only identify the TPP by
// its certificate, and one certificate names one Consumer, which fails for the other provider.

const TOKEN_ENDPOINT = 'https://idp.example.com/token'

function clientWith(secret: string): OAuth2ClientWithConfig {
  const client = new OAuth2ClientWithConfig(
    'explorer-client',
    secret,
    'https://explorer.example.com/api/oauth2/callback',
    'keycloak'
  )
  client.OIDCConfig = {
    issuer: 'https://idp.example.com',
    authorization_endpoint: 'https://idp.example.com/auth',
    token_endpoint: TOKEN_ENDPOINT,
    userinfo_endpoint: 'https://idp.example.com/userinfo'
  } as any
  return client
}

function tokenResponse(accessToken: string, expiresIn = 300) {
  return new Response(JSON.stringify({ access_token: accessToken, expires_in: expiresIn }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' }
  })
}

describe('OAuth2ClientWithConfig.getClientCredentialsToken', () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('asks the token endpoint for a client-credentials token with the client id and secret', async () => {
    fetchMock.mockResolvedValueOnce(tokenResponse('tpp-token'))
    const token = await clientWith('s3cret').getClientCredentialsToken()

    expect(token).toBe('tpp-token')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(TOKEN_ENDPOINT)
    expect(init.method).toBe('POST')
    expect(init.headers.Authorization).toBe(
      `Basic ${Buffer.from('explorer-client:s3cret').toString('base64')}`
    )
    expect(new URLSearchParams(init.body).get('grant_type')).toBe('client_credentials')
  })

  it('reuses the token until shortly before it expires', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-11T10:00:00Z'))
    fetchMock
      .mockResolvedValueOnce(tokenResponse('first', 300))
      .mockResolvedValueOnce(tokenResponse('second', 300))
    const client = clientWith('s3cret')

    expect(await client.getClientCredentialsToken()).toBe('first')
    vi.setSystemTime(new Date('2026-12-11T10:04:00Z'))
    expect(await client.getClientCredentialsToken()).toBe('first')
    expect(fetchMock).toHaveBeenCalledTimes(1)

    vi.setSystemTime(new Date('2026-12-11T10:04:45Z'))
    expect(await client.getClientCredentialsToken()).toBe('second')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('fails when the identity provider refuses the grant', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('{"error":"unauthorized_client"}', { status: 400 })
    )
    await expect(clientWith('s3cret').getClientCredentialsToken()).rejects.toThrow(/400/)
  })

  it('does not ask for a token when the client has no secret', async () => {
    const client = clientWith('')
    expect(client.canUseClientCredentials()).toBe(false)
    await expect(client.getClientCredentialsToken()).rejects.toThrow(/no client secret/)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('berlinGroupBearerToken', () => {
  const quiet = { warn: vi.fn() }

  it("sends the client-credentials token of the user's identity provider", async () => {
    const client = {
      canUseClientCredentials: () => true,
      getClientCredentialsToken: async () => 'tpp-token'
    }
    expect(await berlinGroupBearerToken('person-token', client, quiet)).toBe('tpp-token')
  })

  it("falls back to the person's token when the provider cannot give one", async () => {
    const warn = vi.fn()
    const client = {
      canUseClientCredentials: () => true,
      getClientCredentialsToken: async () => {
        throw new Error('400 unauthorized_client')
      }
    }
    expect(await berlinGroupBearerToken('person-token', client, { warn })).toBe('person-token')
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it("sends the person's token when the provider's client has no secret", async () => {
    const getClientCredentialsToken = vi.fn()
    const client = { canUseClientCredentials: () => false, getClientCredentialsToken }
    expect(await berlinGroupBearerToken('person-token', client, quiet)).toBe('person-token')
    expect(getClientCredentialsToken).not.toHaveBeenCalled()
  })

  it("sends the person's token when the provider is not known", async () => {
    expect(await berlinGroupBearerToken('person-token', undefined, quiet)).toBe('person-token')
  })

  it('sends no token for a visitor who is not signed in', async () => {
    const getClientCredentialsToken = vi.fn()
    const client = { canUseClientCredentials: () => true, getClientCredentialsToken }
    expect(await berlinGroupBearerToken(undefined, client, quiet)).toBeUndefined()
    expect(getClientCredentialsToken).not.toHaveBeenCalled()
  })
})

describe('OBPClientService Berlin Group calls', () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(async () => {
    process.env.VITE_OBP_API_HOST = 'https://obp.example.com'
    const { Container } = await import('typedi')
    const { BerlinGroupSignatureService } = await import('../services/BerlinGroupSignatureService')
    Container.set(BerlinGroupSignatureService, {
      isEnabled: () => true,
      generateHeaders: () => ({ 'X-Request-ID': 'id', 'TPP-Signature-Certificate': 'cert' })
    } as any)
    fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response('{"accounts":[]}', {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        })
      )
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  async function service() {
    const { default: OBPClientService } = await import('../services/OBPClientService')
    const obp = new OBPClientService()
    obp.setProviderClientLookup((name) =>
      name === 'keycloak'
        ? {
            canUseClientCredentials: () => true,
            getClientCredentialsToken: async () => 'keycloak-tpp-token'
          }
        : undefined
    )
    return obp
  }

  it('sends the client-credentials token of the provider the user signed in with', async () => {
    const obp = await service()
    await obp.get('/berlin-group/v1.3/accounts', {
      oauth2: { accessToken: 'person-token', tokenType: 'Bearer' },
      provider: 'keycloak'
    })
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer keycloak-tpp-token')
  })

  it("sends the person's token for a session that does not record its provider", async () => {
    const obp = await service()
    await obp.get('/berlin-group/v1.3/accounts', {
      oauth2: { accessToken: 'person-token', tokenType: 'Bearer' }
    })
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer person-token')
  })
})
