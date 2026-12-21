// OpenAI-compatible SSE can split a UTF-8 character or a JSON line across chunks.
export async function readAnswer(
  response: Response,
  progress?: (value: string) => void,
) {
  if (!response.headers.get('content-type')?.includes('text/event-stream')) {
    const content = (await response.json())?.choices?.[0]?.message?.content
    if (typeof content !== 'string' || !content.trim())
      throw Error('Empty response')
    return content
  }
  const reader = response.body?.getReader()
  if (!reader) throw Error('No response stream')
  const decoder = new TextDecoder()
  let rest = '',
    answer = '',
    last = -Infinity,
    finished = false
  try {
    while (!finished) {
      const { value, done } = await reader.read()
      const lines = (rest + decoder.decode(value, { stream: !done })).split(
        /\r?\n/,
      )
      rest = done ? '' : lines.pop()!
      for (const line of lines) {
        if (!line.startsWith('data:')) continue
        const raw = line.slice(5).trim()
        if (!raw) continue
        if (raw === '[DONE]') {
          finished = true
          break
        }
        const part = JSON.parse(raw)
        if (part.error) throw Error('Provider interrupted the stream')
        const delta = part.choices?.[0]?.delta?.content
        if (typeof delta === 'string') answer += delta
      }
      if (answer && performance.now() - last >= 45) {
        progress?.(answer)
        last = performance.now()
      }
      if (done) break
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  if (!answer.trim()) throw Error('Empty response')
  return answer
}
