import { describe, it, expect, vi, afterAll } from 'vitest'
import request from 'supertest'

// listen on any free port, so the test never clashes with a running server
vi.hoisted(() => {
  process.env.PORT = '0'
  process.env.VITE_OBP_SERVER_SESSION_PASSWORD = 'made-up-for-the-test'
})

// the test setup swaps url for a browser copy; the server needs Node's own
vi.mock('url', () => ({
  fileURLToPath: (u: string | URL) => decodeURIComponent(new URL(String(u)).pathname)
}))
vi.mock('../logCapture.js', () => ({}))
vi.mock('redis', () => ({
  createClient: () => ({
    connect: () => Promise.resolve(),
    on: () => undefined,
    disconnect: () => undefined,
    isReady: false
  })
}))
vi.mock('connect-redis', async () => {
  const { MemoryStore } = await import('express-session')
  return { default: MemoryStore }
})
vi.mock('typedi', () => ({
  Container: {
    get: () => ({
      initializeProviders: () => Promise.resolve(false),
      getAvailableProviders: () => [],
      getProvider: () => undefined,
      setProviderClientLookup: () => undefined,
      isEnabled: () => false,
      getOBPVersion: () => Promise.resolve('')
    })
  },
  Service: () => () => undefined
}))
vi.mock('../services/OAuth2ProviderManager.js', () => ({ OAuth2ProviderManager: class {} }))
vi.mock('../services/BerlinGroupSignatureService.js', () => ({
  BerlinGroupSignatureService: class {}
}))
vi.mock('../services/OBPClientService.js', () => ({ default: class {} }))
vi.mock('../utils/telemetry.js', () => ({
  instrumentObpApiCalls: () => undefined,
  requestTelemetry: (_req: unknown, _res: unknown, next: () => void) => next()
}))
vi.mock('../routes/oauth2.js', async () => ({ default: (await import('express')).Router() }))
// stores something in the session, so that the server sends its cookie
vi.mock('../routes/user.js', async () => {
  const router = (await import('express')).Router()
  router.get('/test-session', (req: any, res: any) => {
    req.session.visited = true
    res.sendStatus(204)
  })
  return { default: router }
})
vi.mock('../routes/status.js', async () => ({ default: (await import('express')).Router() }))
vi.mock('../routes/obp.js', async () => ({ default: (await import('express')).Router() }))
vi.mock('../routes/grpc.js', async () => ({ default: (await import('express')).Router() }))
vi.mock('../routes/monitoring.js', async () => ({ default: (await import('express')).Router() }))

const appModule = await import('../app.js')
const app = appModule.default

afterAll(() => {
  appModule.instance?.close()
})

describe('server/app', () => {
  it('does not send the X-Powered-By header', async () => {
    const res = await request(app).get('/alive')
    expect(res.status).toBe(200)
    expect(res.headers['x-powered-by']).toBeUndefined()
  })

  it('marks the session cookie Secure when the browser used HTTPS', async () => {
    const res = await request(app).get('/api/test-session').set('X-Forwarded-Proto', 'https')
    expect(res.status).toBe(204)
    expect(res.headers['set-cookie'][0]).toMatch(/^obp-api-explorer-ii\.sid=.*; Secure/)
  })

  it('still sends the session cookie over plain HTTP, without Secure', async () => {
    const res = await request(app).get('/api/test-session')
    expect(res.status).toBe(204)
    expect(res.headers['set-cookie'][0]).toMatch(/^obp-api-explorer-ii\.sid=/)
    expect(res.headers['set-cookie'][0]).not.toContain('Secure')
  })
})
