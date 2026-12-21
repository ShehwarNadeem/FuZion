'use client'
import { useRef, useState, useEffect, useCallback } from 'react'
import { api, Thread, ChatMessage } from '@/lib/social'
import { Device, primeDevices, readable } from '@/lib/private-chat'
import { ChatWindows, newestBatches } from '@/lib/chat-window'
import { target } from './conversation'

type LiveEvent =
  | { event: 'agent'; thread: string; id: string }
  | {
      event: 'call'
      phase: 'ring' | 'answer' | 'end'
      thread: string
      caller: string
      id: string
      video: boolean
    }
  | { event: 'message'; thread: string; message: ChatMessage }
  | { event: 'delete'; thread: string; id: number }
  | {
      event: 'typing'
      thread: string
      author: string
      active: boolean
      name: string
    }
  | { event: 'ready' | 'offline' | 'refresh'; thread?: string }
export type Stream = {
  connected: boolean
  listeners: Set<(event: LiveEvent) => void>
}
type Page = { rows: ChatMessage[]; devices: Device[] }
const memory = new ChatWindows()
const pending = new Map<string, Promise<ChatMessage[]>>()

function page(me: string, t: Thread) {
  const key = me + ':' + t.id
  const loading = pending.get(key)
  if (loading) return loading
  const task = api<Page>('updates', {
    ...target(t),
    directory: true,
    initial: true,
    after: 0,
  })
    .then(({ rows, devices }) => {
      primeDevices(me, t, devices)
      memory.remember(key, rows, true)
      return rows
    })
    .finally(() => pending.delete(key))
  pending.set(key, task)
  return task
}
export function warmChat(me: string, t: Thread) {
  if (!memory.read(me + ':' + t.id) && pending.size < 3)
    void page(me, t).catch(() => {})
}

// One stream per signed-in tab, kept open across chat switches. Reconnect on
// membership changes to let the server recompute the allowed channel list.
export function useInboxStream(
  me: string,
  topics: string,
  onMessage: (id: string, m: ChatMessage) => void,
) {
  const [stream] = useState<Stream>(() => ({
    connected: false,
    listeners: new Set(),
  }))
  const callback = useRef(onMessage)
  callback.current = onMessage
  useEffect(() => {
    if (!topics || typeof EventSource === 'undefined') return
    const source = new EventSource('/api/events')
    function emit(event: LiveEvent) {
      if (event.event === 'ready') stream.connected = true
      if (event.event === 'offline') stream.connected = false
      if (event.event === 'message') {
        const key = me + ':' + event.thread
        if (memory.read(key)) memory.remember(key, [event.message])
        callback.current(event.thread, event.message)
      }
      if (event.event === 'delete')
        memory.remove(me + ':' + event.thread, event.id)
      stream.listeners.forEach((listener) => listener(event))
    }
    source.onmessage = (e) => emit(JSON.parse(e.data))
    source.onerror = () => emit({ event: 'offline' })
    return () => {
      stream.connected = false
      source.close()
    }
  }, [me, topics, stream])
  return stream
}

export function useLiveChat(
  me: string,
  thread: Thread,
  merge: (rows: ChatMessage[]) => void,
  stream: Stream,
) {
  const [typing, set] = useState<{ name: string; id: string }>()
  const [loading, load] = useState(true)
  const [failed, fail] = useState(false)
  const [chat] = useState(thread)
  const sent = useRef(0)
  const timeout = useRef<ReturnType<typeof setTimeout>>()
  const processed = useRef(new Map<number, string>())
  const key = me + ':' + chat.id
  const receive = useCallback(
    async (rows: ChatMessage[]) => {
      if (!rows.length) return
      memory.remember(key, rows)
      const fresh = rows.filter((m) => {
        const previous = processed.current.get(m.id)
        if (previous === '' || previous === m.text) return false
        processed.current.set(m.id, m.text)
        return true
      })
      if (!fresh.length) return
      // Paint the visible tail first, then yield between older batches.
      const batches = newestBatches(fresh)
      for (const part of batches) {
        const readableRows = await Promise.all(
          part.map((m) => readable(me, chat, m)),
        )
        const current = readableRows.filter((m, i) => {
          if (processed.current.get(m.id) !== part[i].text) return false
          if (m.locked) processed.current.delete(m.id)
          return true
        })
        if (current.length) merge(current)
        if (part !== batches.at(-1))
          await new Promise((resolve) => setTimeout(resolve, 0))
      }
    },
    [me, chat, key, merge],
  )
  const [removed, erase] = useState<number[]>([])
  useEffect(() => {
    for (const id of removed) {
      processed.current.set(id, '')
      memory.remove(key, id)
    }
  }, [removed, key])
  function indicate(active: boolean) {
    if (!active && !sent.current) return
    if (active && Date.now() - sent.current < 1600) return
    sent.current = active ? Date.now() : 0
    void api('typing', { ...target(chat), remove: !active }).catch(() => {})
  }
  useEffect(() => {
    let stopped = false,
      reading = false,
      again = false,
      cursor = 0,
      initial = true
    let timer: ReturnType<typeof setTimeout>
    const cached = memory.read(key)
    if (cached?.rows.length) void receive(cached.rows)
    if (cached?.cursor !== undefined && Date.now() - cached.checked < 20000) {
      initial = false
      cursor = cached.cursor
    }
    async function refresh() {
      if (stopped) return
      if (reading) {
        again = true
        return
      }
      reading = true
      clearTimeout(timer)
      try {
        const rows = initial
          ? await page(me, chat)
          : await api<ChatMessage[]>('updates', {
              ...target(chat),
              after: cursor,
            })
        if (stopped) return
        if (!initial && rows.length) memory.remember(key, rows, true)
        await receive(rows)
        if (rows.length) cursor = rows.at(-1)!.id
        if (!initial && rows.length === 50) again = true
        initial = false
        fail(false)
        load(false)
      } catch {
        if (!stopped) fail(true)
      } finally {
        reading = false
        if (!stopped) {
          timer = setTimeout(
            refresh,
            again
              ? 0
              : document.hidden
                ? 8000
                : stream.connected && !initial
                  ? 3000
                  : 550,
          )
          again = false
        }
      }
    }
    function listen(event: LiveEvent) {
      if (event.event === 'call' || (event.thread && event.thread !== chat.id))
        return
      if (event.event === 'typing') {
        if (event.author === me) return
        clearTimeout(timeout.current)
        set(event.active ? { name: event.name, id: event.author } : undefined)
        timeout.current = setTimeout(() => set(undefined), 3500)
      } else if (event.event === 'delete') erase((old) => [...old, event.id])
      else if (event.event === 'message') {
        void receive([event.message])
        set((prev) => (prev?.id === event.message.author.id ? undefined : prev))
      } else void refresh()
    }
    stream.listeners.add(listen)
    void refresh()
    const visible = () => {
      if (!document.hidden) void refresh()
    }
    document.addEventListener('visibilitychange', visible)
    return () => {
      stopped = true
      stream.listeners.delete(listen)
      clearTimeout(timer)
      clearTimeout(timeout.current)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [me, chat, key, receive, stream])
  return { typing, indicate, receive, removed, erase, loading, failed }
}
