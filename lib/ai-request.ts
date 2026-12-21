import { readAnswer } from './stream-answer'
import { localAdapter } from './assistant'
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
  progress?: (value: string) => void,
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
  const request = (stream: boolean) =>
    fetch(url, {
      method: 'POST',
      signal,
      redirect: 'error',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: JSON.stringify({ model, messages, stream }),
    })
  // The FuZion loopback adapter only supports completed replies.
  const stream = !!progress && url !== localAdapter
  let response = await request(stream)
  if (
    stream &&
    [400, 422].includes(response.status) &&
    /stream/i.test(await response.clone().text())
  )
    response = await request(false)
  if (!response.ok) throw new Error(String(response.status))
  const content = await readAnswer(response, progress)
  return { role: 'assistant', content, ...(trending ? { sources } : {}) }
}
