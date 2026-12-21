'use client'
import { MessageText } from './message-text'
import { useUser } from '@clerk/nextjs'
import { BrandMark } from './appearance'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Trash2,
  Lock,
  Paperclip,
  Download,
  ArrowLeft,
  Check,
  ChevronRight,
  Copy,
  Gamepad2,
  Compass,
  PanelLeftClose,
  Code2,
  Blocks,
  Phone,
  Plus,
  Search,
  Send,
  Smile,
  UserPlus,
  Users,
  Video,
  X,
  Orbit,
  Inbox,
} from 'lucide-react'
import {
  api,
  topics,
  Person,
  Thread,
  Snapshot,
  ChatMessage,
  Reaction,
} from '@/lib/social'
import {
  ActivityEditor,
  Avatar,
  Lobby,
  Switcher,
  ThreadLabel,
  summary,
} from './lobby'
import { target, Reactions, MessageSearch } from './conversation'
import {
  register,
  encrypt,
  readable,
  packFile,
  download,
  verification,
} from '@/lib/private-chat'
import { useLiveChat, useInboxStream, warmChat, Stream } from './live-chat'
import { Spark, StickerTray } from './spark'
import { ProfileMenu, SessionTimer } from './workspace'
import { Discovery } from './discovery'
import { useChatKeyboard } from './use-chat-keyboard'
import { ModelBubble, readCard, ShareModel, useModelShare } from './model-share'
import { AgentEntry, AgentChat, useSharedAgents } from './agent-chat'
import type { RemoteAgent } from '@/lib/agent'
import type { Preset } from '@/lib/assistant'
import { AIConversation, AIEntry, useAssistant } from './ai-chat'
import { Integrations } from './integrations'
import { sound } from '@/lib/sound'
import { DeviceWelcome } from './permissions'
import { Call, IncomingCall, Session } from './call'
import { groupChats } from '@/lib/chat-groups'
import {
  ChatMenu,
  GroupHeading,
  useChatPrefs,
  type Organization,
} from './chat-groups'
import { Dialog, DialogContent, DialogTitle } from './ui/dialog'

type Panel = 'discover' | 'request' | 'create' | 'join' | 'requests' | 'invite'
const titles = {
  discover: 'Discover communities',
  request: 'Add friend',
  create: 'Create community',
  join: 'Join community',
  requests: 'Friend requests',
  invite: 'Invite members',
}
const empty: Snapshot = {
  friends: [],
  communities: [],
  incoming: [],
  outgoing: [],
  messages: [],
  reactions: [],
  ring: null,
}
export function Hub({ me, initial }: { me: Person; initial?: Snapshot }) {
  const { user } = useUser()
  const handle = user?.username ? '@' + user.username : me.id
  const [data, setData] = useState(initial || empty),
    [thread, select] = useState<Thread | null>(null),
    [groups, tab] = useState(false),
    [panel, open] = useState<Panel | null>(null)
  const [search, filter] = useState(''),
    [note, notify] = useState(''),
    [error, warn] = useState(''),
    [busy, wait] = useState(false),
    [session, setSession] = useState<Session | null>(null)
  const [offline, disconnect] = useState(false),
    [loaded, ready] = useState(!!initial)
  const [overlay, display] = useState<'activity' | 'jump' | null>(null)
  useEffect(() => {
    void register(me.id).catch(() =>
      notify('Device keys unavailable. Check browser storage and reload.'),
    )
    const mark = () => {
      if (!document.hidden) void api('presence').catch(() => {})
    }
    mark()
    const clock = setInterval(mark, 30000)
    document.addEventListener('visibilitychange', mark)
    return () => {
      clearInterval(clock)
      document.removeEventListener('visibilitychange', mark)
    }
  }, [me.id])
  const [dev, setDev] = useState(true)
  const [sidebar, setSidebar] = useState('normalRail')
  const [mobile, setMobile] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const ai = useAssistant(me.id, notify)
  const [aiOpen, setAiOpen] = useState(false)
  const guests = useSharedAgents(me.id, data.friends)
  const closeAgent = guests.close
  const [toolTab, setToolTab] = useState(-1)
  const [tools, setTools] = useState(false)
  const prefKey = 'fuzion-space-' + me.id
  useEffect(() => {
    const screen = matchMedia('(max-width:760px)')
    function resize() {
      setMobile(screen.matches)
      setDrawer(false)
    }
    resize()
    screen.addEventListener('change', resize)
    try {
      const returning =
        location.search.includes('spotify=return') ||
        sessionStorage.getItem('spotify-returning') === 'yes'
      sessionStorage.removeItem('spotify-returning')
      if (returning) setTools(true)
      const width = localStorage.getItem(prefKey + '-rail')
      if (width === 'hiddenRail') setSidebar(width)
    } catch {}
    return () => screen.removeEventListener('change', resize)
  }, [prefKey])
  function changeMode(value: boolean) {
    if (dev === value) return
    sound('switch')
    if (!value) {
      setToolTab(-1)
    }
    setDev(value)
    setTools(false)
    setDrawer(false)
  }
  function rail(value: string) {
    setSidebar(value)
    try {
      localStorage.setItem(prefKey + '-rail', value)
    } catch {}
  }
  function toggleRail() {
    sound('switch')
    if (mobile) {
      setTools(false)
      setDrawer(!drawer)
    } else rail(sidebar === 'hiddenRail' ? 'normalRail' : 'hiddenRail')
  }
  useEffect(() => {
    function dismiss(e: KeyboardEvent) {
      if (
        e.key === 'Escape' &&
        !document.querySelector('[role="dialog"],[role="menu"]')
      ) {
        setDrawer(false)
        setTools(false)
      }
    }
    window.addEventListener('keydown', dismiss)
    return () => window.removeEventListener('keydown', dismiss)
  }, [])
  const organization = useChatPrefs(me.id, notify)
  const firstId = useRef<number>()
  useEffect(() => {
    function jump(e: KeyboardEvent) {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'k' &&
        !session &&
        !document.querySelector('[role="dialog"]')
      ) {
        e.preventDefault()
        display('jump')
        sound('open')
      }
    }
    window.addEventListener('keydown', jump)
    return () => window.removeEventListener('keydown', jump)
  }, [session])
  const seq = useRef(0),
    first = useRef(true),
    pendingRoute = useRef<string>('')
  const active = useRef(thread),
    seen = useRef(
      new Map<string, number>(
        initial
          ? [...initial.friends, ...initial.communities].map((t) => [
              t.id,
              t.latest || 0,
            ])
          : [],
      ),
    )
  const previous = useRef<Snapshot | undefined>(initial)
  const skipStartupSync = useRef(!!initial)
  const sync = useCallback(async () => {
    if (active.current !== thread) return
    const n = ++seq.current
    try {
      const result = await api<Snapshot>('sync', {
        ...target(thread),
        summary: true,
        firstId: firstId.current,
      })
      if (seq.current !== n) return
      const prior = previous.current
      previous.current = result
      if (prior && !result.ring) {
        const last = new Map(
          [...prior.friends, ...prior.communities].map((t) => [
            t.id,
            t.latest || 0,
          ]),
        )
        if (
          result.incoming.some(
            (p) => !prior.incoming.some((old) => old.id === p.id),
          )
        )
          sound('friend')
        else if (
          [...result.friends, ...result.communities].some(
            (t) =>
              last.has(t.id) &&
              !t.latestMine &&
              (t.latest || 0) > last.get(t.id)!,
          )
        )
          sound('message')
      }
      for (const item of [...result.friends, ...result.communities]) {
        if (item.id === thread?.id || !seen.current.has(item.id))
          seen.current.set(item.id, item.latest || 0)
      }
      setData(result)
      disconnect(false)
      ready(true)
      if (first.current || pendingRoute.current) {
        const params = new URLSearchParams(
          pendingRoute.current || location.search,
        )
        pendingRoute.current = ''
        first.current = false
        const targetThread =
          result.communities.find((r) => r.id === params.get('community')) ||
          result.friends.find((r) => r.id === params.get('chat'))
        if (targetThread && targetThread.id !== thread?.id) {
          open(null)
          display(null)
          setDrawer(false)
          setTools(false)
          tab(!!targetThread.community)
          firstId.current = undefined
          closeAgent()
          setAiOpen(false)
          active.current = targetThread
          select(targetThread)
          setData({ ...result, messages: [], reactions: [] })
          filter('')
        } else if (params.has('requests')) open('requests')
        if (
          params.has('requests') ||
          params.has('community') ||
          params.has('chat')
        )
          history.replaceState(null, '', '/')
      }
    } catch {
      if (n === seq.current) disconnect(true)
    }
  }, [thread, closeAgent])
  useEffect(() => {
    let live = true,
      timer: ReturnType<typeof setTimeout>
    let generation = 0
    async function tick() {
      const cycle = ++generation
      await sync()
      if (live && cycle === generation)
        timer = setTimeout(tick, document.hidden ? 10000 : 3200)
    }
    function refresh() {
      if (!document.hidden) {
        clearTimeout(timer)
        void tick()
      }
    }
    function navigate(event: MessageEvent) {
      if (
        event.data?.type !== 'notification' ||
        typeof event.data.route !== 'string'
      )
        return
      pendingRoute.current = event.data.route
      clearTimeout(timer)
      void tick()
    }
    navigator.serviceWorker?.addEventListener('message', navigate)
    if (skipStartupSync.current && !thread && !location.search) {
      first.current = false
      timer = setTimeout(tick, 3200)
    } else void tick()
    skipStartupSync.current = false
    document.addEventListener('visibilitychange', refresh)
    return () => {
      live = false
      navigator.serviceWorker?.removeEventListener('message', navigate)
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [sync, thread])
  useEffect(() => {
    if (note) {
      const timer = setTimeout(() => notify(''), 3600)
      return () => clearTimeout(timer)
    }
  }, [note])
  function show(p: Panel | null) {
    if (p) sound('open')
    warn('')
    open(p)
  }
  function openAI() {
    switchTab(false)
    if (ai.connection) {
      setAiOpen(true)
    } else {
      setDev(true)
      setToolTab(3)
      setTools(true)
    }
  }
  function reviewPreset(preset: Preset) {
    if (ai.link) {
      notify('Disconnect your current AI before importing a different setup.')
      return
    }
    ai.setPreset(preset)
    setDev(true)
    setToolTab(3)
    setDrawer(false)
    setTools(true)
  }
  function joinAgent(agent: RemoteAgent) {
    switchTab(false)
    guests.open(agent)
  }
  function pick(t: Thread | null) {
    closeAgent()
    setAiOpen(false)
    if (t && !t.latest && !t.community && !organization.prefs.categories[t.id])
      organization.move(t.id, dev ? 'Coder' : 'Gamer')
    sound(t ? 'open' : 'close')
    display(null)
    setDrawer(false)
    if (!t || matchMedia('(max-width:1100px)').matches) setTools(false)
    firstId.current = undefined
    seq.current++
    active.current = t
    select(t)
    setData((d) => ({ ...d, messages: [], reactions: [] }))
    filter('')
    if (t) tab(!!t.community)
  }
  function switchTab(g: boolean) {
    tab(g)
    pick(null)
  }
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      notify('Copied to clipboard')
    } catch {
      window.prompt('Copy this code', value)
    }
  }
  async function submit(op: Panel, form: FormData) {
    const file = form.get('icon')
    let icon
    if (file instanceof File && file.size) {
      if (file.size > 5000000) return warn('Choose an image smaller than 5 MB.')
      try {
        const bitmap = await createImageBitmap(file)
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 112
        const size = Math.min(bitmap.width, bitmap.height)
        canvas
          .getContext('2d')!
          .drawImage(
            bitmap,
            (bitmap.width - size) / 2,
            (bitmap.height - size) / 2,
            size,
            size,
            0,
            0,
            112,
            112,
          )
        bitmap.close()
        icon = canvas.toDataURL('image/jpeg', 0.8)
      } catch {
        return warn('Choose a valid photo.')
      }
    }
    await act(op, {
      text: form.get('text'),
      icon,
      topic: form.get('topic') || undefined,
    })
  }
  async function act(op: string, params: object) {
    wait(true)
    warn('')
    try {
      const response = await api<{ id?: string }>(op, params)
      if (op === 'accept' || op === 'request') sound('send')
      if (op === 'request') {
        notify('Friend request sent')
        show(null)
      }
      if (op === 'accept') {
        notify('Friend added')
        show(null)
      }
      if (response.id) {
        const result = await api<Snapshot>('sync')
        setData(result)
        pick(result.communities.find((c) => c.id === response.id) || null)
        show(null)
      } else await sync()
    } catch (e) {
      warn((e as Error).message)
    } finally {
      wait(false)
    }
  }
  const finish = useCallback((message?: string) => {
    sound('ended')
    setSession(null)
    if (message) notify(message)
  }, [])
  const all = groupChats(
    [...data.friends, ...data.communities],
    dev,
    organization.prefs,
  ).flatMap((group) => group.rows)
  const streamTopics = all
    .map((item) => item.id)
    .sort()
    .join(':')
  const stream = useInboxStream(me.id, streamTopics, (id, message) => {
    const mine = message.author.id === me.id
    const prior = previous.current
    if (!prior) return
    const item = [...prior.friends, ...prior.communities].find(
      (t) => t.id === id,
    )
    if (!item || (item.latest || 0) >= message.id) return
    if (!mine && !prior.ring) sound('message')
    if (active.current?.id === id || mine) seen.current.set(id, message.id)
    const update = (t: Thread) =>
      t.id !== id
        ? t
        : {
            ...t,
            latest: message.id,
            latestMine: mine,
            preview: (mine ? 'You · ' : '') + 'Encrypted message',
          }
    const next = {
      ...prior,
      friends: prior.friends.map(update),
      communities: prior.communities.map(update),
    }
    previous.current = next
    setData(next)
  })
  useEffect(() => {
    const receive: Parameters<typeof stream.listeners.add>[0] = (e) => {
      if (e.event !== 'call' || e.caller === me.id || e.thread !== e.caller)
        return
      const prior = previous.current
      if (!prior || (e.phase !== 'ring' && prior.ring?.id !== e.id)) return
      seq.current++
      const ring =
        e.phase === 'ring'
          ? { id: e.id, caller: e.caller, video: e.video }
          : null
      previous.current = { ...prior, ring }
      setData((d) => ({ ...d, ring }))
    }
    stream.listeners.add(receive)
    return () => {
      stream.listeners.delete(receive)
    }
  }, [stream, me.id])
  const warmed = useRef(false)
  useEffect(() => {
    if (!loaded || warmed.current || !all.length) return
    warmed.current = true
    if (
      (navigator as Navigator & { connection?: { saveData?: boolean } })
        .connection?.saveData
    )
      return
    for (const item of all
      .filter((t) => t.id !== active.current?.id)
      .slice(0, 3))
      warmChat(me.id, item)
  }, [loaded, all, me.id])
  const current = all.find((t) => t.id === thread?.id) || thread
  const list = all
    .filter((p) => !!p.community === groups)
    .filter((p) => p.name.toLowerCase().includes(search.toLowerCase()))

  const sharing = useModelShare(me.id, ai, data.friends, notify, stream)
  const sharedEntries = !groups
    ? guests.entries
        .filter((a) =>
          (a.name + ' ' + a.peer.name + ' Shared AI')
            .toLowerCase()
            .includes(search.toLowerCase()),
        )
        .map((a) => (
          <AgentEntry
            key={a.id}
            agent={a}
            active={a.id === guests.current?.id}
            onClick={() => joinAgent(a)}
          />
        ))
    : []
  const showAI = aiOpen && !!ai.connection
  const sidebarOpen = mobile ? drawer : sidebar !== 'hiddenRail'
  const aiThread: Thread | null = ai.profile
    ? {
        id: 'ai-chat',
        name: ai.profile.name,
        imageUrl: '',
        preview: 'AI Chat',
      }
    : null
  const showAIEntry =
    aiThread &&
    !groups &&
    (aiThread.name + ' AI Chat').toLowerCase().includes(search.toLowerCase())
  const caller = data.friends.find((f) => f.id === data.ring?.caller)
  const ringing = !session && caller ? data.ring?.id : undefined
  useEffect(() => {
    if (!ringing) return
    return () => {
      void navigator.serviceWorker
        ?.getRegistration()
        ?.then((worker) =>
          worker?.getNotifications?.({ tag: 'call-' + ringing }),
        )
        .then((alerts) => alerts?.forEach((alert) => alert.close()))
        .catch(() => {})
    }
  }, [ringing])
  const count = data.incoming.length
  const add = () => show(groups ? 'create' : 'request')
  return (
    <main
      className={[
        'fz premium workspace',
        dev ? 'developer' : 'gamer',
        sidebar,
        drawer ? 'drawer' : '',
        tools ? 'docked' : '',
      ].join(' ')}
    >
      {user && (
        <DeviceWelcome
          userId={user.id}
          paused={
            !!(
              ringing ||
              session ||
              panel ||
              overlay ||
              thread ||
              showAI ||
              guests.current
            )
          }
        />
      )}
      <header className="top glass">
        <div className="identity">
          <button
            aria-label="FuZion home"
            className="brand"
            onClick={() => switchTab(false)}
          >
            <BrandMark />
            <span>FuZion</span>
          </button>
          <div role="group" aria-label="Workspace mode" className="modeSwitch">
            {[false, true].map((value) => (
              <button
                key={String(value)}
                aria-label={value ? 'Developer mode' : 'Gamer mode'}
                title={value ? 'Developer mode' : 'Gamer mode'}
                aria-pressed={dev === value}
                onClick={() => changeMode(value)}
              >
                {value ? <Code2 /> : <Gamepad2 />}
                <span>{value ? 'Developer' : 'Gamer'}</span>
              </button>
            ))}
          </div>
        </div>
        <nav aria-label="Workspace">
          {[false, true].map((g) => (
            <button
              key={String(g)}
              aria-pressed={!tools && groups === g}
              onClick={() => switchTab(g)}
            >
              {g ? <Orbit /> : <Users />}
              {g ? 'Communities' : 'Friends'}
            </button>
          ))}
          <button
            aria-pressed={tools}
            onClick={() => {
              setDrawer(false)
              setTools(!tools)
            }}
          >
            {dev ? <Blocks /> : <Gamepad2 />}
            {dev ? 'Integrations' : 'Planner'}
          </button>
        </nav>
        <div className="tools">
          <button
            className="quickJump"
            aria-label="Jump to a chat"
            title="Jump to a chat"
            onClick={() => display('jump')}
          >
            <Search />
            <span>Search</span>
            <kbd>Ctrl K</kbd>
          </button>
          <SessionTimer dev={dev} />
          <button
            className="inbox"
            aria-label="Friend requests"
            title="Friend requests"
            onClick={() => show('requests')}
          >
            <Inbox />
            {count > 0 && <b>{count}</b>}
          </button>
          <ProfileMenu
            me={{
              ...me,
              imageUrl: user?.imageUrl || me.imageUrl,
              username: user?.username,
            }}
            activity={() => display('activity')}
            copy={() => copy(handle)}
            dev={dev}
          />
        </div>
      </header>
      {sharing.grant && (
        <div className="liveNotice">
          <span>
            {sharing.status} · {sharing.grant.name} for{' '}
            {sharing.grant.peer.name} · {sharing.remaining} prompts left
          </span>
          <button onClick={sharing.stop}>Stop sharing</button>
        </div>
      )}
      {sharing.sharing && ai.connection && (
        <ShareModel
          sharing={sharing}
          connection={ai.connection}
          friends={data.friends}
        />
      )}
      <div className="work">
        {!sidebarOpen && !(mobile && tools) && (
          <button
            className="railReveal"
            aria-label="Show sidebar"
            title="Show sidebar"
            aria-expanded={false}
            aria-controls="contacts"
            onClick={toggleRail}
          >
            <ChevronRight />
          </button>
        )}
        <aside className="glass" id="contacts" aria-label="Conversations">
          <div className="line">
            <button
              className="railClose"
              aria-label="Hide sidebar"
              title="Hide sidebar"
              aria-expanded={true}
              aria-controls="contacts"
              onClick={toggleRail}
            >
              <PanelLeftClose />
            </button>
            <h2>{groups ? 'Communities' : 'Messages'}</h2>
            <button
              className="sq"
              title={groups ? 'Create community' : 'Add friend'}
              aria-label={groups ? 'Create community' : 'Add friend'}
              onClick={add}
            >
              <Plus />
            </button>
          </div>
          <label className="finder">
            <Search />
            <input
              value={search}
              onChange={(e) => filter(e.target.value)}
              placeholder={groups ? 'Find a community' : 'Find a friend'}
            />
          </label>
          {(groups || dev) && (
            <button
              className="requests discoverBtn"
              onClick={() => show('discover')}
            >
              <Compass />
              Discover communities
              <ChevronRight />
            </button>
          )}
          {!groups && (
            <button className="requests" onClick={() => show('requests')}>
              <UserPlus />
              Friend requests <span>{count || ''}</span>
              <ChevronRight />
            </button>
          )}
          {sharedEntries}
          {showAIEntry && <AIEntry ai={ai} active={showAI} onClick={openAI} />}
          <small>
            {groups ? 'Your communities' : 'Direct messages'} · {list.length}
          </small>
          <div className="rows">
            {groupChats(list, dev, organization.prefs).map(
              ({ name, rows }) =>
                rows.length > 0 && (
                  <section key={name}>
                    <GroupHeading name={name} count={rows.length} />
                    {rows.map((t) => (
                      <div key={t.id} className="organizedRow">
                        <button
                          key={t.id}
                          aria-current={thread?.id === t.id}
                          onPointerDown={() => warmChat(me.id, t)}
                          onPointerEnter={() => warmChat(me.id, t)}
                          onFocus={() => warmChat(me.id, t)}
                          className="row"
                          onClick={() => {
                            if (thread?.id !== t.id) pick(t)
                            else {
                              setDrawer(false)
                              if (matchMedia('(max-width:1100px)').matches)
                                setTools(false)
                            }
                          }}
                        >
                          <ThreadLabel item={t} />
                          {(t.latest || 0) > (seen.current.get(t.id) || 0) && (
                            <span aria-label="New message" className="unread" />
                          )}
                        </button>
                        <ChatMenu item={t} organization={organization} />
                      </div>
                    ))}
                  </section>
                ),
            )}
            {!list.length && loaded && !(showAIEntry && search) && (
              <p>
                {search
                  ? 'No matches'
                  : groups
                    ? 'Join with a code or start your own.'
                    : 'Your friends will appear here.'}
              </p>
            )}
          </div>
          <button className="sideActivity" onClick={() => display('activity')}>
            {dev ? <Code2 /> : <Gamepad2 />}
            <span>
              {data.activity || (dev ? 'Set work status' : 'Set game activity')}
            </span>
            <ChevronRight />
          </button>
          <div className="actions">
            <button className="primary" onClick={add}>
              {groups ? <Plus /> : <UserPlus />}
              {groups ? 'Create community' : 'Add friend'}
            </button>
            <button onClick={() => (groups ? show('join') : copy(handle))}>
              {groups ? <Orbit /> : <Copy />}
              {groups
                ? 'Join community'
                : user?.username
                  ? 'Copy my username'
                  : 'Copy my ID'}
            </button>
          </div>
        </aside>
        <section className="glass stage">
          {guests.current ? (
            <AgentChat
              key={guests.current.id}
              agent={guests.current}
              me={me.id}
              stream={stream}
              back={() => pick(null)}
              forget={guests.forget}
            />
          ) : showAI ? (
            <AIConversation
              share={() => sharing.show(true)}
              ai={ai}
              back={() => pick(null)}
            />
          ) : current ? (
            <Chat
              join={joinAgent}
              install={reviewPreset}
              key={current.id}
              thread={current}
              organization={organization}
              reactions={data.reactions}
              onOlder={(id) => {
                if (active.current === thread) firstId.current = id
              }}
              me={me}
              stream={stream}
              deleted={data.removed}
              sync={sync}
              back={() => pick(null)}
              invite={() => show('invite')}
              call={(video) => setSession({ video, peer: current })}
              notify={notify}
            />
          ) : (
            <Lobby
              aiEntry={
                sharedEntries.length || (aiThread && !groups) ? (
                  <>
                    {sharedEntries}
                    {aiThread && !groups && (
                      <AIEntry ai={ai} onClick={openAI} />
                    )}
                  </>
                ) : null
              }
              warm={(t) => warmChat(me.id, t)}
              discover={() => show('discover')}
              dev={dev}
              integrations={() => setTools(true)}
              data={data}
              me={{ ...me, username: user?.username }}
              groups={groups}
              pick={pick}
              add={add}
              join={() => show('join')}
              requests={() => show('requests')}
              copy={() => copy(handle)}
              edit={() => display('activity')}
              organization={organization}
            />
          )}
        </section>
        <Integrations
          ai={ai}
          share={() => sharing.show(true)}
          openChat={() => {
            switchTab(false)
            setAiOpen(true)
          }}
          tab={toolTab}
          select={setToolTab}
          dev={dev}
          key={me.id}
          id={me.id}
          open={tools}
          close={() => setTools(false)}
        />
      </div>
      {overlay === 'activity' && (
        <ActivityEditor
          dev={dev}
          data={data}
          close={() => display(null)}
          sync={sync}
        />
      )}
      {overlay === 'jump' && (
        <Switcher
          items={aiThread ? [aiThread, ...all] : all}
          pick={(t) => {
            if (t === aiThread) openAI()
            else if (thread?.id === t.id) display(null)
            else pick(t)
          }}
          close={() => display(null)}
        />
      )}
      {offline && (
        <button className="notice" onClick={sync}>
          Connection interrupted · Retry
        </button>
      )}
      {note && (
        <div className="notice" role="status">
          {note}
        </div>
      )}
      <Dialog
        open={!!panel}
        onOpenChange={(value) => {
          if (!value) show(null)
        }}
      >
        <DialogContent className="fz modal">
          {panel && (
            <>
              <DialogTitle>{titles[panel]}</DialogTitle>
              {panel === 'discover' ? (
                <Discovery
                  dev={dev}
                  rooms={data.communities}
                  enter={(room) => {
                    show(null)
                    pick(room)
                  }}
                  busy={busy}
                  join={(community) => act('joinPublic', { community })}
                />
              ) : panel === 'requests' ? (
                <div className="rows">
                  {!count && !data.outgoing.length && (
                    <p>No pending requests.</p>
                  )}
                  {[...data.incoming, ...data.outgoing].map((p, i) => (
                    <div className="row" key={p.id}>
                      <Avatar p={p} />
                      <strong>{p.name}</strong>
                      {i < count ? (
                        <button
                          disabled={busy}
                          aria-label="Accept"
                          onClick={() => act('accept', { peer: p.id })}
                        >
                          <Check />
                        </button>
                      ) : (
                        'Sent'
                      )}
                      <button
                        disabled={busy}
                        aria-label="Dismiss"
                        onClick={() => act('dismiss', { peer: p.id })}
                      >
                        <X />
                      </button>
                    </div>
                  ))}
                </div>
              ) : panel === 'invite' ? (
                <>
                  <p>
                    Share this code with people you want in {thread?.name}. They
                    can enter it under Join community.
                  </p>
                  <code>{thread?.inviteCode}</code>
                  <button
                    className="primary"
                    onClick={() => copy(thread?.inviteCode || '')}
                  >
                    <Copy /> Copy invite code
                  </button>
                </>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    void submit(panel, new FormData(e.currentTarget))
                  }}
                >
                  <label>
                    {panel === 'request'
                      ? 'Friend’s username'
                      : panel === 'join'
                        ? 'Invite code'
                        : 'Community name'}
                    <input
                      autoFocus
                      required
                      name="text"
                      placeholder={panel === 'request' ? '@nova' : undefined}
                      autoCapitalize="none"
                      autoCorrect="off"
                      maxLength={panel === 'create' ? 48 : 254}
                    />
                  </label>
                  {panel === 'create' && (
                    <label>
                      Visibility
                      <select className="field" name="topic">
                        <option value="">Private · invite only</option>
                        {topics.map((t) => (
                          <option key={t} value={t}>
                            Public · {t}
                          </option>
                        ))}
                      </select>
                      <small>
                        Anyone signed in can discover and join public
                        communities and read their history.
                      </small>
                    </label>
                  )}
                  {panel === 'create' && (
                    <label>
                      Community icon (optional)
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        name="icon"
                      />
                    </label>
                  )}
                  <button className="primary" disabled={busy}>
                    {busy
                      ? 'Working…'
                      : panel === 'request'
                        ? 'Send request'
                        : titles[panel]}
                  </button>
                </form>
              )}
              {error && <p role="alert">{error}</p>}
            </>
          )}
        </DialogContent>
      </Dialog>
      {session ? (
        <Call me={me.id} session={session} finish={finish} stream={stream} />
      ) : (
        data.ring &&
        caller && (
          <IncomingCall
            key={data.ring.id}
            caller={caller}
            video={data.ring.video}
            answer={() => {
              display(null)
              show(null)
              setSession({
                peer: caller,
                incoming: data.ring!.id,
                video: data.ring!.video,
              })
              setData({ ...data, ring: null })
            }}
            decline={() => {
              setData((d) => ({ ...d, ring: null }))
              api('end', { call: data.ring?.id })
                .then(sync)
                .catch(() => notify('Could not decline'))
            }}
          />
        )
      )}
    </main>
  )
}

function Chat({
  join,
  install,
  organization,
  reactions,
  onOlder,
  thread,
  me,
  stream,
  deleted,
  sync,
  back,
  invite,
  call,
  notify,
}: {
  join: (agent: RemoteAgent) => void
  install: (preset: Preset) => void
  organization: Organization
  reactions: Reaction[]
  onOlder: (id: number) => void
  thread: Thread
  me: Person
  stream: Stream
  deleted?: number[]
  sync: () => Promise<void>
  back: () => void
  invite: () => void
  call: (video: boolean) => void
  notify: (s: string) => void
}) {
  const [searching, setSearching] = useState(false)
  const draftKey = 'fuzion-draft-' + me.id + '-' + thread.id
  const [draft, setDraft] = useState(() => {
      try {
        return sessionStorage.getItem(draftKey) || ''
      } catch {
        return ''
      }
    }),
    [picker, toggle] = useState(false)
  type Outgoing = {
    clientId: string
    text: string
    sticker: boolean
    file?: File
    failed?: boolean
  }
  const [pending, queue] = useState<Outgoing[]>([])
  const merge = useCallback(
    (rows: ChatMessage[]) => {
      setLog((old) =>
        Array.from(
          new Map([...old, ...rows].map((m) => [m.id, m])).values(),
        ).sort((a, b) => a.id - b.id),
      )
      queue((old) =>
        old.filter(
          (item) =>
            !rows.some(
              (m) => m.author.id === me.id && m.clientId === item.clientId,
            ),
        ),
      )
    },
    [me.id],
  )
  const [log, setLog] = useState<ChatMessage[]>([]),
    [more, setMore] = useState(true)
  const { typing, indicate, receive, removed, erase, loading, failed } =
    useLiveChat(me.id, thread, merge, stream)
  const [safety, verify] = useState('')
  const [confirm, ask] = useState<number>()
  const file = useRef<HTMLInputElement>(null)
  const ended = new Set(
    log.flatMap((m) => {
      const tag = readCard(m)
      return tag?.kind === 'end' ? [m.author.id + ':' + tag.grant] : []
    }),
  )
  const tombstones = new Set([...(deleted || []), ...removed])
  async function remove(id: number) {
    try {
      await api('delete', { ...target(thread), messageId: id })
      erase((old) => [...old, id])
      ask(undefined)
      sound('off')
    } catch {
      notify('Could not delete message.')
    }
  }
  function type(value: string, sending = false) {
    if (!sending) indicate(!!value.trim())
    setDraft(value)
    try {
      if (value) sessionStorage.setItem(draftKey, value)
      else sessionStorage.removeItem(draftKey)
    } catch {}
  }
  const byMessage = new Map<number, Reaction[]>()
  for (const r of reactions)
    byMessage.set(r.messageId, [...(byMessage.get(r.messageId) || []), r])
  const area = useRef<HTMLDivElement>(null)
  const pinned = useRef(true)
  useChatKeyboard(area, pinned)
  useEffect(() => {
    if (log.length) onOlder(log[0].id)
  }, [log, onOlder])
  const last = log.at(-1)?.id
  useEffect(() => {
    if (pinned.current && area.current)
      area.current.scrollTop = area.current.scrollHeight
  }, [last, log.length, pending.length, typing])
  async function older() {
    try {
      const rows = await api<ChatMessage[]>('history', {
        ...target(thread),
        before: log[0].id,
      })
      if (rows.length) {
        onOlder(rows[0].id)
        void sync()
      }
      setMore(rows.length === 50)
      merge(await Promise.all(rows.map((m) => readable(me.id, thread, m))))
    } catch {
      notify('History unavailable.')
    }
  }
  function send(text: string, sticker = false, attachment?: File) {
    if (!text.trim()) return
    if (attachment && attachment.size > 2 * 1024 * 1024) {
      notify('Choose a file up to 2 MB.')
      return
    }
    const item = {
      text: text.trim(),
      sticker,
      clientId: crypto.randomUUID(),
      file: attachment,
    }
    if (!sticker && !attachment) type('', true)
    toggle(false)
    pinned.current = true
    queue((old) => [...old, item])
    void deliver(item)
  }
  async function deliver(item: Outgoing, renew = false) {
    const { text, sticker, clientId } = item
    if (item.failed)
      queue((old) =>
        old.map((m) => (m === item ? { ...item, failed: false } : m)),
      )
    try {
      const packed = item.file ? await packFile(item.file) : undefined
      const cipher = await encrypt(
        me.id,
        thread,
        'message:' + clientId,
        { text, sticker, file: packed?.file },
        item.failed || renew,
      )
      const row = await api<Omit<ChatMessage, 'author'>>('send', {
        ...target(thread),
        clientId,
        text: cipher,
        attachment: packed?.attachment,
      })
      void receive([{ ...row, author: me }])
      sound(sticker ? 'sticker' : 'send')
    } catch (e) {
      if (
        !renew &&
        e instanceof Error &&
        e.message.includes('Device list changed')
      ) {
        void deliver(item, true)
        return
      }
      queue((old) =>
        old.map((m) => (m.clientId === clientId ? { ...m, failed: true } : m)),
      )
      notify((e as Error).message)
    }
  }
  return (
    <>
      <div className="bar">
        <button aria-label="Back" onClick={back}>
          <ArrowLeft />
        </button>
        <Avatar p={thread} />
        <strong>
          {thread.name}
          <small>
            {thread.community ? '# general · ' : ''}
            {summary(thread)}
          </small>
        </strong>
        <button
          aria-label="Verify encryption"
          title="Verify encryption"
          onClick={() =>
            void verification(me.id, thread)
              .then((code) => verify(code || 'Unavailable'))
              .catch(() => notify('Cannot load verification code.'))
          }
        >
          <Lock />
        </button>
        <button
          title="Search messages"
          aria-label="Search messages"
          onClick={() => setSearching(true)}
        >
          <Search />
        </button>
        <ChatMenu item={thread} organization={organization} />
        {thread.community ? (
          <button onClick={invite}>
            <UserPlus /> Invite
          </button>
        ) : (
          <>
            <button
              title="Audio call"
              aria-label="Audio call"
              onClick={() => call(false)}
            >
              <Phone />
            </button>
            <button
              title="Video call"
              aria-label="Video call"
              onClick={() => call(true)}
            >
              <Video />
            </button>
          </>
        )}
      </div>
      <div
        className="feed"
        ref={area}
        onScroll={(e) => {
          const a = e.currentTarget
          pinned.current = a.scrollHeight - a.scrollTop - a.clientHeight < 90
        }}
      >
        {more && log.length >= 50 && (
          <button onClick={older}>Earlier messages</button>
        )}
        {!log.length && !pending.length && (failed || loading) && (
          <p role="status" className="historyState">
            {failed ? 'Reconnecting to chat…' : 'Opening chat…'}
          </p>
        )}
        {!loading && !log.length && !pending.length && (
          <div className="empty">
            <Spark />
            <h2>
              {thread.community
                ? 'Welcome to ' + thread.name
                : 'Say hi to ' + thread.name}
            </h2>
            <p>
              {thread.community
                ? 'Invite friends with your community code.'
                : 'Send your first message or sticker.'}
            </p>
          </div>
        )}
        {log.map((m) =>
          !m.text || tombstones.has(m.id) ? (
            <article key={m.id} className="removed">
              <small>Message deleted</small>
            </article>
          ) : (
            <article key={m.id} className={m.author.id === me.id ? 'mine' : ''}>
              <small>
                {m.author.name} ·{' '}
                {new Date(m.createdAt).toLocaleString([], {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </small>
              {!thread.community && readCard(m) ? (
                <ModelBubble
                  row={m}
                  me={me.id}
                  peer={thread}
                  ended={ended.has(m.author.id + ':' + m.clientId)}
                  join={join}
                  install={install}
                />
              ) : m.file ? (
                <button
                  className="downloadFile"
                  onClick={() =>
                    void download(thread, m).catch(() =>
                      notify('File unavailable or failed verification.'),
                    )
                  }
                >
                  <Download />
                  {m.file.name} · {Math.ceil(m.file.size / 1024)} KB
                </button>
              ) : m.sticker ? (
                <Spark mood={m.text} />
              ) : (
                <MessageText text={m.text} />
              )}
              <div className="messageMeta">
                <small>
                  {m.secure
                    ? 'Encrypted'
                    : m.locked
                      ? 'Locked'
                      : 'Legacy · unencrypted'}
                </small>
                {m.author.id === me.id &&
                  (confirm === m.id ? (
                    <>
                      <button onClick={() => void remove(m.id)}>
                        Delete for everyone
                      </button>
                      <button onClick={() => ask(undefined)}>Cancel</button>
                    </>
                  ) : (
                    <button
                      title="Delete message"
                      aria-label="Delete message"
                      onClick={() => ask(m.id)}
                    >
                      <Trash2 />
                    </button>
                  ))}
              </div>
              <Reactions
                id={m.id}
                rows={byMessage.get(m.id) || []}
                thread={thread}
                sync={sync}
                notify={notify}
              />
            </article>
          ),
        )}
        {pending.map((m) => (
          <article key={m.clientId} className="mine sending">
            <small role="status">
              {m.failed ? (
                <button onClick={() => void deliver(m)}>
                  Not sent · Retry
                </button>
              ) : (
                'Sending…'
              )}
            </small>
            {m.sticker ? (
              <Spark mood={m.text} />
            ) : (
              <MessageText text={m.text} />
            )}
          </article>
        ))}
        {typing && (
          <article className="typingBubble" role="status">
            <small>{typing.name} is typing</small>
            <p aria-hidden>
              <i />
              <i />
              <i />
            </p>
          </article>
        )}
      </div>
      <Dialog open={!!safety} onOpenChange={() => verify('')}>
        <DialogContent className="fz modal">
          <DialogTitle>Verify device keys</DialogTitle>
          <p>
            Compare this code with {thread.name} through a separate trusted
            channel. It changes when devices or members change.
          </p>
          <code>{safety}</code>
          <p>
            New messages, stickers and files are encrypted for registered
            devices. Clearing site data loses your history key. Reactions,
            presence and timing remain visible to FuZion.
          </p>
        </DialogContent>
      </Dialog>
      {searching && (
        <MessageSearch
          me={me.id}
          thread={thread}
          close={() => setSearching(false)}
        />
      )}
      {picker && (
        <StickerTray send={(s) => send(s, true)} close={() => toggle(false)} />
      )}
      <form
        className="compose"
        onSubmit={(e) => {
          e.preventDefault()
          void send(draft)
        }}
      >
        <button
          type="button"
          aria-label="Attach file"
          title="Attach encrypted file (2 MB)"
          onClick={() => file.current?.click()}
        >
          <Paperclip />
        </button>
        <input
          aria-label="Attachment file"
          type="file"
          hidden
          ref={file}
          onChange={(e) => {
            const selected = e.target.files?.[0]
            if (selected) send(selected.name, false, selected)
            e.target.value = ''
          }}
        />
        <button
          type="button"
          aria-label="FuZion stickers"
          aria-expanded={picker}
          onClick={() => {
            toggle(!picker)
            sound(picker ? 'close' : 'open')
          }}
        >
          <Smile />
        </button>
        <input
          placeholder={'Message ' + thread.name}
          aria-label="Message"
          onFocus={() => toggle(false)}
          enterKeyHint="send"
          maxLength={2000}
          value={draft}
          onChange={(e) => type(e.target.value)}
        />
        <button disabled={!draft.trim()} className="primary" aria-label="Send">
          <Send />
        </button>
      </form>
    </>
  )
}
