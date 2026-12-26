'use client'
import { MessageText } from './message-text'
import { useEffect, useState, useRef } from 'react'
import { z } from 'zod'
import { Bot, Radio, Share2, Check, ChevronDown, User } from 'lucide-react'
import { Avatar } from './lobby'
import {
  durationLabel,
  questionLimits,
  sessionMinutes,
} from '@/lib/agent-policy'
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from './ui/dialog'
import {
  providerFor,
  providerURL,
  safeModel,
  type Connection,
  type Preset,
  type Turn,
  type Profile,
} from '@/lib/assistant'
import { createArt } from '@/lib/ai-art'
import { askModel } from '@/lib/ai-request'
import { api, type Thread, type ChatMessage } from '@/lib/social'
import { encrypt } from '@/lib/private-chat'
import { invite, follow, relay, sendTurn, type RemoteAgent } from '@/lib/agent'
import type { Assistant } from './ai-chat'
import type { Stream } from './live-chat'
import { AIPortrait } from './ai-portrait'

const base = z.object({
  provider: z.string().refine((s) => s === 'Custom' || Boolean(providerURL(s))),
  model: z.string().refine(safeModel),
})
const card = z.discriminatedUnion('kind', [
  base.extend({ kind: z.literal('setup') }),
  invite.extend({ kind: z.literal('agent'), provider: base.shape.provider }),
  base.extend({ kind: z.literal('live'), until: z.number().int() }),
  z.object({ kind: z.literal('question'), grant: z.string().uuid() }),
  z.object({ kind: z.literal('answer'), grant: z.string().uuid() }),
  z.object({ kind: z.literal('end'), grant: z.string().uuid() }),
])
type Card = z.infer<typeof card>
type Notify = (s: string) => void
type Grant = RemoteAgent & { connection: Connection; profile: Profile }
export function readCard(row: ChatMessage) {
  if (!row.secure || !row.clientId || row.locked || row.sticker || row.file)
    return
  if (!row.modelCard) return
  const parsed = card.safeParse(row.modelCard)
  return parsed.success ? parsed.data : undefined
}
async function post(
  me: string,
  peer: Thread,
  modelCard: Card,
  text: string,
  clientId: string = crypto.randomUUID(),
) {
  if (peer.community) throw Error('Choose a friend.')
  const payload = card.parse(modelCard)
  const cipher = await encrypt(
    me,
    peer,
    'message:' + clientId,
    { text, modelCard: payload },
    true,
  )
  return api<{ id: number }>('send', { peer: peer.id, clientId, text: cipher })
}

export function useModelShare(
  me: string,
  ai: Assistant,
  friends: Thread[],
  notify: Notify,
  stream: Stream,
) {
  const { connection, link, profile } = ai
  const [grant, setGrant] = useState<Grant | null>(null)
  const [remaining, count] = useState(0)
  const [sharing, show] = useState(false)
  const [status, setStatus] = useState('Connecting')
  const active = useRef<Grant | null>(null)
  const pending = useRef<AbortController>()
  const friend = friends.find((t) => t.id === grant?.peer.id)
  function stop() {
    const current = active.current
    active.current = null
    pending.current?.abort()
    setGrant(null)
    if (!current) return
    void relay({ op: 'stop', id: current.id }, true).catch(() =>
      notify('Hosting stopped. The invite may still appear until expiry.'),
    )
    void post(
      me,
      current.peer,
      { kind: 'end', grant: current.id },
      'Agent access ended.',
    ).catch(() => {})
  }
  async function share(
    peer: Thread,
    live: boolean,
    limit: number,
    minutes: number,
    images: boolean,
  ) {
    if (
      !connection ||
      !profile ||
      !link ||
      !friends.some((t) => t.id === peer.id) ||
      (live && active.current)
    )
      throw Error()
    const details = {
      model: connection.model,
      provider: providerFor(connection.url),
    }
    if (live) {
      const session = await relay<{ id: string; until: number }>({
        op: 'start',
        peer: peer.id,
        version: link.version,
        limit,
        minutes,
      })
      const info = {
        ...details,
        ...session,
        images,
        name: profile.name,
        picture: profile.picture,
        limit,
      }
      try {
        await post(
          me,
          peer,
          { kind: 'agent', ...info },
          'Shared AI agent · ' + profile.name,
          session.id,
        )
      } catch (e) {
        void relay({ op: 'stop', id: session.id }).catch(() => {})
        throw e
      }
      const next = { ...info, peer, connection, profile }
      active.current = next
      setGrant(next)
      count(limit)
      setStatus('Connecting')
    } else
      await post(
        me,
        peer,
        { ...details, kind: 'setup' },
        'AI setup · ' + details.model,
      )
    notify('Sent to ' + peer.name)
    show(false)
  }
  useEffect(() => {
    if (grant && (!friend || grant.connection !== connection)) stop()
    // A new connection requires fresh consent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!friend, grant, connection])
  useEffect(() => {
    if (!grant) return
    let open = true
    const valid = () =>
      open && active.current === grant && Date.now() < grant.until
    // Keep a completed reply while retrying delivery. Never charge for the same prompt twice.
    let processed = 0,
      reply = '',
      image: string | undefined,
      writing = false
    const deliver = async () => {
      if (!valid() || writing || !reply) return
      writing = true
      try {
        await sendTurn(me, grant, processed, reply, { image })
        reply = ''
        if (valid()) void reader.read()
      } catch {
        if (valid()) setStatus('Retrying delivery')
      } finally {
        writing = false
      }
    }
    const respond = async (turns: Turn[]) => {
      const controller = new AbortController()
      pending.current = controller
      const timeout = setTimeout(
        () => controller.abort(),
        turns.at(-1)?.draw ? 180000 : 120000,
      )
      try {
        image = undefined
        const question = turns[turns.length - 1]
        if (question.draw && !grant.images) {
          reply = 'Image generation was not enabled for this session.'
          void deliver()
          return
        }
        const result = question.draw
          ? await createArt(
              grant.connection,
              grant.profile,
              ai.studio,
              question.content,
              controller.signal,
              true,
            )
          : await askModel(
              grant.connection,
              grant.profile,
              turns,
              controller.signal,
            )
        image = result.image
        reply =
          result.content.length > 12000
            ? result.content.slice(0, 11999) + '…'
            : result.content
      } catch {
        reply =
          'The host model could not reply. Ask the host to check their provider.'
        if (valid())
          notify('Shared agent failed to respond. Check your model connection.')
      } finally {
        clearTimeout(timeout)
      }
      if (valid()) void deliver()
    }
    const reader = follow(me, grant, true, stream, (turns, state) => {
      if (!open || active.current !== grant) return
      if (state === 'ended' || state === 'locked' || !valid()) {
        stop()
        return
      }
      if (state !== 'online') {
        setStatus('Reconnecting')
        return
      }
      const left = grant.limit - Math.ceil(turns.length / 2)
      count(left)
      if (turns.length % 2 === 0) {
        setStatus(left ? 'Hosting' : 'Limit reached')
        return
      }
      setStatus('Thinking')
      if (processed === turns.length) {
        void deliver()
        return
      }
      processed = turns.length
      void respond(turns)
    })
    window.addEventListener('pagehide', stop)
    const expiry = setTimeout(
      () => {
        if (active.current === grant) stop()
      },
      Math.max(0, grant.until - Date.now()),
    )
    return () => {
      window.removeEventListener('pagehide', stop)
      open = false
      pending.current?.abort()
      reader.close()
      clearTimeout(expiry)
    }
    // The grant is a snapshot of the host-approved connection and personality.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, grant, stream])
  return { status, sharing, show, grant, remaining, share, stop }
}

function Recipient({ person }: { person: Thread }) {
  return (
    <>
      <Avatar p={person} />
      <span className="recipientName">
        <strong>{person.name}</strong>
        <small>
          {person.username ? '@' + person.username + ' · ' : ''}ID{' '}
          {person.id.slice(0, 6)}
        </small>
      </span>
    </>
  )
}
export function ShareModel({
  sharing,
  friends,
  connection,
}: {
  sharing: ReturnType<typeof useModelShare>
  friends: Thread[]
  connection: Connection
}) {
  const [selected, pick] = useState('')
  const [expanded, expand] = useState(false)
  const [query, search] = useState('')
  const trigger = useRef<HTMLButtonElement>(null)
  const picker = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!expanded) return
    const outside = (event: Event) => {
      if (!picker.current?.contains(event.target as Node)) {
        expand(false)
        search('')
      }
    }
    document.addEventListener('pointerdown', outside, true)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
    }
  }, [expanded])
  const matches = friends.filter((f) =>
    [f.name, f.username || '', f.id]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().replace(/^@/, '').toLowerCase()),
  )
  function closePicker() {
    expand(false)
    search('')
    trigger.current?.focus()
  }
  const [live, setLive] = useState(!sharing.grant)
  const [limit, setLimit] = useState(5)
  const [minutes, setMinutes] = useState(15)
  const [images, allowImages] = useState(false)
  const [confirmed, approve] = useState(false)
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const peer = friends.find((f) => f.id === selected)
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) sharing.show(false)
      }}
    >
      <DialogContent
        className="fz modal modelShare"
        onEscapeKeyDown={(event) => {
          if (expanded) {
            event.preventDefault()
            closePicker()
          }
        }}
      >
        <DialogTitle>Share your AI agent</DialogTitle>
        <DialogDescription>
          {providerFor(connection.url)} · {connection.model}
        </DialogDescription>
        <div className="recipientPicker" ref={picker}>
          <span>Share with</span>
          <button
            ref={trigger}
            disabled={busy || !friends.length}
            aria-expanded={expanded}
            aria-controls="agentFriends"
            onClick={() => (expanded ? closePicker() : expand(true))}
          >
            {peer ? (
              <Recipient person={peer} />
            ) : (
              <>
                <User />
                {friends.length ? 'Choose a friend' : 'Add a friend first'}
              </>
            )}
            <ChevronDown />
          </button>
          {expanded && (
            <div id="agentFriends">
              <input
                autoFocus
                type="search"
                aria-label="Find a friend"
                placeholder="Search name or ID"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              <div className="recipientList">
                {matches.map((f) => (
                  <button
                    key={f.id}
                    aria-current={selected === f.id}
                    onClick={() => {
                      allowImages(false)
                      pick(f.id)
                      approve(false)
                      closePicker()
                    }}
                  >
                    <Recipient person={f} />
                    {selected === f.id && <Check />}
                  </button>
                ))}
                {!matches.length && (
                  <small role="status">No matching friends</small>
                )}
              </div>
            </div>
          )}
        </div>
        <button
          aria-pressed={live}
          disabled={!!sharing.grant}
          onClick={() => setLive(true)}
        >
          <Radio /> Share live agent
        </button>
        <button
          aria-pressed={!live}
          onClick={() => {
            setLive(false)
            approve(false)
          }}
        >
          <Share2 />
          Send setup only
        </button>
        {live ? (
          <>
            <p>
              Your friend chats with your agent over the internet, using its
              name, picture, personality and model. Keep this tab and your model
              running. They won’t need a key. You can stop anytime.
            </p>
            <div className="shareLimits">
              <label>
                Questions
                <select
                  value={limit}
                  disabled={busy}
                  onChange={(e) => {
                    setLimit(Number(e.target.value))
                    approve(false)
                  }}
                >
                  {questionLimits.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Duration
                <select
                  value={minutes}
                  disabled={busy}
                  onChange={(e) => {
                    setMinutes(Number(e.target.value))
                    approve(false)
                  }}
                >
                  {sessionMinutes.map((n) => (
                    <option key={n} value={n}>
                      {durationLabel(n)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <small>
              Your device processes their messages. Model usage may cost money.
              Only share an agent without sensitive instructions, private files
              or privileged tools.
            </small>
            <label className="agentConsent">
              <input
                type="checkbox"
                disabled={busy || !peer}
                checked={images}
                onChange={(e) => {
                  allowImages(e.target.checked)
                  approve(false)
                }}
              />
              Allow image generation for this session. Each image uses one
              question and may incur provider charges.
            </label>
            <label className="agentConsent">
              <input
                type="checkbox"
                checked={confirmed}
                disabled={!peer}
                onChange={(e) => approve(e.target.checked)}
              />{' '}
              Allow {peer?.name || 'this friend'} to use my model for up to{' '}
              {limit} questions or {durationLabel(minutes)}, whichever comes
              first.
            </label>
          </>
        ) : (
          <p>
            Only the provider name and model ID are shared. Your friend supplies
            their own API key or local model. Custom endpoints stay private.
          </p>
        )}
        <small>Your API key and personal chat history stay on your side.</small>
        {error && <small role="alert">{error}</small>}
        <button
          className="primary"
          disabled={!peer || busy || (live && (!confirmed || !!sharing.grant))}
          onClick={async () => {
            if (!peer) return
            wait(true)
            try {
              await sharing.share(peer, live, limit, minutes, images)
            } catch {
              warn(
                'Could not send. Open FuZion on both devices, check your connection and try again.',
              )
            } finally {
              wait(false)
            }
          }}
        >
          {busy
            ? 'Sending…'
            : live
              ? 'Invite to agent chat'
              : 'Send setup card'}
        </button>
      </DialogContent>
    </Dialog>
  )
}

export function ModelBubble({
  row,
  me,
  peer,
  ended,
  install,
  join,
}: {
  row: ChatMessage
  me: string
  peer: Thread
  ended: boolean
  install: (p: Preset) => void
  join: (agent: RemoteAgent) => void
}) {
  const info = readCard(row)
  const [now, tick] = useState(Date.now)
  const live = info?.kind === 'agent'
  useEffect(() => {
    if (!live || ended) return
    const timer = setInterval(() => tick(Date.now()), 5000)
    return () => clearInterval(timer)
  }, [live, ended])
  if (!info) return <MessageText text={row.text} />
  const mine = me === row.author.id
  if (info.kind === 'question' || info.kind === 'answer' || info.kind === 'end')
    return (
      <>
        <strong className="modelLabel">
          <Bot />
          {info.kind === 'answer'
            ? 'Shared AI reply'
            : info.kind === 'question'
              ? 'Question for shared AI'
              : 'Access closed'}
        </strong>
        <MessageText text={row.text} />
      </>
    )
  if (info.kind === 'agent') {
    const expired = ended || now >= info.until || info.id !== row.clientId
    return (
      <div className="modelBubble">
        <strong className="modelLabel">
          <Radio />
          Shared AI agent
        </strong>
        <div className="agentTitle">
          <AIPortrait picture={info.picture} />
          <b>{info.name}</b>
        </div>
        <small>
          {info.provider} · {info.model}
        </small>
        {expired ? (
          <small>Access ended</small>
        ) : (
          <>
            <small>
              {info.limit} questions · Ends{' '}
              {new Date(info.until).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </small>
            {!mine && (
              <>
                <small>
                  Runs on {peer.name}’s connection. No setup required.
                </small>
                <button onClick={() => join({ ...info, peer })}>
                  <Bot />
                  Open agent chat
                </button>
              </>
            )}
          </>
        )}
      </div>
    )
  }
  return (
    <div className="modelBubble">
      <strong className="modelLabel">
        <Bot />
        {info.kind === 'setup' ? 'AI setup' : 'Live AI'} · {info.provider}
      </strong>
      <b>{info.model}</b>
      {info.kind === 'live' ? (
        <small>Access ended</small>
      ) : (
        !mine && (
          <button
            onClick={() =>
              install({ provider: info.provider, model: info.model })
            }
          >
            Review setup
          </button>
        )
      )}
    </div>
  )
}
