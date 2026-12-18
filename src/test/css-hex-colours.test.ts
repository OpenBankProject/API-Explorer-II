// @vitest-environment node
// Guard: every hex colour in the Vue styles has 3, 4, 6 or 8 digits, because
// a browser silently drops a style line whose colour has any other length.
import { describe, expect, it } from 'vitest'

// Every .vue file under src as text, so a new page is checked without listing it.
const vueSources = import.meta.glob('../**/*.vue', { as: 'raw', eager: true }) as Record<
  string,
  string
>

// Returns each hex colour in the declarations of the file's style blocks.
function hexColoursOf(source: string): string[] {
  const styles = [...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1])
  const values = styles.flatMap((css) =>
    [...css.matchAll(/:\s*([^;{}]+)(?=[;}])/g)].map((m) => m[1])
  )
  return values.flatMap((value) =>
    [...value.matchAll(/#([0-9a-zA-Z]+)\b/g)].map((m) => `#${m[1]}`)
  )
}

describe('hex colours in Vue styles', () => {
  it('finds the hex colours it is meant to check', () => {
    expect(hexColoursOf(vueSources['../components/Preview.vue'])).toContain('#ffffff')
  })

  it('gives every hex colour 3, 4, 6 or 8 hex digits', () => {
    const invalid = Object.entries(vueSources).flatMap(([path, source]) =>
      hexColoursOf(source)
        .filter((colour) => !/^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(colour))
        .map((colour) => `${path.replace('../', '')} ${colour}`)
    )
    expect(invalid).toEqual([])
  })
})
