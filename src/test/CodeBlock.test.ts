import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, afterEach, vi } from 'vitest'

import CodeBlock from '../components/CodeBlock.vue'

describe('CodeBlock.vue - highlighting', () => {
  afterEach(() => {
    delete (window as any).hljs
  })

  it('passes an error from highlighting to the app error handler', async () => {
    const failure = new Error('highlighting failed')
    ;(window as any).hljs = {
      highlightElement: () => {
        throw failure
      }
    }
    const errorHandler = vi.fn()

    mount(CodeBlock, {
      props: { code: { a: 1 } },
      global: { config: { errorHandler } }
    })
    await flushPromises()

    expect(errorHandler).toHaveBeenCalled()
    expect(errorHandler.mock.calls[0][0]).toBe(failure)
  })
})
