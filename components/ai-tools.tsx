'use client'
/* eslint-disable @next/next/no-img-element -- local JPEG data URLs only */
import { useState, useRef, useCallback } from 'react'
import {
  Globe2,
  Paperclip,
  ImagePlus,
  BookOpen,
  Plug,
  Palette,
  X,
  FileText,
  Download,
} from 'lucide-react'
import {
  Dialog,
  DialogTitle,
  DialogDescription,
  DialogContent,
} from './ui/dialog'
import { research } from '@/lib/ai-tools'
import type { Extras, Studio, Turn } from '@/lib/assistant'
import { jpeg, readText, excerpt, endpoint } from '@/lib/ai-tools'

export function useAttachment() {
  const [web, setWeb] = useState(false)
  const [data, set] = useState<Extras>({})
  const [error, warn] = useState('')
  const [reading, wait] = useState(false)
  const epoch = useRef(0)
  const reset = useCallback((next: Extras = {}) => {
    epoch.current++
    setWeb(false)
    set(next)
    warn('')
    wait(false)
  }, [])
  async function attach(file: File, shared: boolean) {
    reset()
    const seq = ++epoch.current
    wait(true)
    warn('')
    try {
      const next = /^image\/(png|jpeg|webp)$/.test(file.type)
        ? { image: await jpeg(file, shared) }
        : { file: await readText(file) }
      if (seq === epoch.current) set(next)
    } catch (e) {
      if (seq === epoch.current)
        warn(e instanceof Error ? e.message : 'Cannot open file.')
    } finally {
      if (seq === epoch.current) wait(false)
    }
  }
  function prepare(draft: string): Turn {
    const content = draft.trim() || 'Describe this attachment.'
    return {
      role: 'user',
      content,
      ...data,
      file: data.file && excerpt(data.file, content),
    }
  }
  return {
    data,
    web,
    toggleWeb: () => {
      reset()
      setWeb(!web)
    },
    async search(draft: string, signal?: AbortSignal) {
      return { ...prepare(draft), web: await research(draft.trim(), signal) }
    },
    error,
    reading,
    reset,
    attach,
    prepare,
    ready: (draft: string) =>
      !reading && Boolean(draft.trim() || data.file || data.image),
  }
}
type Attachment = ReturnType<typeof useAttachment>
export function Media({ turn }: { turn: Extras }) {
  return (
    <>
      {turn.web?.length ? (
        <details className="webResults" open>
          <summary>{turn.web.length} web results</summary>
          <div>
            {turn.web
              .filter((r) => r.thumbnail)
              .map((r, i) => (
                <figure key={i}>
                  <a href={r.url} target="_blank" rel="noreferrer">
                    <img
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      src={r.thumbnail}
                      alt={r.title}
                    />
                  </a>
                  <figcaption>
                    {r.source}{' '}
                    {r.license && (
                      <a href={r.license} target="_blank" rel="noreferrer">
                        License
                      </a>
                    )}
                  </figcaption>
                </figure>
              ))}
          </div>
          {turn.web.map((r, i) => (
            <a key={i} href={r.url} target="_blank" rel="noreferrer">
              [{i + 1}] {r.source} · {r.title}
            </a>
          ))}
        </details>
      ) : null}
      {turn.file && (
        <details className="aiFile">
          <summary>📎 {turn.file.name}</summary>
          <pre>{turn.file.text}</pre>
        </details>
      )}
      {turn.image && (
        <a className="aiPhoto" href={turn.image} download="FuZion.jpg">
          <img src={turn.image} alt="Chat artwork or attachment" />
          <Download size={16} />
        </a>
      )}
    </>
  )
}

export function Actions({
  input,
  disabled,
  shared = false,
  images = true,
  tools,
}: {
  input: Attachment
  disabled: boolean
  shared?: boolean
  images?: boolean
  tools?: () => void
}) {
  const picker = useRef<HTMLInputElement>(null)
  const { file, image, draw } = input.data
  return (
    <div className="aiActions">
      <input
        hidden
        type="file"
        ref={picker}
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void input.attach(f, shared)
          e.target.value = ''
        }}
      />
      <button
        disabled={disabled || input.reading}
        onClick={() => picker.current?.click()}
        title="Text, code, JPG, PNG or WebP"
      >
        <Paperclip />
        Attach
      </button>
      <button
        aria-pressed={input.web}
        disabled={disabled || input.reading}
        onClick={input.toggleWeb}
      >
        <Globe2 />
        Web
      </button>
      {images && (
        <button
          disabled={disabled || input.reading}
          aria-pressed={!!draw}
          onClick={() => input.reset({ draw: !draw })}
        >
          <ImagePlus />
          Image
        </button>
      )}
      {tools && (
        <button disabled={disabled || input.reading} onClick={tools}>
          <Plug />
          AI tools
        </button>
      )}
      {(input.web || input.reading || input.error || file || image || draw) && (
        <div role="status">
          {image && <img src={image} alt="Preview" />}
          <span>
            {input.web
              ? 'Public query · Sent to Google News, Wikipedia and Openverse. Up to 220 characters.'
              : input.error ||
                (input.reading
                  ? 'Reading…'
                  : draw
                    ? 'Describe an image to generate'
                    : (file?.name || 'Photo · Vision model required') +
                      (file && file.text.length > 4800
                        ? ' · Relevant excerpts only'
                        : '') +
                      (shared
                        ? ' · Sent to host and provider'
                        : ' · Sent to provider'))}
          </span>
          <button
            aria-label="Remove attachment or cancel"
            disabled={disabled}
            onClick={() => input.reset()}
          >
            <X />
          </button>
        </div>
      )}
    </div>
  )
}
type Tool = { name: string; description?: string; schema: string }
export function StudioEditor({
  studio,
  save,
  close,
  attach,
}: {
  studio: Studio
  save: (s: Studio) => void
  close: () => void
  attach: (data: Extras) => void
}) {
  const [draft, set] = useState(studio)
  const [tools, list] = useState<Tool[]>([])
  const [index, pick] = useState(0)
  const [args, edit] = useState('{}')
  const [output, show] = useState('')
  const [error, warn] = useState('')
  const [busy, wait] = useState(false)
  const tool = tools[index]
  function field(
    key: 'mcp' | 'mcpKey' | 'imageUrl' | 'imageModel' | 'imageKey',
    placeholder: string,
  ) {
    return (
      <input
        aria-label={placeholder}
        type={key.endsWith('Key') ? 'password' : 'text'}
        autoComplete="off"
        placeholder={placeholder}
        value={draft[key]}
        onChange={(e) => {
          const patch: Partial<Studio> = { [key]: e.target.value.trim() }
          if (key === 'mcp') patch.mcpKey = ''
          if (key === 'imageUrl') patch.imageKey = ''
          if (key.startsWith('mcp')) {
            list([])
            pick(0)
            show('')
          }
          set({ ...draft, ...patch })
        }}
      />
    )
  }
  async function run(action: () => Promise<void>) {
    warn('')
    wait(true)
    try {
      await action()
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Unable to complete action.')
    } finally {
      wait(false)
    }
  }
  async function mcp(call: boolean) {
    show('')
    const params = call ? JSON.parse(args) : {}
    if (!params || Array.isArray(params) || typeof params !== 'object')
      throw Error('Use a JSON object.')
    if (
      call &&
      !window.confirm(
        'Run ' +
          tool.name +
          ' on ' +
          (draft.mcp ? endpoint(draft.mcp).origin : 'this device') +
          ' with the displayed arguments? This can change data.',
      )
    )
      return
    const { accessTools } = await import('@/lib/ai-mcp')
    const result = await accessTools(
      draft.mcp,
      draft.mcpKey,
      call ? { name: tool.name, args: params } : undefined,
      draft.library,
    )
    if (result.tools) {
      list(result.tools)
      pick(0)
      if (!result.tools.length) warn('No tools available.')
    }
    if (result.output) show(result.output)
  }
  function commit() {
    try {
      if (draft.mcp) endpoint(draft.mcp)
      if (draft.imageUrl) {
        const url = endpoint(draft.imageUrl)
        if (!url.pathname.endsWith('/sdapi/v1/txt2img') && !draft.imageModel)
          throw Error('Enter the image model ID.')
      }
      save(draft)
      close()
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Check your endpoints.')
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) close()
      }}
    >
      <DialogContent className="fz modal aiEditor aiStudio">
        <DialogTitle>AI tools</DialogTitle>
        <DialogDescription>
          Saved on this device. Your library and MCP tools stay private during
          live sharing.
        </DialogDescription>
        <fieldset disabled={busy}>
          <h3>
            <BookOpen /> Knowledge library
          </h3>
          <small>
            When you chat, matching passages go to your model. Add up to 256 KB
            of notes, text or code. This improves context without changing model
            weights.
          </small>
          {draft.library.map((doc, i) => (
            <button
              key={i}
              onClick={() =>
                set({
                  ...draft,
                  library: draft.library.filter((_, j) => j !== i),
                })
              }
            >
              <FileText />
              {doc.name}
              <X />
            </button>
          ))}
          <label>
            Add reference
            <input
              type="file"
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f)
                  void run(async () => {
                    const library = [...draft.library, await readText(f)]
                    if (
                      library.length > 24 ||
                      new Blob(library.map((d) => d.text)).size > 262144
                    )
                      throw Error('Library full. Remove a reference first.')
                    set({ ...draft, library })
                  })
              }}
            />
          </label>
          <h3>
            <Palette /> Image generation
          </h3>
          <small>
            Leave blank to use the local image engine with the updated FuZion
            adapter, or vector illustrations with other chat providers. For
            diffusion, use a browser-accessible /sdapi/v1/txt2img or
            OpenAI-compatible /v1/images/generations endpoint returning base64.
            Shared images use this provider only with your approval.
          </small>
          {field('imageUrl', 'Image endpoint URL')}
          {draft.imageUrl && (
            <>
              {field('imageModel', 'Image model ID')}
              {field('imageKey', 'Image API key (optional)')}
            </>
          )}
          <h3>
            <Plug /> MCP server
          </h3>
          <small>
            Leave blank for public web and image search, local time and library
            search, or use a trusted Streamable HTTP server with browser access.
            You choose which tool runs and review the result before attaching
            it.
          </small>
          {field('mcp', 'https://server.example/mcp')}
          {draft.mcp && field('mcpKey', 'MCP bearer token (optional)')}
          <button onClick={() => run(() => mcp(false))}>Discover tools</button>
          {tool && (
            <>
              <select
                aria-label="MCP tool"
                value={index}
                onChange={(e) => {
                  pick(Number(e.target.value))
                  show('')
                  edit('{}')
                }}
              >
                {tools.map((item, i) => (
                  <option key={i} value={i}>
                    {item.name}
                  </option>
                ))}
              </select>
              <small>{tool.description}</small>
              <details>
                <summary>Argument schema</summary>
                <pre>{tool.schema}</pre>
              </details>
              <label>
                JSON arguments
                <textarea
                  value={args}
                  onChange={(e) => {
                    edit(e.target.value)
                    show('')
                  }}
                />
              </label>
              <button onClick={() => run(() => mcp(true))}>Run tool</button>
            </>
          )}
          {output && (
            <>
              <pre>{output}</pre>
              <button
                onClick={() => {
                  attach({
                    file: { name: tool.name.slice(0, 120), text: output },
                  })
                  commit()
                }}
              >
                Save and attach result
              </button>
            </>
          )}
          {error && <small role="alert">{error}</small>}
          <button className="primary" onClick={commit}>
            {busy ? 'Working…' : 'Save AI tools'}
          </button>
        </fieldset>
      </DialogContent>
    </Dialog>
  )
}
