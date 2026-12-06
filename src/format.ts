/** `2026-12-04 19:43`, in this computer's time zone. */
export function formatDateTime(at: number): string {
  const date = new Date(at)
  const two = (n: number): string => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`
}

/** On one line: runs of whitespace folded to one space, and the end cut with an ellipsis. */
export function oneLine(text: string, limit: number): string {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > limit ? `${line.slice(0, limit - 1)}…` : line
}

/** The words of a Markdown text, for reading in one line: code fences, heading marks, list
 *  markers, emphasis and table rules go, a link keeps its label, and a line break becomes a
 *  middle dot. What it cannot read as Markdown it leaves as it is. */
export function plain(text: string): string {
  return text
    .replace(/```[^\n]*\n?/g, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*(?:>\s?|[-*+]\s+|\d+[.)]\s+)/gm, '')
    .replace(/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/gm, '')
    .replace(/\*\*|__|~~/g, '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/\s*\n+\s*/g, ' · ')
    .replace(/\s+/g, ' ')
    .replace(/(?:\s*·)+$/g, '')
    .trim()
}

/** A Markdown text as one line of at most `limit` characters. */
export function summary(text: string, limit: number): string {
  return oneLine(plain(text), limit)
}
