import { describe, expect, it } from 'vitest'
import { forLog } from '../utils/forLog'

describe('forLog', () => {
  it('leaves an ordinary value as it is', () => {
    expect(forLog('keycloak')).toBe('keycloak')
  })

  it('writes a newline as an escape, so it cannot start a log line of its own', () => {
    expect(forLog('keycloak\nOAuth2 Connect: login succeeded')).toBe('keycloak\\nOAuth2 Connect: login succeeded')
  })

  it('writes other control characters as escapes', () => {
    expect(forLog('a\rb\tc\u0000d\u007fe')).toBe('a\\rb\\tc\\u0000d\\u007fe')
  })

  it('cuts a long value short', () => {
    const logged = forLog('x'.repeat(500))
    expect(logged.startsWith('x'.repeat(200))).toBe(true)
    expect(logged.endsWith('... (cut short)')).toBe(true)
  })

  it('writes a value that is not text', () => {
    expect(forLog(undefined)).toBe('undefined')
  })
})
