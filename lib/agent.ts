import { readExtras } from './ai-tools'
import type { Extras } from './assistant'
import { z } from 'zod'
import { questionLimits } from './agent-policy'
import { portraits, type Turn } from './assistant'
import { encrypt, decrypt } from './private-chat'
import type { Thread } from './social'
import type { Stream } from '@/components/live-chat'

export const invite = z.object({
  id: z.string().uuid(),
  images: z.boolean().optional(),
  until: z.number().int(),
  limit: z.number().refine((n) => questionLimits.includes(n)),
  name: z.string().trim().min(1).max(32),
  picture: z
    .number()
    .int()
    .min(0)
    .max(portraits.length - 1),
  model: z.string().max(160),
})
export type Invite = z.infer<typeof invite>
export type RemoteAgent = Invite & { peer: Thread }
export type State = 'connecting' | 'online' | 'offline' | 'ended' | 'locked'
export async function relay<T = unknown>(
  body: object,
  keepalive = false,
): Promise<T> {
  const response = await fetch('/api/agent', {
    method: 'POST',
    keepalive,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
  })
  if (!response.ok) throw Error(String(response.status))
  return response.json()
}
function context(id: string, cursor: number) {
  return 'agent:' + id + ':' + cursor
}
export async function sendTurn(
  me: string,
  agent: RemoteAgent,
  cursor: number,
  content: string,
  extras: Extras = {},
) {
  const packet = await encrypt(
    me,
    agent.peer,
    context(agent.id, cursor),
    { content, ...readExtras(extras, cursor % 2 === 1) },
    true,
  )
  if (packet.length > 95000) throw Error('size')
  await relay({ op: 'write', id: agent.id, cursor, packet })
}
type Update = {
  more?: boolean
  packets: string[]
  online: boolean
  host: string
  guest: string
}
// Events wake the reader immediately. Cursor polling covers missed events and renews host presence.
export function follow(
  me: string,
  agent: RemoteAgent,
  host: boolean,
  stream: Stream,
  update: (history: Turn[], status: State) => void,
) {
  const { id, peer } = agent
  let stopped = false,
    reading = false,
    again = false
  let timer: ReturnType<typeof setTimeout>
  const turns: Turn[] = []
  function report(status: State) {
    if (!stopped) update(turns.slice(), status)
    if (status === 'ended' || status === 'locked') close()
  }
  async function read() {
    if (stopped) return
    if (reading) {
      again = true
      return
    }
    clearTimeout(timer)
    if (Date.now() >= agent.until) {
      report('ended')
      return
    }
    reading = true
    try {
      const page = await relay<Update>({ op: 'sync', id, cursor: turns.length })
      if (
        page.host !== (host ? me : peer.id) ||
        page.guest !== (host ? peer.id : me)
      ) {
        report('ended')
        return
      }
      for (const packet of page.packets) {
        if (stopped) return
        const answer = turns.length % 2 === 1
        const body = await decrypt(
          me,
          peer,
          answer ? page.host : page.guest,
          context(id, turns.length),
          packet,
        ).catch(() => null)
        if (
          typeof body?.content !== 'string' ||
          !body.content.trim() ||
          body.content.length > (answer ? 12000 : 4000)
        ) {
          report('locked')
          return
        }
        let extras: Extras
        try {
          extras = readExtras(body, answer)
        } catch {
          report('locked')
          return
        }
        turns.push({
          ...extras,
          role: answer ? 'assistant' : 'user',
          content: body.content,
        })
      }
      // Reach the live cursor before enabling another question or running the host model.
      if (page.more && page.packets.length) {
        again = true
        return
      }
      report(page.online ? 'online' : 'offline')
    } catch (error) {
      report(
        error instanceof Error && ['401', '403', '410'].includes(error.message)
          ? 'ended'
          : 'offline',
      )
    } finally {
      reading = false
      if (!stopped)
        timer = setTimeout(
          read,
          again
            ? 0
            : stream.connected
              ? 6000
              : turns.length % 2 || host
                ? 1700
                : 5000,
        )
      again = false
    }
  }
  const wake: Parameters<typeof stream.listeners.add>[0] = (event) => {
    if (event.event === 'ready' || (event.event === 'agent' && event.id === id))
      void read()
  }
  function close() {
    stopped = true
    clearTimeout(timer)
    stream.listeners.delete(wake)
  }
  stream.listeners.add(wake)
  void read()
  return { close, read }
}
