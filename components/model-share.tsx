'use client'
import { useEffect, useState, useRef } from 'react'
import { z } from 'zod'
import { Bot, Radio, Send, Share2, Unplug } from 'lucide-react'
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
} from '@/lib/assistant'
import { askModel } from '@/lib/ai-request'
import { api, type Thread, type ChatMessage } from '@/lib/social'
import { encrypt, readable } from '@/lib/private-chat'

const base = z.object({
  provider: z.string().refine((s) => s === 'Custom' || Boolean(providerURL(s))),
  model: z.string().refine(safeModel),
})
const card = z.discriminatedUnion('kind', [
  base.extend({ kind: z.literal('setup') }),
  base.extend({ kind: z.literal('live'), until: z.number().int() }),
  z.object({ kind: z.literal('question'), grant: z.string().uuid() }),
  z.object({ kind: z.literal('answer'), grant: z.string().uuid() }),
  z.object({ kind: z.literal('end'), grant: z.string().uuid() }),
])
type Card = z.infer<typeof card>
type Notify = (s: string) => void
type Grant = {
  id: string
  peer: Thread
  until: number
  cursor: number
  connection: Connection
}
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
  clientId = crypto.randomUUID(),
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
  connection: Connection | null,
  friends: Thread[],
  notify: Notify,
) {
  const [grant, setGrant] = useState<Grant | null>(null)
  const [remaining, count] = useState(5)
  const [sharing, show] = useState(false)
  const active = useRef<Grant | null>(null)
  const pending = useRef<AbortController>()
  const friend = friends.find((t) => t.id === grant?.peer.id)
  function stop() {
    const current = active.current
    active.current = null
    pending.current?.abort()
    setGrant(null)
    if (current)
      void post(
        me,
        current.peer,
        { kind: 'end', grant: current.id },
        'Live AI sharing ended.',
      ).catch(() => {})
  }
  async function share(peer: Thread, live: boolean) {
    if (
      !connection ||
      !friends.some((t) => t.id === peer.id) ||
      (live && active.current)
    )
      throw Error()
    const details = {
      model: connection.model,
      provider: providerFor(connection.url),
    }
    const until = Date.now() + 900000,
      id = crypto.randomUUID()
    const saved = await post(
      me,
      peer,
      live
        ? { ...details, kind: 'live', until }
        : { ...details, kind: 'setup' },
      (live ? 'Live AI invite · ' : 'AI setup · ') + details.model,
      id,
    )
    if (live) {
      const activeGrant = { peer, id, until, connection, cursor: saved.id }
      active.current = activeGrant
      setGrant(activeGrant)
      count(5)
    }
    notify('Sent to ' + peer.name)
    show(false)
  }
  useEffect(
    () => () => {
      pending.current?.abort()
      active.current = null
    },
    [],
  )
  useEffect(() => {
    if (grant && (!friend || grant.connection !== connection)) stop()
    // Never transfer access to a replacement connection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!friend, grant, connection])
  const latest = useRef(0)
  latest.current = friend?.latest || 0
  useEffect(() => {
    if (!grant) return
    const { id, peer, until, connection } = grant
    let cursor = grant.cursor,
      used = 0,
      working = false
    const turns: Turn[] = []
    const valid = () => active.current === grant && Date.now() < until
    async function check() {
      if (!valid()) {
        if (active.current === grant) stop()
        return
      }
      if (working || cursor >= latest.current) return
      working = true
      try {
        const messages = await api<ChatMessage[]>('updates', {
          peer: peer.id,
          after: cursor,
        })
        for (const m of messages) {
          if (!valid()) return
          cursor = m.id
          if (m.author.id !== peer.id) continue
          const clear = await readable(me, peer, m)
          const tag = readCard(clear)
          if (
            tag?.kind !== 'question' ||
            tag.grant !== id ||
            !clear.text.trim() ||
            clear.text.length > 1200 ||
            !valid() ||
            used >= 5
          )
            continue
          count(5 - ++used)
          const abort = new AbortController()
          pending.current = abort
          const deadline = setTimeout(() => abort.abort(), 90000)
          const turn: Turn = { role: 'user', content: clear.text }
          let reply =
            'The shared model could not respond. Ask your friend to check the connection.'
          try {
            const result = await askModel(
              connection,
              {
                name: 'FuZion AI',
                picture: 0,
                personality:
                  'Answer clearly and briefly. Keep answers under 1800 characters.',
              },
              [...turns, turn],
              abort.signal,
            )
            reply =
              result.content.length > 1950
                ? result.content.slice(0, 1950) + '…'
                : result.content
            turns.push(turn, { role: 'assistant', content: reply })
          } catch {
          } finally {
            clearTimeout(deadline)
          }
          if (!valid()) return
          try {
            await post(me, peer, { kind: 'answer', grant: id }, reply)
          } finally {
            if (used >= 5 && valid()) stop()
          }
        }
      } catch {
        if (valid()) notify('Live sharing interrupted. Check your connection.')
      } finally {
        working = false
      }
    }
    const timer = setInterval(check, 1100)
    return () => clearInterval(timer)
    // The session intentionally captures only its original grant and its own context.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grant, me, notify])
  return { sharing, show, grant, remaining, share, stop }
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
  const [live, setLive] = useState(false)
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
      <DialogContent className="fz modal modelShare">
        <DialogTitle>Share your model</DialogTitle>
        <DialogDescription>
          {providerFor(connection.url)} · {connection.model}
        </DialogDescription>
        <label>
          Share with
          <select
            value={selected}
            onChange={(e) => {
              pick(e.target.value)
              approve(false)
            }}
          >
            <option value="">
              {friends.length ? 'Choose a friend' : 'Add a friend first'}
            </option>
            {friends.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name} · {f.id.slice(0, 6)}
              </option>
            ))}
          </select>
        </label>
        <button
          aria-pressed={!live}
          onClick={() => {
            setLive(false)
            approve(false)
          }}
        >
          <Share2 />
          Send setup
        </button>
        <button
          aria-pressed={live}
          disabled={!!sharing.grant}
          onClick={() => setLive(true)}
        >
          <Radio />
          Offer live access
        </button>
        {live ? (
          <>
            <p>
              Keep this tab open. Up to five questions in 15 minutes will use
              this PC or your provider quota. Both of you can read questions and
              replies in the DM. Stop anytime. Only share models without access
              to private files or privileged tools.
            </p>
            <label>
              <input
                type="checkbox"
                checked={confirmed}
                disabled={!peer}
                onChange={(e) => approve(e.target.checked)}
              />{' '}
              Allow {peer?.name || 'this friend'} to use my model and quota.
            </label>
          </>
        ) : (
          <p>
            Only the provider name and model ID are shared. Your friend supplies
            their own API key or local model. Custom endpoints stay private.
          </p>
        )}
        <small>
          Your key, personality and private AI history stay separate.
        </small>
        {error && <small role="alert">{error}</small>}
        <button
          className="primary"
          disabled={!peer || busy || (live && !confirmed)}
          onClick={async () => {
            if (!peer) return
            wait(true)
            try {
              await sharing.share(peer, live)
            } catch {
              warn(
                'Could not send. Both accounts need to open FuZion at least once on a registered device.',
              )
            } finally {
              wait(false)
            }
          }}
        >
          {busy ? 'Sending…' : live ? 'Start live access' : 'Send setup card'}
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
}: {
  row: ChatMessage
  me: string
  peer: Thread
  ended: boolean
  install: (p: Preset) => void
}) {
  const info = readCard(row)
  const [question, type] = useState('')
  const [busy, wait] = useState(false)
  const [note, warn] = useState('')
  const [now, tick] = useState(Date.now)
  const live = info?.kind === 'live'
  useEffect(() => {
    if (!live || ended) return
    const timer = setInterval(() => tick(Date.now()), 5000)
    return () => clearInterval(timer)
  }, [live, ended])
  if (!info) return <p>{row.text}</p>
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
        <p>{row.text}</p>
      </>
    )
  const expired = info.kind === 'live' && (ended || now >= info.until)
  return (
    <div className="modelBubble">
      <strong className="modelLabel">
        {live ? <Radio /> : <Bot />}
        {live ? 'Live AI' : 'AI setup'} · {info.provider}
      </strong>
      <b>{info.model}</b>
      {info.kind === 'setup' ? (
        !mine && (
          <button
            onClick={() =>
              install({ provider: info.provider, model: info.model })
            }
          >
            Review setup
          </button>
        )
      ) : expired ? (
        <small>Access ended</small>
      ) : (
        <>
          <small>
            Up to 5 prompts until{' '}
            {new Date(info.until).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
            . The host must keep FuZion open.
          </small>
          {!mine && (
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                if (
                  !row.clientId ||
                  busy ||
                  !question.trim() ||
                  Date.now() >= info.until
                )
                  return
                wait(true)
                try {
                  await post(
                    me,
                    peer,
                    { kind: 'question', grant: row.clientId },
                    question.trim(),
                  )
                  type('')
                  warn('Sent. Watch this chat for the reply.')
                } catch {
                  warn('Could not send. Retry.')
                } finally {
                  wait(false)
                }
              }}
            >
              <small>
                Your friend and their model provider can read these questions.
              </small>
              <textarea
                maxLength={1200}
                value={question}
                onChange={(e) => type(e.target.value)}
                placeholder="Ask the shared AI"
                aria-label="Ask the shared AI"
              />
              <button disabled={busy || !question.trim()}>
                <Send />
                Ask AI
              </button>
              {note && <small role="status">{note}</small>}
            </form>
          )}
        </>
      )}
    </div>
  )
}
