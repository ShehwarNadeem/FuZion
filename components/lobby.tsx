'use client'

import { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  Code2,
  Blocks,
  Terminal,
  Check,
  ChevronRight,
  Copy,
  Gamepad2,
  Hash,
  Headphones,
  MessageCircle,
  Orbit,
  Search,
  Compass,
  UserPlus,
  Users,
  Zap,
  Plus,
  Timer,
} from 'lucide-react'
import Image from 'next/image'
import { api, Person, Thread, Snapshot } from '@/lib/social'
import { sound } from '@/lib/sound'
import { Companion, Scenery } from './scenery'
import { groupChats } from '@/lib/chat-groups'
import { ChatMenu, GroupHeading, type Organization } from './chat-groups'
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from './ui/dialog'

export function Avatar({ p }: { p: Person }) {
  return (
    <span className="portrait">
      {p.imageUrl ? (
        <Image src={p.imageUrl} unoptimized width={44} height={44} alt="" />
      ) : (
        p.name.slice(0, 2).toUpperCase()
      )}
    </span>
  )
}
export function presence(t: Thread) {
  if (!t.seenAt) return ''
  const last = new Date(t.seenAt)
  return Date.now() - last.getTime() < 75000
    ? 'Online'
    : 'Last seen ' +
        last.toLocaleString([], {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
}
export function summary(t: Thread) {
  return t.community
    ? t.members === 1
      ? '1 member'
      : (t.members || 0) + ' members'
    : [presence(t), t.activity].filter(Boolean).join(' · ') || 'Direct message'
}
export function ThreadLabel({ item }: { item: Thread }) {
  return (
    <>
      <span className={presence(item) === 'Online' ? 'availableNow' : ''}>
        <Avatar p={item} />
      </span>
      <span className="playerLabel">
        <strong>{item.name}</strong>
        <small>
          {item.activity && <Gamepad2 size={14} />}
          {item.activity || item.preview || summary(item)}
        </small>
      </span>
    </>
  )
}

type LobbyProps = {
  aiEntry: React.ReactNode
  warm: (t: Thread) => void
  discover: () => void
  dev: boolean
  integrations: () => void
  data: Snapshot
  me: Person
  groups: boolean
  pick: (t: Thread) => void
  add: () => void
  join: () => void
  edit: () => void
  requests: () => void
  copy: () => void
  organization: Organization
}
export function Lobby({
  aiEntry,
  warm,
  discover,
  dev,
  integrations,
  data,
  me,
  groups,
  pick,
  add,
  join,
  edit,
  requests,
  copy,
  organization,
}: LobbyProps) {
  const [view, selectView] = useState('Recent')
  const scenes = ['Moonrise', 'Neon highway', 'Cherry dusk']
  const [scene, setScene] = useState(0)
  const sceneKey = 'fuzion-scene-' + me.id
  useEffect(() => {
    try {
      const index = Number(localStorage.getItem(sceneKey))
      if (index === 1 || index === 2) setScene(index)
    } catch {}
  }, [sceneKey])
  const active = data.friends.filter((t) => t.activity)
  const recent = [...data.friends, ...data.communities]
    .filter((t) => t.latest)
    .sort((a, b) => b.latest! - a.latest!)
  const marked = [...data.friends, ...data.communities].filter(
    (t) =>
      organization.prefs.stars.includes(t.id) ||
      organization.prefs.pins.includes(t.id),
  )
  const overview = Array.from(
    new Set([...marked, ...(recent.length ? recent : data.friends)]),
  )
  const rooms = groups
    ? data.communities
    : view === 'Active'
      ? active
      : view === 'Friends'
        ? data.friends
        : overview
  const title = groups
    ? 'Your communities'
    : view === 'Active'
      ? dev
        ? 'Friend activity'
        : 'Squad activity'
      : view === 'Friends' || !recent.length
        ? 'Your friends'
        : 'Recent chats'
  return (
    <div className="lobby">
      <div className="horizon">
        {!dev && scene !== 0 && <Scenery city={scene === 1} />}
        {dev && <Companion />}
        <div className="heroCopy">
          <div className="eyebrow">
            <span className="pulse" />
            {dev ? (
              <>
                <Terminal /> Workspace
              </>
            ) : groups ? (
              'Community hub'
            ) : (
              'Player lobby'
            )}
          </div>
          <h1>
            {groups ? (
              dev ? (
                'Communities'
              ) : (
                'Squad up.'
              )
            ) : (
              <>
                {dev ? 'Welcome,' : 'Hey, '}{' '}
                <span>{me.name.split(' ')[0]}</span>
              </>
            )}
          </h1>
          <p>
            {groups
              ? dev
                ? 'Bring your team together.'
                : 'Create a home for your squad or join with an invite code.'
              : data.activity ||
                (dev
                  ? 'Share what you’re working on.'
                  : 'What are you playing today?')}
          </p>
          <div className="heroButtons">
            <button className="primary" onClick={groups ? add : edit}>
              {groups ? <Plus /> : dev ? <Code2 /> : <Gamepad2 />}
              {groups
                ? 'Create community'
                : dev
                  ? data.activity
                    ? 'Edit status'
                    : 'Set status'
                  : data.activity
                    ? 'Edit activity'
                    : 'Set activity'}
            </button>
            {dev && (
              <button onClick={integrations}>
                <Blocks />
                Integrations
              </button>
            )}
          </div>
        </div>
        {!dev && (
          <div className="scenePicker" role="group" aria-label="Gamer artwork">
            {scenes.map((name, i) => (
              <button
                key={name}
                title={name}
                aria-label={name}
                aria-pressed={i === scene}
                onClick={() => {
                  setScene(i)
                  sound('switch')
                  try {
                    localStorage.setItem(sceneKey, String(i))
                  } catch {}
                }}
              >
                <span />
              </button>
            ))}
          </div>
        )}
        {!dev && (
          <div className="stardust" aria-hidden>
            <i />
            <i />
            <i />
            <i />
            <i />
          </div>
        )}
      </div>
      <div className="quickActions">
        <button onClick={groups ? join : add}>
          <i>
            <UserPlus />
          </i>
          <span>{groups ? 'Join with code' : 'Add friend'}</span>
          <ArrowUpRight />
        </button>
        <button onClick={groups ? add : requests}>
          <i>{groups ? <Orbit /> : <Users />}</i>
          <span>
            {groups ? 'New community' : 'Requests'}
            {!groups && !!data.incoming.length && ' · ' + data.incoming.length}
          </span>
          <ArrowUpRight />
        </button>
        {groups || dev ? (
          <button onClick={discover}>
            <i>
              <Compass />
            </i>
            <span>Discover</span>
            <ArrowUpRight />
          </button>
        ) : (
          <button onClick={copy}>
            <i>
              <Copy />
            </i>
            <span>{me.username ? 'Copy username' : 'Copy my ID'}</span>
            <ArrowUpRight />
          </button>
        )}
      </div>
      {view === 'Recent' && aiEntry}
      <section className="activityList">
        <div className="listHead">
          <h3>
            {groups ? (
              <Orbit />
            ) : view === 'Active' ? (
              <Zap />
            ) : (
              <MessageCircle />
            )}
            {title}
          </h3>
          {!groups && (
            <div className="filterChats">
              {['Recent', 'Friends', 'Active'].map((v) => (
                <button
                  key={v}
                  onClick={() => selectView(v)}
                  aria-pressed={v === view}
                >
                  {v}
                </button>
              ))}
            </div>
          )}
        </div>
        {!groups && view === 'Active' && !active.length ? (
          <p className="quiet">No friends are sharing an activity right now.</p>
        ) : rooms.length ? (
          <div className="chatGroups">
            {groupChats(rooms, dev, organization.prefs).map(({ name, rows }) =>
              rows.length > 0 ||
              (name === (dev ? 'Coder' : 'Gamer') &&
                rooms.some((t) => !organization.prefs.stars.includes(t.id))) ? (
                <section key={name}>
                  <GroupHeading name={name} count={rows.length} />
                  {!rows.length && (
                    <p className="emptyCategory">
                      Use a chat’s ··· menu to move it here.
                    </p>
                  )}
                  <div className="lobbyGrid">
                    {rows.map((t) => (
                      <div className="organizedRow" key={t.id}>
                        <button
                          key={t.id}
                          onPointerEnter={() => warm(t)}
                          onPointerDown={() => warm(t)}
                          onFocus={() => warm(t)}
                          onClick={() => pick(t)}
                        >
                          <ThreadLabel item={t} />

                          {t.community && <Hash />}
                        </button>
                        <ChatMenu item={t} organization={organization} />
                      </div>
                    ))}
                  </div>
                </section>
              ) : null,
            )}
          </div>
        ) : (
          <div className="zeroState">
            <Headphones />
            <div>
              <strong>
                {groups ? 'No communities yet' : 'Ready for your first chat?'}
              </strong>
              <p>
                {groups
                  ? 'Join a group with a code from a friend.'
                  : 'Add friends by username, like @nova.'}
              </p>
            </div>
            <button onClick={groups ? join : add}>
              {groups ? 'Join community' : 'Add friend'}
              <ChevronRight />
            </button>
          </div>
        )}
      </section>
    </div>
  )
}

const modes = [
  'Playing',
  'Looking for squad',
  'Available for voice',
  'Taking a break',
]
export function ActivityEditor({
  dev,
  data,
  close,
  sync,
}: {
  dev: boolean
  data: Snapshot
  close: () => void
  sync: () => Promise<void>
}) {
  const [prev, ...parts] = data.activity?.split(' · ') || []
  const game = parts.join(' · ')
  const choices = dev
    ? ['Coding', 'Pairing', 'In review', 'Taking a break']
    : modes
  const [mode, choose] = useState(choices.includes(prev) ? prev : choices[0])
  const [title, type] = useState(game)
  const [hours, setHours] = useState(4)
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  async function save(clear = false) {
    wait(true)
    try {
      await api('activity', {
        text: clear ? '' : [mode, title.trim()].filter(Boolean).join(' · '),
        duration: hours,
      })
      await sync()
      sound('on')
      close()
    } catch {
      warn('Could not save your activity. Please retry.')
    } finally {
      wait(false)
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) close()
      }}
    >
      <DialogContent className="fz modal activityEditor">
        <DialogTitle>{dev ? 'Work status' : 'Game activity'}</DialogTitle>
        <DialogDescription>
          Only your friends can see this. Clear it anytime.
        </DialogDescription>
        <div className="modes">
          {choices.map((m, i) => (
            <button key={m} aria-pressed={mode === m} onClick={() => choose(m)}>
              {
                [
                  dev ? <Code2 key="c" /> : <Gamepad2 key="g" />,
                  <Users key="u" />,
                  <Headphones key="h" />,
                  <Timer key="t" />,
                ][i]
              }
              {m}
              {mode === m && <Check />}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <label>
            {dev ? 'Project' : 'Game'} or note (optional)
            <input
              maxLength={32}
              value={title}
              placeholder={
                dev ? 'What are you building?' : 'What are you playing?'
              }
              onChange={(e) => type(e.target.value)}
            />
          </label>
          <fieldset>
            <legend>Clear after</legend>
            <div className="duration">
              {[1, 4, 12].map((n) => (
                <button
                  type="button"
                  aria-pressed={n === hours}
                  key={n}
                  onClick={() => setHours(n)}
                >
                  {n}h
                </button>
              ))}
            </div>
          </fieldset>
          {data.activityUntil && (
            <small>
              Current activity expires at{' '}
              {new Date(data.activityUntil).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </small>
          )}
          {error && <p role="alert">{error}</p>}
          <button disabled={busy} className="primary">
            Save activity
          </button>
          {data.activity && (
            <button type="button" disabled={busy} onClick={() => save(true)}>
              Clear activity
            </button>
          )}
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function Switcher({
  items,
  pick,
  close,
}: {
  items: Thread[]
  pick: (t: Thread) => void
  close: () => void
}) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const matches = items.filter((t) =>
    [t.name, t.activity, t.id === 'ai-chat' ? 'AI Chat' : '']
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  )
  const current = Math.min(index, matches.length - 1)
  useEffect(() => {
    document
      .getElementById('result-' + current)
      ?.scrollIntoView?.({ block: 'nearest' })
  }, [current])
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) close()
      }}
    >
      <DialogContent className="fz modal switcher">
        <DialogTitle>Jump to a chat</DialogTitle>
        <label className="jumpInput">
          <Search size={18} />
          <input
            autoFocus
            aria-label="Find a chat"
            aria-controls="results"
            aria-activedescendant={
              current >= 0 ? 'result-' + current : undefined
            }
            placeholder="Friend, community or game"
            value={query}
            onChange={(e) => {
              setIndex(0)
              setQuery(e.target.value)
            }}
            onKeyDown={(e) => {
              if (!matches.length) return
              if (e.key === 'Enter') pick(matches[current])
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                setIndex(
                  (current +
                    (e.key === 'ArrowDown' ? 1 : -1) +
                    matches.length) %
                    matches.length,
                )
              }
            }}
          />
        </label>
        <div id="results">
          {matches.map((t, i) => (
            <button
              id={'result-' + i}
              key={t.id}
              className="row"
              aria-current={i === current}
              onClick={() => pick(t)}
            >
              <ThreadLabel item={t} />
              <ChevronRight />
            </button>
          ))}
          {!matches.length && (
            <p>
              {items.length
                ? 'No matching conversations.'
                : 'Add a friend or join a community to get started.'}
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
