import { contextualize } from './ai-tools'
import type { DocumentText } from './assistant'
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
  library: DocumentText[] = [],
): Promise<Turn> {
  const { url, model, token } = connection
  const searched = !!turns.at(-1)?.web?.length
  const trending =
    !searched && (forceTrends || wantsTrends(turns.at(-1)?.content || ''))
  let sources: Source[] = []
  if (trending) {
    try {
      const feed = await fetch('/api/trends', { signal })
      if (feed.ok) sources = (await feed.json()).sources || []
    } catch {
      /* The model is told when live data is unavailable. */
    }
  }
  const base = buildTurns(
    profile,
    contextualize(turns, library),
    url,
    sources,
    trending,
    searched,
  )
  const image = turns.at(-1)?.image
  const messages = image
    ? base.map((m, i) =>
        i === base.length - 1
          ? {
              role: m.role,
              content: [
                { type: 'text', text: m.content },
                { type: 'image_url', image_url: { url: image } },
              ],
            }
          : m,
      )
    : base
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
