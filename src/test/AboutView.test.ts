import { mount } from '@vue/test-utils'
import { describe, it, expect, vi } from 'vitest'

vi.mock('../obp', () => ({
  serverStatus: vi.fn(async () => ({ commitId: 'abc123' }))
}))

vi.mock('../obp/common-functions', () => ({
  clearCacheByName: vi.fn()
}))

vi.stubGlobal('__APP_VERSION__', '1.0.0')

import AboutView from '../views/AboutView.vue'
import { obpApiHostKey } from '../obp/keys'

const mountAbout = () =>
  mount(AboutView, {
    global: {
      provide: { [obpApiHostKey as symbol]: 'http://127.0.0.1:8080' },
      stubs: {
        'el-container': { template: '<div><slot /></div>' },
        'el-main': { template: '<div><slot /></div>' },
        'el-scrollbar': { template: '<div><slot /></div>' },
        RouterLink: { template: '<a><slot /></a>' }
      }
    }
  })

describe('AboutView.vue - table headers', () => {
  it('gives every row of the about table a row header for its label', () => {
    const rows = mountAbout().findAll('.about-table tr')

    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows) {
      const header = row.find('th')
      expect(header.exists()).toBe(true)
      expect(header.attributes('scope')).toBe('row')
    }
    expect(rows[0].find('th').text()).toBe('App Version')
  })
})
