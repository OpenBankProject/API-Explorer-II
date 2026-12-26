import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const obp = vi.hoisted(() => ({
  createMyAPICollection: vi.fn(),
  createMyAPICollectionEndpoint: vi.fn(),
  deleteMyAPICollectionEndpoint: vi.fn(),
  getCurrentUser: vi.fn()
}))

vi.mock('../obp', () => ({ OBP_API_DEFAULT_RESOURCE_DOC_VERSION: 'OBPv5.1.0', ...obp }))
vi.mock('../obp/resource-docs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../obp/resource-docs')>()),
  getOperationDetails: () => ({ summary: 'Get Banks', description: '', tags: [] })
}))
vi.mock('../components/SearchNav.vue', () => ({
  initializeAPICollections: vi.fn(),
  setTabActive: vi.fn()
}))
vi.mock('vue-router', () => ({
  useRoute: () => ({ query: { operationid: 'OBPv5.1.0-getBanks' }, params: { version: 'OBPv5.1.0' } }),
  useRouter: () => ({ push: vi.fn() }),
  onBeforeRouteUpdate: vi.fn()
}))

import Content from '../components/Content.vue'

describe('Content.vue', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('creates the collection before adding the first favourite endpoint to it', async () => {
    let collectionCreated!: () => void
    obp.getCurrentUser.mockResolvedValue({ username: 'alice' })
    obp.createMyAPICollection.mockReturnValue(new Promise<void>((resolve) => (collectionCreated = resolve)))
    obp.createMyAPICollectionEndpoint.mockResolvedValue({})

    const wrapper = mount(Content, { global: { stubs: { RouterLink: true } } })
    await flushPromises()

    await wrapper.find('.favorite').trigger('click')
    await flushPromises()
    expect(obp.createMyAPICollection).toHaveBeenCalledOnce()
    expect(obp.createMyAPICollectionEndpoint).not.toHaveBeenCalled()

    collectionCreated()
    await flushPromises()
    expect(obp.createMyAPICollectionEndpoint).toHaveBeenCalledWith('OBPv5.1.0-getBanks')
  })

  // browsers let people reach and press a real button from the keyboard
  it('shows the favourite star as a named button that says whether it is on', async () => {
    obp.getCurrentUser.mockResolvedValue({ username: 'alice' })
    obp.createMyAPICollectionEndpoint.mockResolvedValue({})

    const wrapper = mount(Content, { global: { stubs: { RouterLink: true } } })
    await flushPromises()

    const star = wrapper.find('.favorite')
    expect(star.element.tagName).toBe('BUTTON')
    expect(star.attributes('aria-label')).toBe('Favorite')
    expect(star.attributes('aria-pressed')).toBe('false')

    await star.trigger('click')
    await flushPromises()
    expect(star.attributes('aria-pressed')).toBe('true')
  })
})
