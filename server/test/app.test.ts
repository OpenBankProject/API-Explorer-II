import { describe, it, expect, vi, afterAll } from 'vitest'
import request from 'supertest'

// listen on any free port, so the test never clashes with a running server
vi.hoisted(() => {
  process.env.PORT = '0'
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
vi.mock('../routes/user.js', async () => ({ default: (await import('express')).Router() }))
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
})
