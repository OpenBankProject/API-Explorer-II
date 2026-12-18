// @vitest-environment node
// Guard: every v-html in the Vue files shows HTML cleaned by safeHtml, so no
// description from OBP-API can add scripts or event handlers to a page.
import { describe, expect, it } from 'vitest'

// Every .vue file under src as text, so a new page is checked without listing it.
const vueSources = import.meta.glob('../**/*.vue', { as: 'raw', eager: true }) as Record<
  string,
  string
>

// The only v-html bindings allowed without safeHtml, each with the reason why.
const EXCEPTIONS: Record<string, string> = {
  // highlight.js escapes the response text itself, and the fallback escapes < > &.
  'components/Preview.vue successResponseBody': 'highlighted and escaped JSON'
}

// Returns each statement that sets `name`, read on until its brackets close.
function assignmentsOf(source: string, name: string): string[] {
  const pattern = new RegExp(`(?:\\b(?:const|let|var)\\s+${name}|\\b${name}\\.value)\\s*=(?!=)`, 'g')
  return [...source.matchAll(pattern)].map((match) => {
    let end = source.indexOf('\n', match.index!)
    let text = source.slice(match.index!, end === -1 ? undefined : end)
    while (end !== -1 && text.split('(').length > text.split(')').length) {
      const next = source.indexOf('\n', end + 1)
      text = source.slice(match.index!, next === -1 ? undefined : next)
      end = next
    }
    return text
  })
}

// Whether the HTML a v-html expression shows has always gone through safeHtml.
function isCleaned(source: string, expression: string): boolean {
  if (/\bsafeHtml\(/.test(expression)) return true
  const name = expression.match(/^[A-Za-z_$][\w$]*/)?.[0]
  if (!name) return false
  const assignments = assignmentsOf(source, name)
  // An empty ref('') shows nothing, so only the values set later need cleaning.
  const isEmpty = (text: string) => /=\s*ref(?:<[^>]*>)?\(\s*(?:''|""|``)?\s*\)\s*$/.test(text)
  return (
    assignments.length > 0 &&
    assignments.every((text) => isEmpty(text) || /\bsafeHtml\(/.test(text))
  )
}

describe('v-html guard', () => {
  it('shows only HTML cleaned by safeHtml in every Vue file', () => {
    const unsafe: string[] = []
    expect(vueSources['../views/GlossaryView.vue']).toContain('v-html')
    for (const [file, source] of Object.entries(vueSources)) {
      for (const match of source.matchAll(/\bv-html="([^"]*)"/g)) {
        const expression = match[1].trim()
        const where = `${file.replace(/^\.\.\//, '')} ${expression}`
        if (where in EXCEPTIONS || isCleaned(source, expression)) continue
        unsafe.push(where)
      }
    }
    expect(unsafe, 'These v-html bindings show HTML that safeHtml has not cleaned').toEqual([])
  })

  it('notices a glossary description shown as OBP-API sent it', () => {
    const source = `<div v-html="item.description.html"></div>`
    expect(isCleaned(source, 'item.description.html')).toBe(false)
  })

  it('notices a value that is set once without safeHtml', () => {
    const source = [
      "const description = ref('')",
      'description.value = safeHtml(a)',
      'description.value = operation.description'
    ].join('\n')
    expect(isCleaned(source, 'description')).toBe(false)
  })

  it('accepts a computed value built with safeHtml over several lines', () => {
    const source = [
      'const safeDescriptions = computed(',
      '  () => new Map(items.map((item) => [item, safeHtml(item.html)]))',
      ')'
    ].join('\n')
    expect(isCleaned(source, 'safeDescriptions.get(value)')).toBe(true)
  })
})
