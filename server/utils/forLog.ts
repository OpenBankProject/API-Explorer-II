// A value from outside (a query parameter, a header, a provider's error) made safe to write in a log line.
// A newline in it could otherwise start a line that looks like one of ours (log injection), so control
// characters are written as escapes, such as \n, and a long value is cut short.
const MAX_LENGTH = 200
const ESCAPES: Record<string, string> = { '\n': '\\n', '\r': '\\r', '\t': '\\t' }

export function forLog(value: unknown): string {
  const text = String(value)
  const escaped = text.replace(/[\u0000-\u001f\u007f]/g, (character) => ESCAPES[character] ?? `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`)
  return escaped.length > MAX_LENGTH ? `${escaped.slice(0, MAX_LENGTH)}... (cut short)` : escaped
}
