// Preserve inline code, escaped stars and incomplete delimiters while streaming.
export function inlineParts(text: string) {
  const parts: { kind: 'bold' | 'code' | 'text'; text: string }[] = []
  let start = 0
  const pattern = /\\\*\*|\x60([^\x60\n]+)\x60|\*\*([^*\n]+)\*\*/g
  let match
  while ((match = pattern.exec(text))) {
    if (match.index > start)
      parts.push({ kind: 'text', text: text.slice(start, match.index) })
    parts.push(
      match[1]
        ? { kind: 'code', text: match[1] }
        : match[2]?.trim()
          ? { kind: 'bold', text: match[2] }
          : { kind: 'text', text: match[0].replace(/^\\/, '') },
    )
    start = pattern.lastIndex
  }
  if (start < text.length) parts.push({ kind: 'text', text: text.slice(start) })
  return parts
}
