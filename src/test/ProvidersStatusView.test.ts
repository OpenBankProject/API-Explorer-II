import { mount, flushPromises } from '@vue/test-utils'
import { ElMessage } from 'element-plus'
import { describe, it, expect, afterEach, vi } from 'vitest'

import ProvidersStatusView from '../views/ProvidersStatusView.vue'

describe('ProvidersStatusView.vue - first load', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('passes an error from the first load to the app error handler', async () => {
    const failure = new Error('message could not be shown')
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('no connection'))))
    // the page handles a failed request itself, so fail while it reports it
    vi.spyOn(ElMessage, 'error').mockImplementation(() => {
      throw failure
    })
    const errorHandler = vi.fn()

    mount(ProvidersStatusView, {
      global: { config: { errorHandler }, stubs: { RouterLink: true } }
    })
    await flushPromises()

    expect(errorHandler).toHaveBeenCalled()
    expect(errorHandler.mock.calls[0][0]).toBe(failure)
  })
})
