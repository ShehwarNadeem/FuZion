'use client'
import { Actions, Media, StudioEditor, useAttachment } from './ai-tools'
import { SearchFailure } from '@/lib/ai-tools'
import { createArt } from '@/lib/ai-art'
import { emptyStudio, type Studio } from '@/lib/assistant'
import { MessageText } from './message-text'

import { useRef, useState, useEffect, useMemo, useCallback } from 'react'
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
  Share2,
  TrendingUp,
} from 'lucide-react'
import {
  compact,
  providerFor,
  type Link,
  type Connection,
  type Preset,
  localAdapter,
  newProfile,
  portraits,
  readProfile,
  type Profile,
  type Turn,
} from '@/lib/assistant'
import { assistantVault } from '@/lib/private-chat'
import { askModel } from '@/lib/ai-request'
import { AIPortrait } from './ai-portrait'
import { useChatKeyboard } from './use-chat-keyboard'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from './ui/dialog'
import { sound } from '@/lib/sound'

export function useAssistant(id: string, notify: (message: string) => void) {
  const [link, setLink] = useState<Link | null>(null)
  const [ready, setReady] = useState(false)
  const [trends, setTrends] = useState(false)
  const [preset, setPreset] = useState<Preset | null>(null)
  const [offline, setOffline] = useState(false)
  const [saving, setSaving] = useState(false)
  const active = useRef<string>()
  const request = useRef<AbortController>()
  const storage = 'fuzion-link-' + id
  const cache = 'fuzion-assistant:' + id
  const [profile, setProfile] = useState<Profile | null>(null)
  const [connection, setConnection] = useState<Connection | null>(null)
  const [history, setHistory] = useState<Turn[]>([])
  const input = useAttachment()
  const [studio, setStudio] = useState<Studio>(emptyStudio)
  const [draft, type] = useState('')
  const [error, warn] = useState('')
  const [found, setFound] = useState<Turn>()
  const [partial, preview] = useState('')
  const [busy, wait] = useState(false)
  const reset = input.reset
  const clear = useCallback(() => {
    request.current?.abort()
    request.current = undefined
    preview('')
    wait(false)
    reset()
    setFound(undefined)
    setHistory([])
    type('')
    warn('')
  }, [reset])
  useEffect(() => {
    let alive = true
    let epoch = 0
    async function restore() {
      const seq = ++epoch
      const prior = active.current
      let row: Link | null = null
      try {
        const response = await fetch('/api/assistant', { cache: 'no-store' })
        if (!response.ok && ![401, 403].includes(response.status)) throw Error()
        const remote = response.ok ? await response.json() : null
        if (!response.ok || (remote && remote.profileId !== id)) {
          if (!alive || seq !== epoch || prior !== active.current) return
          active.current = undefined
          clear()
          setLink(null)
          setProfile(null)
          setConnection(null)
          setReady(false)
          notify('Sign in again to restore your AI chat.')
          return
        }
        if (remote)
          row = {
            version: remote.version,
            provider: remote.provider,
            model: remote.model,
            name: remote.name,
            picture: remote.picture,
          }
      } catch {
        if (prior) return
        try {
          row = JSON.parse(localStorage.getItem(storage) || 'null')
        } catch {}
      }
      if (!alive || seq !== epoch || prior !== active.current) return
      if (row && row.version === prior) {
        const { name, picture } = row
        setProfile((old) =>
          old && (old.name !== name || old.picture !== picture)
            ? { ...old, name, picture }
            : old,
        )
        setLink((old) =>
          old && old.name === name && old.picture === picture ? old : row,
        )
        setReady(true)
        return
      }
      let saved
      try {
        if (row) saved = await assistantVault(id, row.version)
        if (!alive || seq !== epoch || prior !== active.current) return
        if (row) localStorage.setItem(storage, JSON.stringify(row))
        else {
          localStorage.removeItem(storage)
          localStorage.removeItem(cache)
        }
      } catch {
        notify('Device storage unavailable. Reconnect this device to use AI.')
      }
      if (!alive || seq !== epoch || prior !== active.current) return
      active.current = row?.version
      setLink(row)
      if (prior) clear()
      setStudio(saved?.studio || emptyStudio)
      reset()
      setConnection(saved?.connection || null)
      setHistory(saved?.history || [])
      const profile = readProfile(saved?.profile)
      setProfile(
        row
          ? {
              ...(profile || newProfile()),
              name: row.name,
              picture: row.picture,
            }
          : null,
      )
      setReady(true)
    }
    void restore()
    const refresh = () => {
      void restore()
    }
    const update = (e: StorageEvent) => {
      if (e.key === storage) refresh()
    }
    window.addEventListener('focus', refresh)
    window.addEventListener('storage', update)
    return () => {
      alive = false
      request.current?.abort()
      request.current = undefined
      window.removeEventListener('focus', refresh)
      window.removeEventListener('storage', update)
    }
  }, [id, storage, cache, notify, clear, reset])
  useEffect(() => {
    if (!link || !connection || !profile || active.current !== link.version)
      return
    let alive = true
    void assistantVault(id, link.version, {
      connection,
      profile,
      history,
      studio,
    })
      .then(() => {
        if (alive) setOffline(false)
      })
      .catch(() => {
        if (alive) setOffline(true)
      })
    return () => {
      alive = false
    }
  }, [id, link, connection, profile, history, studio])
  async function change(
    op: 'link' | 'reconnect' | 'profile' | 'disconnect',
    data: Link,
  ) {
    const response = await fetch('/api/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ op, data, profileId: id }),
      keepalive: true,
    })
    if (!response.ok) throw Error('Account sync failed')
  }
  function save(value: Profile) {
    setProfile(value)
    if (!link) return
    const next = { ...link, name: value.name, picture: value.picture }
    setLink(next)
    void change('profile', next).catch(() =>
      notify('AI profile saved on this device only.'),
    )
  }
  async function disconnect() {
    if (!link || saving) return
    setSaving(true)
    try {
      await change('disconnect', link)
      active.current = undefined
      clear()
      setConnection(null)
      setProfile(null)
      setLink(null)
      setStudio(emptyStudio)
      setPreset(null)
      setOffline(false)
      localStorage.removeItem(storage)
      localStorage.removeItem(cache)
      localStorage.removeItem('fuzion-ai-profile-' + id)
    } catch {
      notify('Could not unlink your AI. Check your connection and retry.')
    } finally {
      setSaving(false)
    }
  }
  async function connect(value: Connection) {
    if (!ready || saving) return false
    let previous = profile
    try {
      previous ??= readProfile(
        JSON.parse(localStorage.getItem('fuzion-ai-profile-' + id) || 'null'),
      )
    } catch {}
    const person = previous || newProfile()
    const provider = providerFor(value.url)
    if (link && (link.model !== value.model || link.provider !== provider)) {
      notify('Unlink your current AI before choosing a different model.')
      return false
    }
    const version = link?.version ?? crypto.randomUUID()
    const data = {
      version,
      provider,
      model: value.model,
      name: person.name,
      picture: person.picture,
    }
    setSaving(true)
    try {
      await change(link ? 'reconnect' : 'link', data)
      active.current = version
      clear()
      setPreset(null)
      setProfile(person)
      setLink(data)
      setConnection(value)
      try {
        localStorage.setItem(storage, JSON.stringify(data))
      } catch {
        setOffline(true)
      }
      return true
    } catch {
      notify('Could not link your AI to this account. Please retry.')
      return false
    } finally {
      setSaving(false)
    }
  }
  async function send() {
    if (!input.ready(draft) || request.current || !profile || !connection)
      return
    const { url } = connection
    const messages: Turn[] = [...history, input.prepare(draft)]
    const controller = new AbortController()
    request.current = controller
    const timeout = setTimeout(
      () => controller.abort(),
      input.data.draw ? 180000 : 90000,
    )
    wait(true)
    preview('')
    sound('send')
    warn('')
    try {
      if (input.web) {
        const results = await input.search(draft, controller.signal)
        if (request.current !== controller) return
        messages[messages.length - 1] = results
        setFound(results)
      }
      const reply = input.data.draw
        ? await createArt(
            connection,
            profile,
            studio,
            draft.trim(),
            controller.signal,
          )
        : await askModel(
            connection,
            profile,
            messages,
            controller.signal,
            trends,
            (chunk) => {
              if (request.current === controller) preview(chunk)
            },
            studio.library,
          )
      if (request.current !== controller) return
      sound('reply')
      setHistory([...messages, reply])
      input.reset()
      type('')
    } catch (e) {
      if (request.current !== controller) return
      const status =
        e instanceof Error && /^\d{3}$/.test(e.message) ? e.message : ''
      warn(
        controller.signal.aborted
          ? 'Request stopped.'
          : e instanceof SearchFailure
            ? e.message
            : input.data.draw && status === '429'
              ? 'Image engine is busy. Wait for the current render to finish.'
              : input.data.draw &&
                  url === localAdapter &&
                  !studio.imageUrl &&
                  status !== '401'
                ? 'Local image engine unavailable. Check the updated FuZion adapter and SD-Turbo installation.'
                : status === '401' && url === localAdapter
                  ? 'The local adapter needs its own key. Disconnect and use the FuZion adapter key for port 1235.'
                  : status
                    ? 'Provider returned ' +
                      status +
                      '. Check your model, API key and quota.'
                    : input.data.draw
                      ? 'Image engine unavailable. Check the local FuZion adapter or set an image endpoint in AI tools.'
                      : input.data.image
                        ? 'Photo request failed. Check that the model and endpoint support vision.'
                        : 'Could not reach the model. Check the endpoint and browser access (CORS).',
      )
    } finally {
      clearTimeout(timeout)
      if (request.current === controller) {
        request.current = undefined
        setFound(undefined)
        preview('')
        wait(false)
      }
    }
  }
  return {
    studio,
    setStudio,
    input,
    link,
    ready,
    saving,
    preset,
    setPreset,
    offline,
    trends,
    setTrends,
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
    partial,
    found,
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
  Quick:
    'Lead with the answer in one sentence. Add only essential steps. If I ask for code, show the smallest working example.',
  Duo: 'Be my upbeat gaming duo. Give short tactical calls, one clear plan, and an occasional playful line. Never invent game stats.',
  Reviewer:
    'Think like a senior engineer. Show the most important issue first, a concrete fix, and how to test it.',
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
  share,
}: {
  share: () => void
  ai: Assistant
  back: () => void
}) {
  const { profile, connection, busy, history } = ai
  const [tools, openTools] = useState(false)
  const [edit, setEdit] = useState(false)
  const feed = useRef<HTMLDivElement>(null)
  const pinned = useRef(true)
  useChatKeyboard(feed, pinned)
  const compacted = useMemo(
    () => compact([...history, { role: 'user', content: '' }]).omitted > 0,
    [history],
  )
  useEffect(() => {
    if (feed.current && (pinned.current || (busy && !ai.partial)))
      feed.current.scrollTop = feed.current.scrollHeight
  }, [history, busy, ai.partial])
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
        <span>
          {connection.model} · {new URL(connection.url).origin}
        </span>
        <button onClick={share}>
          <Share2 />
          Share AI
        </button>
      </div>
      {ai.offline && (
        <small role="alert">
          Storage full or unavailable. Changes may not survive a reload.
        </small>
      )}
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
              Ask about FuZion, code or current trends. Your profile and
              messages go to this provider. Your key and AI history are saved on
              this device.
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
            <Media turn={turn} />
            <MessageText text={turn.content} />
            {turn.sources && (
              <details className="aiSources">
                <summary>
                  {turn.sources.length
                    ? turn.sources.length + ' trend sources'
                    : 'Live trends unavailable'}
                </summary>
                {turn.sources.map((s, i) => (
                  <a key={i} href={s.url} target="_blank" rel="noreferrer">
                    [{i + 1}] {s.source} · {s.title}
                  </a>
                ))}
              </details>
            )}
          </article>
        ))}
        {busy && (
          <>
            <article className="mine">
              <strong>You</strong>
              <Media turn={ai.found || ai.input.data} />
              <MessageText text={ai.draft} />
            </article>
            {ai.input.web && !ai.found ? (
              <article role="status">
                <strong>{profile.name}</strong>
                <p>Searching public sources…</p>
              </article>
            ) : ai.input.data.draw ? (
              <article role="status">
                <strong>{profile.name}</strong>
                <p>Creating your image…</p>
              </article>
            ) : ai.partial ? (
              <article>
                <strong>{profile.name}</strong>
                <MessageText text={ai.partial} />
              </article>
            ) : (
              <article className="typingBubble" aria-label="AI is typing">
                <strong>{profile.name}</strong>
                <p>
                  <i />
                  <i />
                  <i />
                </p>
              </article>
            )}
          </>
        )}
      </div>
      {ai.error && (
        <div role="alert" className="aiError">
          {ai.error}
        </div>
      )}
      {compacted && (
        <small className="contextHint">
          Older turns compacted for the model · Full history on this device
        </small>
      )}
      <Actions input={ai.input} disabled={busy} tools={() => openTools(true)} />
      {tools && (
        <StudioEditor
          studio={ai.studio}
          save={ai.setStudio}
          close={() => openTools(false)}
          attach={ai.input.reset}
        />
      )}
      <form
        className="compose assistantCompose"
        onSubmit={(e) => {
          e.preventDefault()
          void ai.send()
        }}
      >
        <button
          type="button"
          aria-label="Include trends"
          title="Include trends from Hacker News, Steam and Wikipedia"
          aria-pressed={ai.trends}
          onClick={() => ai.setTrends(!ai.trends)}
        >
          <TrendingUp />
          {ai.trends ? 'On' : ''}
        </button>
        <textarea
          maxLength={ai.input.web ? 220 : 8000}
          aria-label="AI message"
          rows={2}
          placeholder={
            ai.input.web
              ? 'Search news, facts and images…'
              : ai.input.data.draw
                ? 'Describe an image…'
                : 'Message ' + profile.name
          }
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
            disabled={!ai.input.ready(ai.draft)}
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
