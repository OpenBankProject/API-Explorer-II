import { mount } from '@vue/test-utils'
import { describe, it, expect } from 'vitest'
import { defineComponent, h } from 'vue'

import Collections from '../components/Collections.vue'

// stands in for Element Plus's menu item, so the test sees each item's key
const ElMenuItemStub = defineComponent({
  name: 'ElMenuItem',
  props: ['index'],
  setup(_, { slots }) {
    return () => h('li', slots.default?.())
  }
})

describe('Collections.vue', () => {
  it('gives every collection menu item its own key, the collection url', () => {
    const wrapper = mount(Collections, {
      global: {
        stubs: {
          'el-menu': { render() { return h('ul', this.$slots.default?.()) } },
          'el-menu-item': ElMenuItemStub,
          RouterLink: true
        }
      }
    })

    const keys = wrapper.findAllComponents(ElMenuItemStub).map((item) => item.vm.$.vnode.key)

    expect(keys).toHaveLength(5)
    expect(keys.every((key) => typeof key === 'string' && key.startsWith('/?api-collection-id='))).toBe(true)
    expect(new Set(keys).size).toBe(keys.length)
  })
})
