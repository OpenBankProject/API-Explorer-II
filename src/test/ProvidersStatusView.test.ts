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

describe('ProvidersStatusView.vue - setup guide', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('opens the setup guide in a tab with no handle back to this page', async () => {
    // the button is only shown when no provider is configured
    const status = {
      summary: { totalConfigured: 0, availableProviders: [], obpApiHost: '' },
      providerStatus: [],
      environmentConfig: {},
      note: ''
    }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: true, json: async () => status })))
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)

    const wrapper = mount(ProvidersStatusView, { global: { stubs: { RouterLink: true } } })
    await flushPromises()
    const button = wrapper.findAll('button').find((b) => b.text() === 'View Setup Guide')
    await button!.trigger('click')

    expect(open).toHaveBeenCalledTimes(1)
    expect(open.mock.calls[0][1]).toBe('_blank')
    expect(open.mock.calls[0][2]).toContain('noopener')
  })
})
