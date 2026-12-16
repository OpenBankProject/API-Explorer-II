import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearCacheByName } from '@/obp/common-functions'

describe('clearCacheByName', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('reports a refused cache delete and listing instead of leaving them unhandled', async () => {
    // a browser that refuses access to its cache storage
    vi.stubGlobal('caches', {
      delete: vi.fn(() => Promise.reject(new Error('denied'))),
      keys: vi.fn(() => Promise.reject(new Error('denied')))
    })
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    clearCacheByName('docs')
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(errorSpy).toHaveBeenCalledWith('Could not delete cache docs', expect.any(Error))
    expect(errorSpy).toHaveBeenCalledWith('Could not list the caches', expect.any(Error))
  })
})
