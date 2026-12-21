export const topics = [
  'Web development',
  'AI & data',
  'Open source',
  'Game development',
  'Gaming',
  'Social',
] as const
export const stickers = ['Hello', 'Love', 'GG', 'LOL', 'Wow', 'Chill'] as const
export const emojis = ['🔥', '💜', '😂', '🎮', '🫡', '⚡'] as const
export type Reaction = {
  messageId: number
  emoji: string
  count: number
  mine: boolean
}
export type Activity = {
  activity?: string | null
  activityUntil?: string | null
}
export type Person = {
  username?: string | null
  id: string
  name: string
  imageUrl: string
}
export type Thread = Person &
  Activity & {
    seenAt?: string | null
    preview?: string
    members?: number
    topic?: string | null
    community?: boolean
    inviteCode?: string
    latest?: number
    latestMine?: boolean
  }
export type ChatMessage = {
  modelCard?: unknown
  secure?: boolean
  locked?: boolean
  file?: { name: string; size: number; secret: string; nonce: string }
  clientId?: string | null
  id: number
  author: Person
  createdAt: string
  text: string
  sticker: boolean
}
export type Ring = { id: string; caller: string; video: boolean }
export type Snapshot = Activity & {
  removed?: number[]
  reactions: Reaction[]
  friends: Thread[]
  incoming: Person[]
  outgoing: Person[]
  communities: Thread[]
  messages: ChatMessage[]
  ring: Ring | null
}
export async function api<T = void>(op: string, body: object = {}): Promise<T> {
  const res = await fetch('/api/social', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ op, ...body }),
  })
  if (!res.ok || !res.headers.get('content-type')?.includes('application/json'))
    throw Error(
      (await res.json().catch(() => null))?.error ||
        'Connection interrupted. Please retry.',
    )
  return res.json()
}
