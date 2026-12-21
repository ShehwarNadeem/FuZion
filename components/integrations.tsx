'use client'

import { useState, useEffect } from 'react'
import {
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
import { localAdapter } from '@/lib/assistant'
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
  tab,
  select,
  id,
  close,
  dev,
}: {
  ai: Assistant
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
  const key = 'fuzion-' + id + '-'
  return (
    <section
      hidden={!open}
      className="dock"
      aria-label={dev ? 'Developer integrations' : 'Gaming planner'}
    >
      <div className="dockHead">
        <Blocks />
        <h2>{dev ? 'Integrations' : 'Gaming planner'}</h2>
        <button
          aria-label={dev ? 'Minimize integrations' : 'Close planner'}
          onClick={close}
        >
          <X />
        </button>
      </div>
      {dev && (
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
      <div className="dockBody">
        <div hidden={!dev || tab !== 0}>
          <Projects storage={key} />
        </div>
        <div hidden={!dev || tab !== 1}>
          <SpotifyPanel storage={key} />
        </div>
        <div hidden={!dev || tab !== 2}>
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
                <small>
                  Use the pencil in chat to change the name, personality or
                  picture.
                </small>
                <button
                  onClick={() => {
                    if (
                      !ai.history.length ||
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
              <AISetup ai={ai} openChat={openChat} />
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

const providers = [
  [
    'ChatGPT',
    'https://chatgpt.com',
    'https://platform.openai.com/api-keys',
    'https://api.openai.com/v1/chat/completions',
  ],
  [
    'Claude',
    'https://claude.ai',
    'https://console.anthropic.com/settings/keys',
    'https://api.anthropic.com/v1/chat/completions',
  ],
  [
    'Perplexity',
    'https://www.perplexity.ai',
    'https://www.perplexity.ai/account/api/keys',
    'https://api.perplexity.ai/chat/completions',
  ],
  [
    'Gemini',
    'https://gemini.google.com',
    'https://aistudio.google.com/apikey',
    'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
  ],
  [
    'Ollama',
    'https://ollama.com',
    'https://ollama.com/download',
    'http://localhost:11434/v1/chat/completions',
  ],
  [
    'LM Studio',
    'https://lmstudio.ai',
    'https://lmstudio.ai/docs',
    'http://localhost:1234/v1/chat/completions',
  ],
]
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
  const [endpoint, setEndpoint] = useState('')
  const [model, setModel] = useState('')
  const [token, setToken] = useState('')
  const [error, warn] = useState('')
  return (
    <>
      <h3>Connect your AI</h3>
      <div className="providers">
        {providers.map(([name, link, keys, base]) => (
          <div key={name}>
            <button
              aria-pressed={endpoint === base}
              onClick={() => {
                setEndpoint(base)
                setToken('')
                setModel('')
                warn('')
                sound('switch')
              }}
            >
              {name}
            </button>
            <a href={link} target="_blank" rel="noreferrer">
              Open
            </a>
            <a href={keys} target="_blank" rel="noreferrer">
              {base.startsWith('http:') ? 'Setup' : 'API keys'}
              <ExternalLink />
            </a>
          </div>
        ))}
      </div>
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
        onSubmit={(e) => {
          e.preventDefault()
          const target = aiURL(endpoint)
          if (target === localAdapter && !token.trim()) {
            warn('Enter your FuZion adapter key.')
            return
          }
          if (!target || !model.trim()) {
            warn(
              'Enter a full HTTPS or localhost URL ending in /chat/completions and a model name.',
            )
            return
          }
          warn('')
          ai.connect({ url: target, model: model.trim(), token: token.trim() })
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
          Use a restricted or temporary key. Your API key stays in memory. Your
          messages and AI profile go directly to this provider when you send.
          Provider fees may apply.
        </small>
        {error && <p role="alert">{error}</p>}

        <button className="primary">Open AI chat</button>
      </form>
    </>
  )
}
