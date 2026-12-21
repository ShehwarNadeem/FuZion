'use client'

import { useRef, useState, useEffect } from 'react'
import {
  ArrowLeft,
  Bot,
  Check,
  ChevronRight,
  Dice5,
  Pencil,
  Send,
  Square,
  Trash2,
  Unplug,
} from 'lucide-react'
import {
  buildTurns,
  localAdapter,
  newProfile,
  portraits,
  readProfile,
  type Profile,
  type Turn,
} from '@/lib/assistant'
import { AIPortrait } from './ai-portrait'
import { useChatKeyboard } from './use-chat-keyboard'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from './ui/dialog'
import { sound } from '@/lib/sound'

type Connection = { url: string; model: string; token: string }
export function useAssistant(id: string, notify: (message: string) => void) {
  const storage = 'fuzion-ai-profile-' + id
  const [profile, setProfile] = useState<Profile | null>(null)
  const [connection, setConnection] = useState<Connection | null>(null)
  const [history, setHistory] = useState<Turn[]>([])
  const [draft, type] = useState('')
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const request = useRef<AbortController>()
  useEffect(() => {
    try {
      setProfile(
        readProfile(JSON.parse(localStorage.getItem(storage) || 'null')),
      )
    } catch {
      setProfile(null)
    }
    return () => {
      request.current?.abort()
      request.current = undefined
    }
  }, [storage])
  function save(value: Profile) {
    setProfile(value)
    try {
      localStorage.setItem(storage, JSON.stringify(value))
    } catch {
      notify('AI profile changes will last for this session only.')
    }
  }
  function clear() {
    request.current?.abort()
    request.current = undefined
    wait(false)
    setHistory([])
    type('')
    warn('')
  }
  function disconnect() {
    clear()
    setConnection(null)
  }
  function connect(value: Connection) {
    clear()
    if (!profile) save(newProfile())
    setConnection(value)
  }
  async function send() {
    if (!draft.trim() || request.current || !profile || !connection) return
    const { url, model, token } = connection
    const messages: Turn[] = [
      ...history,
      { role: 'user', content: draft.trim() },
    ]
    const controller = new AbortController()
    request.current = controller
    const timeout = setTimeout(() => controller.abort(), 90000)
    wait(true)
    warn('')
    try {
      const response = await fetch(url, {
        method: 'POST',
        signal: controller.signal,
        redirect: 'error',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
        },
        body: JSON.stringify({
          model,
          messages: buildTurns(profile, messages, url),
          stream: false,
        }),
      })
      if (!response.ok) throw new Error(String(response.status))
      const content = (await response.json())?.choices?.[0]?.message?.content
      if (request.current !== controller) return
      if (typeof content !== 'string' || !content.trim()) {
        warn('No reply text. Check your model settings and retry.')
        return
      }
      setHistory([...messages, { role: 'assistant', content }])
      type('')
    } catch (e) {
      if (request.current !== controller) return
      const status =
        e instanceof Error && /^\d{3}$/.test(e.message) ? e.message : ''
      warn(
        controller.signal.aborted
          ? 'Request stopped.'
          : status === '401' && url === localAdapter
            ? 'The local adapter needs its own key. Disconnect and use the FuZion adapter key for port 1235.'
            : status
              ? 'Provider returned ' +
                status +
                '. Check your model, API key and quota.'
              : 'Could not reach the model. Check the endpoint and browser access (CORS).',
      )
    } finally {
      clearTimeout(timeout)
      if (request.current === controller) {
        request.current = undefined
        wait(false)
      }
    }
  }
  return {
    profile,
    connection,
    save,
    connect,
    disconnect,
    clear,
    history,
    draft,
    type,
    busy,
    error,
    send,
    stop: () => request.current?.abort(),
  }
}
export type Assistant = ReturnType<typeof useAssistant>

export function AIEntry({
  ai,
  onClick,
  active = false,
}: {
  ai: Assistant
  onClick: () => void
  active?: boolean
}) {
  if (!ai.profile) return null
  return (
    <button className="aiEntry" onClick={onClick} aria-current={active}>
      <AIPortrait picture={ai.profile.picture} />
      <span>
        <strong>{ai.profile.name}</strong>
        <small>
          {ai.busy ? 'Thinking…' : ai.connection?.model || 'Reconnect'}
        </small>
      </span>
      <b className="aiTag">AI Chat</b>
    </button>
  )
}

const personalities = {
  Mentor:
    'Be a patient mentor. Explain why, use small examples and check my understanding.',
  Teammate:
    'Be a collaborative coding partner. Ask about constraints and suggest practical next steps.',
  Playful:
    'Be upbeat and witty. Use playful analogies and occasional emojis, while keeping the answer useful.',
  Concise:
    'Lead with the answer. Use short, direct explanations and avoid unnecessary detail.',
}
function ProfileEditor({
  profile,
  onSave,
  close,
}: {
  profile: Profile
  onSave: (value: Profile) => void
  close: () => void
}) {
  const [draft, edit] = useState(profile)
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <DialogContent className="fz modal aiEditor">
        <DialogTitle>Customize AI Chat</DialogTitle>
        <DialogDescription>
          Choose a look and tell your AI how to respond.
        </DialogDescription>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!draft.name.trim()) return
            onSave({
              ...draft,
              name: draft.name.trim(),
              personality: draft.personality.trim(),
            })
            sound('switch')
            close()
          }}
        >
          <div className="aiName">
            <AIPortrait picture={draft.picture} />
            <label>
              Chat name
              <input
                required
                maxLength={32}
                value={draft.name}
                onChange={(e) => edit({ ...draft, name: e.target.value })}
              />
            </label>
          </div>
          <div className="aiPictureHead">
            Profile picture
            <button
              type="button"
              onClick={() =>
                edit({
                  ...draft,
                  picture:
                    (draft.picture +
                      1 +
                      Math.floor(Math.random() * (portraits.length - 1))) %
                    portraits.length,
                })
              }
            >
              <Dice5 />
              Shuffle
            </button>
          </div>
          <div className="aiChoices">
            {portraits.map((p, i) => (
              <button
                type="button"
                key={p}
                aria-pressed={i === draft.picture}
                aria-label={p}
                title={p}
                onClick={() => edit({ ...draft, picture: i })}
              >
                <AIPortrait picture={i} />
                {i === draft.picture && <Check />}
              </button>
            ))}
          </div>
          <label>
            Personality
            <textarea
              maxLength={800}
              rows={4}
              value={draft.personality}
              placeholder="What should your AI sound like?"
              onChange={(e) => edit({ ...draft, personality: e.target.value })}
            />
          </label>
          <div className="aiPresets">
            {Object.entries(personalities).map(([label, value]) => (
              <button
                key={label}
                type="button"
                aria-pressed={draft.personality === value}
                onClick={() => edit({ ...draft, personality: value })}
              >
                {label}
              </button>
            ))}
          </div>
          <small>
            Saved in this browser. Your AI’s name and personality go to the
            selected provider with each message.
          </small>
          <button className="primary" disabled={!draft.name.trim()}>
            Save profile
          </button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
export function AIConversation({
  ai,
  back,
}: {
  ai: Assistant
  back: () => void
}) {
  const { profile, connection, busy, history } = ai
  const [edit, setEdit] = useState(false)
  const feed = useRef<HTMLDivElement>(null)
  const pinned = useRef(true)
  useChatKeyboard(feed, pinned)
  useEffect(() => {
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight
  }, [history, busy])
  if (!profile || !connection) return null
  return (
    <>
      <div className="bar aiBar">
        <button onClick={back} aria-label="Back to messages">
          <ArrowLeft />
        </button>
        <button
          className="aiIdentity"
          onClick={() => setEdit(true)}
          aria-label="Edit AI profile"
        >
          <AIPortrait picture={profile.picture} />
          <strong>{profile.name}</strong>
          <b className="aiTag">AI Chat</b>
        </button>
        <button
          onClick={() => setEdit(true)}
          aria-label="Customize AI Chat"
          title="Customize AI Chat"
        >
          <Pencil />
        </button>
        <button
          aria-label="Clear chat"
          title="Clear chat"
          disabled={!history.length && !busy}
          onClick={() => {
            if (window.confirm('Clear this AI conversation?')) ai.clear()
          }}
        >
          <Trash2 />
        </button>
        <button
          aria-label="Disconnect"
          title="Disconnect and clear AI chat"
          onClick={() => {
            if (
              history.length &&
              !window.confirm(
                'Disconnect and clear the AI conversation and API key?',
              )
            )
              return
            ai.disconnect()
            back()
          }}
        >
          <Unplug />
        </button>
      </div>
      <div className="aiRoute">
        <Bot />
        {connection.model} · {new URL(connection.url).origin}
      </div>
      <div
        className="feed assistantFeed"
        ref={feed}
        role="log"
        aria-label="AI messages"
        onScroll={(e) => {
          const el = e.currentTarget
          pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90
        }}
      >
        {!history.length && !busy && (
          <div className="aiWelcome">
            <AIPortrait picture={profile.picture} />
            <h2>Chat with {profile.name}</h2>
            <p>
              Only this conversation, your AI’s name and personality are sent to
              the provider. Chat history clears when you reload, disconnect or
              leave Developer mode.
            </p>
            <button onClick={() => setEdit(true)}>
              <Pencil />
              Customize AI Chat
              <ChevronRight />
            </button>
          </div>
        )}
        {history.map((turn, i) => (
          <article className={turn.role === 'user' ? 'mine' : ''} key={i}>
            <strong>{turn.role === 'user' ? 'You' : profile.name}</strong>
            <p>{turn.content}</p>
          </article>
        ))}
        {busy && (
          <>
            <article className="mine">
              <strong>You</strong>
              <p>{ai.draft}</p>
            </article>
            <article className="typingBubble" aria-label="AI is typing">
              <strong>{profile.name}</strong>
              <p>
                <i />
                <i />
                <i />
              </p>
            </article>
          </>
        )}
      </div>
      {ai.error && (
        <div role="alert" className="aiError">
          {ai.error}
        </div>
      )}
      <form
        className="compose assistantCompose"
        onSubmit={(e) => {
          e.preventDefault()
          void ai.send()
        }}
      >
        <textarea
          aria-label="AI message"
          rows={2}
          placeholder={'Message ' + profile.name}
          value={ai.draft}
          disabled={busy}
          onChange={(e) => ai.type(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === 'Enter' &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing &&
              !matchMedia('(pointer: coarse)').matches
            ) {
              e.preventDefault()
              void ai.send()
            }
          }}
        />
        {busy ? (
          <button type="button" onClick={ai.stop} aria-label="Stop">
            <Square />
          </button>
        ) : (
          <button
            className="primary"
            disabled={!ai.draft.trim()}
            aria-label="Send"
          >
            <Send />
          </button>
        )}
      </form>
      {edit && (
        <ProfileEditor
          profile={profile}
          close={() => setEdit(false)}
          onSave={ai.save}
        />
      )}
    </>
  )
}
