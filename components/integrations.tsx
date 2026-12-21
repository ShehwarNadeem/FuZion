'use client'

import { useState, useEffect, useRef } from 'react'
import {
  ArrowLeft,
  ArrowUpRight,
  Share2,
  Cpu,
  Cloud,
  Copy,
  Blocks,
  Folder,
  CalendarClock,
  Headphones,
  Braces,
  Bot,
  X,
  ExternalLink,
  Trash2,
} from 'lucide-react'
import { AIEntry, type Assistant } from './ai-chat'
import {
  localAdapter,
  providers,
  providerURL,
  safeModel,
} from '@/lib/assistant'
import { Projects } from './projects'
import { Planner } from './planner'
import { SpotifyPanel } from './spotify'
import { sound } from '@/lib/sound'
import { toolURL, aiURL } from '@/lib/connectors'

const tabs = [
  ['Projects', Folder],
  ['Spotify', Headphones],
  ['Tools', Braces],
  ['AI chat', Bot],
  ['Planner', CalendarClock],
] as const
export function Integrations({
  open,
  ai,
  openChat,
  share,
  tab,
  select,
  id,
  close,
  dev,
}: {
  ai: Assistant
  share: () => void
  openChat: () => void
  tab: number
  select: (n: number) => void
  open: boolean
  id: string
  dev: boolean
  close: () => void
}) {
  useEffect(() => {
    if (location.search.includes('spotify=return')) {
      select(1)
      history.replaceState(null, '', '/')
    }
  }, [select])
  const body = useRef<HTMLDivElement>(null)
  useEffect(() => {
    body.current?.scrollTo(0, 0)
  }, [tab])
  const details = [
    'Launch folders in your editor',
    'Play a song or playlist',
    'Format JSON, encode text and pin links',
    ai.connection ? ai.connection.model : 'Local models and cloud providers',
    'Timers, reminders and diary',
  ]
  const key = 'fuzion-' + id + '-'
  return (
    <section
      hidden={!open}
      className="dock"
      aria-label={dev ? 'Developer integrations' : 'Gaming planner'}
    >
      <div className="dockHead">
        {dev && tab !== -1 ? (
          <button
            className="allApps"
            onClick={() => select(-1)}
            aria-label="All integrations"
          >
            <ArrowLeft />
          </button>
        ) : (
          <Blocks />
        )}
        <h2>{dev ? 'Integrations' : 'Gaming planner'}</h2>
        <button
          aria-label={dev ? 'Minimize integrations' : 'Close planner'}
          onClick={close}
        >
          <X />
        </button>
      </div>
      {dev && tab !== -1 && (
        <div className="dockTabs">
          {tabs.map(([label, Icon], i) => (
            <button
              key={label}
              aria-pressed={tab === i}
              onClick={(e) => {
                e.currentTarget
                  .closest('.dock')
                  ?.querySelector('.dockBody')
                  ?.scrollTo?.(0, 0)
                select(i)
                sound('switch')
              }}
            >
              <Icon />
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="dockBody" ref={body}>
        {dev && tab === -1 && (
          <div className="kitHome">
            <div
              className="kitArt"
              role="img"
              aria-label="FuZion robot playing a synthesizer among floating app icons"
            />
            <h3>Your workspace</h3>
            {[3, 1, 0, 2, 4].map((i) => {
              const [name, Icon] = tabs[i]
              return (
                <button
                  key={name}
                  className={'kitApp kit' + i}
                  onClick={() => {
                    select(i)
                    sound('switch')
                  }}
                >
                  <i>
                    <Icon />
                  </i>
                  <span>
                    <strong>{name}</strong>
                    <small>{details[i]}</small>
                  </span>
                  <ArrowUpRight />
                </button>
              )
            })}
          </div>
        )}
        <div hidden={!dev || tab !== 0}>
          <Projects storage={key} />
        </div>
        <div hidden={!dev || tab !== 1}>
          <SpotifyPanel storage={key} />
        </div>
        <div hidden={!dev || tab !== 2}>
          <QuickTools />
          <JsonTools />
          <ToolLinks storage={key + 'shortcuts'} />
        </div>
        <div hidden={!dev || tab !== 3}>
          {dev &&
            (ai.connection ? (
              <>
                <h3>AI Chat</h3>
                <AIEntry ai={ai} onClick={openChat} />
                <button className="primary" onClick={openChat}>
                  Open AI chat
                </button>
                <button className="shareLaunch" onClick={share}>
                  <Share2 />
                  Share model
                </button>
                <small>
                  Linked to your account. Keys and chat history stay on this
                  device.
                </small>
                <button
                  onClick={() => {
                    if (
                      window.confirm(
                        'Disconnect and clear the AI conversation and key?',
                      )
                    )
                      ai.disconnect()
                  }}
                >
                  Disconnect
                </button>
              </>
            ) : (
              <AISetup
                key={JSON.stringify(ai.preset || ai.link)}
                ai={ai}
                openChat={openChat}
              />
            ))}
        </div>
        <Planner
          me={id}
          storage={key + 'planner'}
          visible={!dev || tab === 4}
          dev={dev}
        />
      </div>
    </section>
  )
}

function ToolLinks({ storage }: { storage: string }) {
  const [links, update] = useState<string[]>([])
  const [value, input] = useState('')
  const [error, warn] = useState('')
  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(storage) || '[]')
      if (Array.isArray(saved))
        update(saved.filter((x) => typeof x === 'string' && toolURL(x) === x))
    } catch {}
  }, [storage])
  function save(next: string[]) {
    update(next)
    input('')
    warn('')
    try {
      localStorage.setItem(storage, JSON.stringify(next))
    } catch {
      warn('Could not save shortcuts in this browser.')
    }
  }
  return (
    <>
      <h3>Tool shortcuts</h3>
      <p>Pin your dashboards, docs or issue tracker in this browser.</p>
      {links.map((url) => (
        <div className="toolLink" key={url}>
          <a target="_blank" rel="noopener noreferrer" href={url}>
            <ExternalLink />
            {url.slice(8)}
          </a>
          <button
            aria-label={'Remove ' + url}
            onClick={() => save(links.filter((link) => link !== url))}
          >
            <X />
          </button>
        </div>
      ))}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const url = toolURL(value)
          if (!url) {
            warn('Enter an HTTPS link without credentials, query or fragment.')
            return
          }
          save(Array.from(new Set([...links, url])))
        }}
      >
        <input
          aria-label="Tool URL"
          placeholder="https://…"
          type="url"
          required
          value={value}
          onChange={(e) => input(e.target.value)}
        />
        <button className="primary">Pin tool</button>
        {error && <p role="alert">{error}</p>}
      </form>
    </>
  )
}

function JsonTools() {
  const [value, set] = useState('')
  const [note, say] = useState('')
  function format(indent: number) {
    try {
      set(JSON.stringify(JSON.parse(value), null, indent))
      say('Valid JSON')
    } catch {
      say('Invalid JSON. Check your quotes, commas and brackets.')
    }
  }
  return (
    <>
      <h3>JSON formatter</h3>
      <p>Check and format data locally in this browser.</p>
      <textarea
        aria-label="JSON input"
        spellCheck={false}
        rows={12}
        placeholder='{"project":"FuZion"}'
        value={value}
        onChange={(e) => {
          set(e.target.value)
          say('')
        }}
      />
      <div className="dockRow">
        <button className="primary" onClick={() => format(2)}>
          Format
        </button>
        <button onClick={() => format(0)}>Minify</button>
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value)
              say('Copied')
            } catch {
              say('Select the text and copy manually.')
            }
          }}
        >
          Copy
        </button>
        <button
          aria-label="Clear JSON"
          onClick={() => {
            set('')
            say('')
          }}
        >
          <Trash2 />
        </button>
      </div>
      <p role="status">{note}</p>
    </>
  )
}

function AISetup({ ai, openChat }: { ai: Assistant; openChat: () => void }) {
  const source = ai.preset || ai.link
  const [endpoint, setEndpoint] = useState(providerURL(source?.provider || ''))
  const [model, setModel] = useState(source?.model || '')
  const selected = providers.find((p) => p[3] === endpoint)
  const [token, setToken] = useState('')
  const [error, warn] = useState('')
  return (
    <>
      <div className="kitArt" aria-hidden />
      <h3>
        {ai.preset
          ? 'Review AI setup'
          : ai.link
            ? 'Connect this device'
            : 'Connect your AI'}
      </h3>
      {source && (
        <p className="aiHint">
          {source.provider} · {source.model}.{' '}
          {ai.preset
            ? 'Check the provider and use your own key or local installation.'
            : 'Your AI is linked. Enter the credentials for this device.'}
        </p>
      )}
      {ai.link && (
        <button
          disabled={ai.saving}
          onClick={() => {
            if (
              window.confirm(
                'Disconnect this AI from your FuZion account and clear saved credentials and history on this device?',
              )
            )
              void ai.disconnect()
          }}
        >
          Unlink from account
        </button>
      )}
      <div className="providerTiles">
        {providers.map(([name, , , base], i) => (
          <button
            key={name}
            aria-pressed={endpoint === base}
            onClick={() => {
              setEndpoint(base)
              setToken('')
              setModel('')
              warn('')
              sound('switch')
            }}
          >
            {i < 4 ? <Cloud /> : <Cpu />}
            {name}
          </button>
        ))}
      </div>
      {selected && (
        <div className="providerLinks">
          <a href={selected[1]} target="_blank" rel="noreferrer">
            Open {selected[0]} <ExternalLink />
          </a>
          <a href={selected[2]} target="_blank" rel="noreferrer">
            {endpoint.startsWith('https') ? 'Get API key' : 'Setup'}{' '}
            <ExternalLink />
          </a>
        </div>
      )}
      <button
        className="adapterChoice"
        aria-pressed={endpoint === localAdapter}
        onClick={() => {
          setEndpoint(localAdapter)
          setToken('')
          setModel('qwen/qwen3.5-9b')
          warn('')
        }}
      >
        <Bot />
        FuZion local adapter
      </button>
      {endpoint === localAdapter ? (
        <small>
          For PCs running the FuZion adapter on port 1235. Use the adapter key
          here. For a native LM Studio key, choose LM Studio instead.
        </small>
      ) : (
        <small>
          Select a provider to fill the endpoint. Enter your model ID below.
          Browser access depends on the provider. Local models must allow this
          site’s origin.
        </small>
      )}
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          const target = aiURL(endpoint)
          if (target === localAdapter && !token.trim()) {
            warn('Enter your FuZion adapter key.')
            return
          }
          if (!target || !safeModel(model.trim())) {
            warn(
              'Enter a full HTTPS or localhost URL ending in /chat/completions and a model name.',
            )
            return
          }
          warn('')
          if (
            !(await ai.connect({
              url: target,
              model: model.trim(),
              token: token.trim(),
            }))
          )
            return
          setToken('')
          openChat()
        }}
      >
        <label>
          Endpoint
          <input
            required
            type="url"
            placeholder="https://host/v1/chat/completions"
            value={endpoint}
            onChange={(e) => {
              setEndpoint(e.target.value)
              setToken('')
            }}
          />
        </label>
        <label>
          Model
          <input
            required
            placeholder="Model ID"
            value={model}
            onChange={(e) => setModel(e.target.value)}
          />
        </label>
        <label>
          {endpoint === localAdapter
            ? 'FuZion adapter key'
            : 'API key (optional)'}
          <input
            type="password"
            required={endpoint === localAdapter}
            autoComplete="off"
            value={token}
            onChange={(e) => setToken(e.target.value)}
          />
        </label>
        <small>
          Use a restricted key on a trusted device. The provider receives your
          AI messages, name and personality. Keys and history are encrypted in
          this browser. The model, provider, name and picture are linked to your
          account.
        </small>
        {error && <p role="alert">{error}</p>}

        <button disabled={!ai.ready || ai.saving} className="primary">
          {ai.saving ? 'Linking…' : 'Open AI chat'}
        </button>
      </form>
    </>
  )
}
function QuickTools() {
  const [value, set] = useState(''),
    [status, say] = useState('')
  function convert(fn: () => string) {
    try {
      set(fn())
      say('')
    } catch {
      say('Invalid input. Check the text and try again.')
    }
  }
  return (
    <details className="setup quickTools">
      <summary>Text tools & UUIDs</summary>
      <textarea
        rows={3}
        aria-label="Text to convert"
        value={value}
        onChange={(e) => set(e.target.value)}
        placeholder="Paste text here"
      />
      <div>
        {[
          ['URL encode', () => encodeURIComponent(value)],
          ['URL decode', () => decodeURIComponent(value)],
          [
            'Base64',
            () =>
              btoa(
                Array.from(new TextEncoder().encode(value), (n) =>
                  String.fromCharCode(n),
                ).join(''),
              ),
          ],
          [
            'Decode',
            () =>
              new TextDecoder('utf-8', { fatal: true }).decode(
                Uint8Array.from(atob(value), (c) => c.charCodeAt(0)),
              ),
          ],
          ['New UUID', () => crypto.randomUUID()],
        ].map(([label, fn]) => (
          <button
            key={String(label)}
            onClick={() => convert(fn as () => string)}
          >
            {String(label)}
          </button>
        ))}
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value)
              say('Copied')
            } catch {
              say('Select the text and copy manually.')
            }
          }}
        >
          <Copy />
          Copy
        </button>
      </div>
      <small role="status">{status}</small>
    </details>
  )
}
