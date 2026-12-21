import {
  buildTurns,
  wantsTrends,
  type Connection,
  type Profile,
  type Source,
  type Turn,
} from './assistant'

export async function askModel(
  connection: Connection,
  profile: Profile,
  turns: Turn[],
  signal: AbortSignal,
  forceTrends = false,
): Promise<Turn> {
  const { url, model, token } = connection
  const trending = forceTrends || wantsTrends(turns.at(-1)?.content || '')
  let sources: Source[] = []
  if (trending) {
    try {
      const feed = await fetch('/api/trends', { signal })
      if (feed.ok) sources = (await feed.json()).sources || []
    } catch {
      /* The model is told when live data is unavailable. */
    }
  }
  const messages = buildTurns(profile, turns, url, sources, trending)
  const response = await fetch(url, {
    method: 'POST',
    signal,
    redirect: 'error',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: JSON.stringify({ model, messages, stream: false }),
  })
  if (!response.ok) throw new Error(String(response.status))
  const content = (await response.json())?.choices?.[0]?.message?.content
  if (typeof content !== 'string' || !content.trim())
    throw Error('Empty response')
  return { role: 'assistant', content, ...(trending ? { sources } : {}) }
}
