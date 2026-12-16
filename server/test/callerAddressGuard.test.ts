// Where the server learns the caller's address.
//
// The address information passed to OBP-API must come only from `callerAddressOf` in
// utils/clientIp.ts, which appends the address of the machine that actually connected to the
// X-Forwarded-For chain. A chain built by hand from the incoming header lets a browser put a
// false address last and dodge OBP-API's per-address rate limits and IP penalties. This test
// reads every server source file and fails where one reads the header, the connecting address
// or Express's resolved address, or builds a CallerAddress itself, outside the allowed files.

import { describe, expect, it } from 'vitest'

// vitest.config.js polyfills node built-ins for the browser, which turns `node:fs` into an empty
// stub, so the real module is taken from the Node runtime (Node 20.16 or newer).
const { readFileSync, readdirSync, statSync } = (process as any).getBuiltinModule('node:fs')

// The repository root, two folders up from this file, wherever vitest is started.
const ROOT = __dirname.split('/').slice(0, -2).join('/')
const join = (...parts: string[]) => parts.join('/')

// File (relative to the repository root) -> why it may work out the caller's address itself.
const ALLOWED: Record<string, string> = {
  'server/utils/clientIp.ts': 'It is the shared helper that every other file must call.'
}

// Each pattern is a way of working out a caller's address without the helper.
const FORBIDDEN: { pattern: RegExp; what: string }[] = [
  { pattern: /['"`]x-forwarded-for['"`]/i, what: 'reads or writes the X-Forwarded-For header' },
  { pattern: /\bremoteAddress\b/, what: 'reads the connecting address' },
  { pattern: /\breq\.ips?\b/, what: "reads Express's resolved address" },
  { pattern: /\bforwardedFor\s*:/, what: 'builds a CallerAddress by hand' }
]

const SKIP_DIRS = ['node_modules', 'dist', 'dist-server', 'test']

function serverFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir) as string[]) {
    if (name.startsWith('.') || SKIP_DIRS.includes(name)) continue
    const path = join(dir, name)
    if (statSync(path).isDirectory()) serverFiles(path, out)
    else if (/\.(ts|mts|js|mjs|cjs)$/.test(name)) out.push(path)
  }
  return out
}

// Comments may name the header or req.ip, so they are blanked, keeping line numbers.
function withoutComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, '')).replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
}

function breaches(file: string, text: string): string[] {
  return withoutComments(text)
    .split('\n')
    .flatMap((line, index) =>
      FORBIDDEN.filter(({ pattern }) => pattern.test(line)).map(
        ({ what }) => `${file}:${index + 1} ${what}; use callerAddressOf(req) instead.`
      )
    )
}

describe('the caller address passed to OBP-API', () => {
  it('is worked out only by callerAddressOf in utils/clientIp.ts', () => {
    const files = serverFiles(join(ROOT, 'server')).map((path) => path.substring(ROOT.length + 1))
    // An empty scan would pass silently, so it must include the OBP routes.
    expect(files).toContain('server/routes/obp.ts')
    const found = files
      .filter((file) => !(file in ALLOWED))
      .flatMap((file) => breaches(file, readFileSync(join(ROOT, file), 'utf8')))
    expect(found).toEqual([])
  })

  it('catches a chain built by hand from the incoming header', () => {
    const handMade = [
      '// Uses the X-Forwarded-For chain, as req.ip explains.',
      "const caller = { forwardedFor: req.headers['x-forwarded-for'] as string, clientIp: req.ip }"
    ].join('\n')
    expect(breaches('server/routes/obp.ts', handMade)).toHaveLength(3)
  })

  it('names files that exist in its list of exceptions', () => {
    for (const file of Object.keys(ALLOWED)) {
      expect(() => statSync(join(ROOT, file))).not.toThrow()
    }
  })
})
