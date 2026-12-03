import 'reflect-metadata'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { Container } from 'typedi'
import { OAuth2ProviderManager } from '../services/OAuth2ProviderManager'
import { OAuth2ProviderFactory } from '../services/OAuth2ProviderFactory'
import OBPClientService from '../services/OBPClientService'

// OBP-API is down at first, then answers with one provider
function managerWithLateObpApi() {
  let obpUp = false
  Container.reset()
  Container.set(OBPClientService, {
    getOBPClientConfig: () => ({ baseUri: 'http://obp' }),
    get: vi.fn(async () => {
      if (!obpUp) throw new Error('connection refused')
      return { well_known_uris: [{ provider: 'obp-oidc', url: 'http://oidc/.well-known' }] }
    })
  })
  Container.set(OAuth2ProviderFactory, {
    hasStrategy: () => true,
    initializeProvider: vi.fn(async () => ({ isInitialized: () => true }))
  })
  const manager = new OAuth2ProviderManager()
  return { manager, bringUp: () => (obpUp = true) }
}

describe('OAuth2ProviderManager health check', () => {
  afterEach(() => {
    vi.useRealTimers()
    Container.reset()
  })

  it('starts the health check when providers come up on a retry', async () => {
    vi.useFakeTimers()
    const { manager, bringUp } = managerWithLateObpApi()
    const startHealthCheck = vi.spyOn(manager, 'startHealthCheck')

    expect(await manager.initializeProviders()).toBe(false)
    expect(startHealthCheck).not.toHaveBeenCalled()

    bringUp()
    await vi.advanceTimersByTimeAsync(30000)

    expect(manager.isInitialized()).toBe(true)
    expect(startHealthCheck).toHaveBeenCalled()
    manager.stopHealthCheck()
    manager.stopRetryInterval()
  })

  it('starts the health check when the first try works', async () => {
    vi.useFakeTimers()
    const { manager, bringUp } = managerWithLateObpApi()
    const startHealthCheck = vi.spyOn(manager, 'startHealthCheck')
    bringUp()

    expect(await manager.initializeProviders()).toBe(true)
    expect(startHealthCheck).toHaveBeenCalled()
    manager.stopHealthCheck()
  })
})
