'use client'
import { Actions, Media, useAttachment } from './ai-tools'
import { SearchFailure } from '@/lib/ai-tools'
import { MessageText } from './message-text'
import { useCallback, useState, useRef, useEffect } from 'react'
import { ArrowLeft, Radio, Send, Unplug } from 'lucide-react'
import { z } from 'zod'
import {
  follow,
  invite,
  relay,
  sendTurn,
  type RemoteAgent,
  type State,
} from '@/lib/agent'
import type { Turn } from '@/lib/assistant'
import type { Thread } from '@/lib/social'
import { AIPortrait } from './ai-portrait'
import type { Stream } from './live-chat'
import { useChatKeyboard } from './use-chat-keyboard'

const shortcut = invite.extend({ owner: z.string() })
type Shortcut = z.infer<typeof shortcut>
export function useSharedAgents(me: string, friends: Thread[]) {
  const key = 'fuzion-shared-agents:' + me
  const [current, select] = useState<RemoteAgent | null>(null)
  const [saved, setSaved] = useState<Shortcut[]>([])
  function store(items: Shortcut[]) {
    setSaved(items)
    try {
      localStorage.setItem(key, JSON.stringify(items))
    } catch {}
  }
  useEffect(() => {
    try {
      setSaved(
        shortcut.array().parse(JSON.parse(localStorage.getItem(key) || '[]')),
      )
    } catch {}
  }, [key])
  function open(agent: RemoteAgent) {
    const ref = shortcut.parse({ ...agent, owner: agent.peer.id })
    store(
      [
        ref,
        ...saved.filter((s) => s.id !== ref.id && s.until > Date.now()),
      ].slice(0, 12),
    )
    select(agent)
  }
  function forget(id: string) {
    store(saved.filter((s) => s.id !== id))
  }
  const entries = saved.flatMap((agent) => {
    const peer = friends.find((f) => f.id === agent.owner)
    return peer && agent.until > Date.now() ? [{ ...agent, peer }] : []
  })
  const close = useCallback(() => select(null), [])
  return { current, entries, open, forget, close }
}

export function AgentEntry({
  agent,
  onClick,
  active,
}: {
  agent: RemoteAgent
  onClick: () => void
  active?: boolean
}) {
  return (
    <button className="aiEntry" aria-current={!!active} onClick={onClick}>
      <AIPortrait picture={agent.picture} />
      <span>
        <strong>{agent.name}</strong>
        <small>Hosted by {agent.peer.name}</small>
      </span>
      <b className="aiTag">Shared AI</b>
    </button>
  )
}

export function AgentChat({
  me,
  agent,
  stream,
  back,
  forget,
}: {
  me: string
  agent: RemoteAgent
  stream: Stream
  back: () => void
  forget: (id: string) => void
}) {
  const [turns, setTurns] = useState<Turn[]>([])
  const [state, setState] = useState<State>('connecting')
  const input = useAttachment()
  const [draft, type] = useState('')
  const [sending, wait] = useState(false)
  const [error, warn] = useState('')
  const reader = useRef<ReturnType<typeof follow>>()
  const feed = useRef<HTMLDivElement>(null)
  const pinned = useRef(true)
  useChatKeyboard(feed, pinned)
  const onEnd = useRef(forget)
  onEnd.current = forget
  useEffect(() => {
    const session = follow(me, agent, false, stream, (history, status) => {
      setState(status)
      setTurns((prev) => (prev.length === history.length ? prev : history))
      if (status === 'ended') onEnd.current(agent.id)
    })
    reader.current = session
    return () => session.close()
  }, [me, agent, stream])
  useEffect(() => {
    if (feed.current && pinned.current)
      feed.current.scrollTop = feed.current.scrollHeight
  }, [turns])
  const waiting = turns.length % 2 === 1
  const left = agent.limit - Math.ceil(turns.length / 2)
  const ready = state === 'online' && !waiting && !sending && left > 0
  const label =
    state === 'ended'
      ? 'Access ended'
      : state === 'locked'
        ? 'Open on the original device'
        : state === 'offline'
          ? 'Host unavailable · Reconnecting…'
          : state === 'connecting'
            ? 'Connecting…'
            : waiting
              ? 'Thinking…'
              : !left
                ? 'Question limit reached'
                : 'Connected'
  async function send() {
    if (!ready || !input.ready(draft)) return
    wait(true)
    warn('')
    try {
      const question = input.web
        ? await input.search(draft)
        : input.prepare(draft)
      await sendTurn(me, agent, turns.length, question.content, question)
      input.reset()
      type('')
      pinned.current = true
      await reader.current?.read()
    } catch (e) {
      warn(
        e instanceof SearchFailure
          ? e.message
          : 'Check the connection and the latest reply before retrying.',
      )
      void reader.current?.read()
    } finally {
      wait(false)
    }
  }
  async function leave() {
    if (!window.confirm('End this shared chat for both of you?')) return
    try {
      await relay({ op: 'stop', id: agent.id })
    } catch (e) {
      if (!(e instanceof Error && e.message === '410')) {
        warn('Could not end the chat. Try again.')
        return
      }
    }
    forget(agent.id)
    back()
  }
  return (
    <>
      <div className="bar aiBar">
        <button onClick={back} aria-label="Back to messages">
          <ArrowLeft />
        </button>
        <div className="agentTitle">
          <AIPortrait picture={agent.picture} />
          <strong>{agent.name}</strong>
          <b className="aiTag">Shared AI</b>
        </div>
        {state !== 'ended' && (
          <button
            onClick={leave}
            title="End shared chat"
            aria-label="End shared chat"
          >
            <Unplug />
          </button>
        )}
      </div>
      <div className="aiRoute agentRoute" role="status">
        <Radio />
        <span>
          {label} · {agent.peer.name}
        </span>
        <small>
          {left} left ·{' '}
          {new Date(agent.until).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}
        </small>
      </div>
      <div
        className="feed assistantFeed"
        ref={feed}
        role="log"
        aria-label="Shared agent conversation"
        onScroll={(e) => {
          const el = e.currentTarget
          pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90
        }}
      >
        {!turns.length && (
          <div className="aiWelcome">
            <AIPortrait picture={agent.picture} />
            <h2>Chat with {agent.name}</h2>
            <b className="aiTag">{agent.model}</b>
            <p>
              {agent.peer.name} hosts this agent over the internet. Your
              messages go to their device and model provider. The host can read
              them. Keep sensitive information out of this chat.
            </p>
          </div>
        )}
        {turns.map((t, i) => (
          <article className={t.role === 'user' ? 'mine' : ''} key={i}>
            <strong>{t.role === 'user' ? 'You' : agent.name}</strong>
            <Media turn={t} />
            <MessageText text={t.content} />
          </article>
        ))}
        {waiting && state === 'online' && (
          <article className="typingBubble" aria-label="Agent is typing">
            <strong>{agent.name}</strong>
            <p>
              <i />
              <i />
              <i />
            </p>
          </article>
        )}
      </div>
      {error && (
        <div className="aiError" role="alert">
          {error}
        </div>
      )}
      <Actions input={input} shared disabled={!ready} images={!!agent.images} />
      <form
        className="compose assistantCompose"
        onSubmit={(e) => {
          e.preventDefault()
          void send()
        }}
      >
        <textarea
          rows={2}
          maxLength={input.web ? 220 : 4000}
          aria-label="Message shared agent"
          placeholder={
            ready && input.web
              ? 'Search news, facts and images…'
              : ready && input.data.draw
                ? 'Describe an image…'
                : ready
                  ? 'Message ' + agent.name
                  : label
          }
          value={draft}
          disabled={!ready}
          onChange={(e) => type(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === 'Enter' &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing &&
              !matchMedia('(pointer: coarse)').matches
            ) {
              e.preventDefault()
              void send()
            }
          }}
        />
        <button
          aria-label="Send to agent"
          className="primary"
          disabled={!ready || !input.ready(draft)}
        >
          <Send />
        </button>
      </form>
    </>
  )
}
