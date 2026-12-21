'use client'
import { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import {
  Music2,
  Clipboard,
  Copy,
  Headphones,
  ListMusic,
  Minus,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react'
import { spotifyURL } from '@/lib/connectors'
import {
  authorize,
  callback,
  exchange,
  Session,
  Player,
  Playback,
  sdk,
} from '@/lib/spotify'

type Track = Playback['track_window']['current_track']
const configured = process.env.NEXT_PUBLIC_SPOTIFY_CLIENT_ID || ''
export function SpotifyPanel({ storage }: { storage: string }) {
  const key = storage + 'spotify'
  const [client, setClient] = useState(configured),
    [uri, setUri] = useState('')
  const [session, link] = useState<Session | null>(null),
    [name, setName] = useState('')
  const [track, setTrack] = useState<Playback | null>(null),
    [device, ready] = useState('')
  const [error, warn] = useState(''),
    [busy, wait] = useState(false)
  const [input, type] = useState(''),
    [results, list] = useState<Track[]>([])
  const [embed, load] = useState(''),
    [mini, show] = useState(false)
  const [playlists, saveLists] = useState<{ name: string; link: string }[]>([])
  const [title, label] = useState('')
  const [notice, hint] = useState('')
  const [playlistLink, setPlaylistLink] = useState('')
  const player = useRef<Player>(),
    token = useRef<Session>(),
    renew = useRef<Promise<Session>>()
  useEffect(() => {
    setUri(callback())
    try {
      const stored = JSON.parse(
        localStorage.getItem(storage + 'playlists') || '[]',
      )
      if (Array.isArray(stored))
        saveLists(
          stored.filter(
            (v) =>
              typeof v?.name === 'string' &&
              typeof v.link === 'string' &&
              spotifyURL(v.link)?.includes('/playlist/'),
          ),
        )
      const saved = sessionStorage.getItem(key)
      if (saved) {
        token.current = JSON.parse(saved)
        link(token.current!)
        show(true)
      } else {
        const prev = localStorage.getItem(storage + 'music')
        if (prev) {
          load(spotifyURL(prev) || '')
          type(prev)
        }
      }
    } catch {
      warn('Allow browser storage to connect Spotify.')
    }
  }, [storage, key])
  async function access() {
    const current = token.current
    if (!current) throw Error('Connect Spotify first.')
    if (current.expires > Date.now() + 60000) return current.access
    const refresh = (renew.current ??= exchange(current.client, {
      grant_type: 'refresh_token',
      refresh_token: current.refresh,
    }))
    try {
      const fresh = await refresh
      if (!token.current) throw Error('Disconnected.')
      token.current = fresh
      sessionStorage.setItem(key, JSON.stringify(fresh))
      return fresh.access
    } finally {
      renew.current = undefined
    }
  }
  async function api(path: string, method = 'GET', body?: object) {
    const response = await fetch('https://api.spotify.com/v1/' + path, {
      method,
      headers: {
        Authorization: 'Bearer ' + (await access()),
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (!response.ok)
      throw Error(
        response.status === 403
          ? 'Check your Spotify Premium and application access.'
          : response.status === 401
            ? 'Reconnect your Spotify account.'
            : response.status === 429
              ? 'Spotify is busy. Try again later.'
              : 'Spotify could not complete this action. Try another song.',
      )
    return response.status === 204 ? null : response.json().catch(() => null)
  }
  useEffect(() => {
    if (!session) return
    let alive = true
    const fail = () => {
      if (alive)
        warn(
          'Spotify playback unavailable. Check Premium, browser support and app access.',
        )
    }
    void api('me')
      .then((profile) => {
        if (alive) setName(profile.display_name || profile.id)
      })
      .catch(fail)
    void sdk()
      .then(async (spotify) => {
        if (!alive) return
        const p = new spotify.Player({
          name: 'FuZion',
          getOAuthToken: (cb) => {
            void access().then(cb).catch(fail)
          },
        })
        player.current = p
        p.addListener('ready', ({ device_id }) => {
          if (alive) ready(device_id)
        })
        p.addListener('not_ready', () => {
          if (alive) ready('')
        })
        p.addListener('player_state_changed', (v) => {
          if (alive) setTrack(v)
        })
        for (const event of [
          'authentication_error',
          'account_error',
          'initialization_error',
          'playback_error',
        ])
          p.addListener(event, fail)
        if (!(await p.connect())) fail()
      })
      .catch(fail)
    return () => {
      alive = false
      player.current?.disconnect()
      player.current = undefined
    }
    // The SDK must survive UI changes and use the latest token via its ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session])
  async function run(action: () => Promise<void>) {
    if (busy) return
    wait(true)
    warn('')
    try {
      await action()
    } catch (e) {
      warn((e as Error).message || 'Spotify unavailable.')
    } finally {
      wait(false)
    }
  }
  function disconnect() {
    token.current = undefined
    sessionStorage.removeItem(key)
    link(null)
    ready('')
    setTrack(null)
    setName('')
    load('')
    localStorage.removeItem(storage + 'music')
    show(false)
    list([])
    type('')
    warn('')
  }
  async function control(action: string, media?: string) {
    if (!device) throw Error('Wait for the Spotify player to connect.')
    await player.current?.activateElement()
    const data = media
      ? media.startsWith('spotify:track:')
        ? { uris: [media] }
        : { context_uri: media }
      : undefined
    await api(
      'me/player/' + action + '?device_id=' + encodeURIComponent(device),
      ['next', 'previous'].includes(action) ? 'POST' : 'PUT',
      data,
    )
    show(true)
  }
  async function search(value = input) {
    const url = spotifyURL(value.trim())
    if (!session) {
      if (!url) throw Error('Paste a Spotify track, album or playlist URL.')
      load(url)
      show(true)
      localStorage.setItem(storage + 'music', url.replace('/embed/', '/'))
      return
    }
    if (url) {
      await control('play', 'spotify:' + url.split('/').slice(-2).join(':'))
      return
    }
    const data = await api(
      'search?type=track&limit=6&q=' + encodeURIComponent(input.trim()),
    )
    const tracks: Track[] = data?.tracks?.items?.filter(Boolean) || []
    list(tracks)
    if (!tracks.length) warn('No tracks found.')
  }
  function save(next: typeof playlists) {
    try {
      localStorage.setItem(storage + 'playlists', JSON.stringify(next))
      saveLists(next)
      warn('')
    } catch {
      warn('Playlist storage unavailable.')
    }
  }
  const current = track?.track_window.current_track
  return (
    <>
      <div className="spotifyHero">
        <div>
          <small>Spotify</small>
          <h3>{session ? name || 'Connected' : 'Play your music'}</h3>
          <span>
            {session
              ? device
                ? 'Player ready'
                : 'Connecting…'
              : 'Tracks, albums & playlists'}
          </span>
        </div>
        <i>
          <Music2 />
        </i>
      </div>
      {!session && (
        <div className="spotifyGuide">
          <strong>Start with a link</strong>
          <p>
            In Spotify, tap <b>⋯ → Share → Copy link</b>. Paste it below, then
            press play on the mini player. No account link needed.
          </p>
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void run(search)
        }}
      >
        <input
          aria-label="Song or Spotify link"
          placeholder={
            session
              ? 'Search tracks or paste a link'
              : 'https://open.spotify.com/…'
          }
          value={input}
          onChange={(e) => type(e.target.value)}
        />
        <div className="songActions">
          <button
            type="button"
            onClick={async () => {
              try {
                type((await navigator.clipboard.readText()).trim())
                warn('')
              } catch {
                warn('Paste the Spotify link into the field above.')
              }
            }}
          >
            <Clipboard />
            Paste
          </button>
          <button className="loadMusic" disabled={busy || !input.trim()}>
            <Play />
            {session ? 'Search or play' : 'Open player'}
          </button>
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
      {notice && <small role="status">{notice}</small>}
      {(session || embed) && (
        <button className="toggleMusic" onClick={() => show(!mini)}>
          <Headphones />
          {mini ? 'Hide' : 'Show'} mini player
        </button>
      )}
      <details className="setup musicLists">
        <summary>
          <ListMusic /> My playlists · {playlists.length}
        </summary>
        {!playlists.length && (
          <p>Save a playlist here to open it again in one tap.</p>
        )}
        {spotifyURL(input.trim())?.includes('/playlist/') && (
          <button onClick={() => setPlaylistLink(input.trim())}>
            Use the link above
          </button>
        )}
        {playlists.map((p) => (
          <div className="playlistRow" key={p.link}>
            <button
              disabled={busy}
              onClick={() => {
                type(p.link)
                void run(() => search(p.link))
              }}
            >
              <Play />
              {p.name}
            </button>
            <button
              aria-label={'Remove ' + p.name}
              onClick={() => save(playlists.filter((v) => v.link !== p.link))}
            >
              <X />
            </button>
          </div>
        ))}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const data = new FormData(e.currentTarget)
            const url = spotifyURL(String(data.get('playlist')).trim())
            if (!url?.includes('/playlist/') || !title.trim()) {
              warn('Enter a name and an open.spotify.com playlist link.')
              return
            }
            const link = url.replace('/embed/', '/')
            save([
              { name: title.trim(), link },
              ...playlists.filter((p) => p.link !== link),
            ])
            e.currentTarget.reset()
            label('')
            setPlaylistLink('')
          }}
        >
          <input
            aria-label="Playlist name"
            placeholder="Playlist name"
            value={title}
            maxLength={60}
            required
            onChange={(e) => label(e.target.value)}
          />
          <input
            aria-label="Playlist URL"
            name="playlist"
            value={playlistLink}
            onChange={(e) => setPlaylistLink(e.target.value)}
            type="url"
            placeholder="https://open.spotify.com/playlist/…"
            required
          />
          <button>Add playlist</button>
        </form>
      </details>
      {session ? (
        <button disabled={busy} onClick={disconnect}>
          Disconnect Spotify
        </button>
      ) : (
        <details className="setup linkMusic">
          <summary>Link Spotify Premium</summary>
          <p>
            Optional. Link your profile for search and playback controls. This
            needs Spotify Premium and a registered Spotify app.
          </p>
          {!configured && (
            <div className="spotifySteps">
              <h4>1. Register your app</h4>
              <p>
                Register a Web API and Web Playback SDK app in the{' '}
                <a
                  href="https://developer.spotify.com/dashboard"
                  target="_blank"
                  rel="noreferrer"
                >
                  Spotify dashboard
                </a>
                . Choose Web API and Web Playback SDK.
              </p>
              <h4>2. Set the redirect address</h4>
              <code>{uri}</code>
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(uri)
                    hint('Redirect address copied')
                  } catch {
                    hint('Select and copy the address above')
                  }
                }}
              >
                <Copy />
                Copy address
              </button>
              <h4>3. Enter your Client ID</h4>
              <label>
                Public Client ID
                <input
                  autoComplete="off"
                  value={client}
                  onChange={(e) => setClient(e.target.value.trim())}
                  placeholder="32 characters · never a secret"
                />
              </label>
            </div>
          )}
          <button
            className="primary"
            disabled={busy || !/^[a-z0-9]{32}$/i.test(client)}
            onClick={() => void run(() => authorize(client, storage))}
          >
            Link Spotify profile
          </button>
        </details>
      )}
      {results.map((t) => (
        <button
          key={t.id}
          disabled={busy || !device}
          onClick={() =>
            void run(() => control('play', 'spotify:track:' + t.id))
          }
        >
          <Play />
          {t.name} · {t.artists.map((a) => a.name).join(', ')}
        </button>
      ))}
      {(session || embed) &&
        createPortal(
          <div className={'fz miniMusic' + (mini ? ' expanded' : '')}>
            {!mini && (
              <button
                className="restore"
                aria-label="Show Spotify player"
                onClick={() => show(true)}
              >
                <Headphones />
              </button>
            )}
            <div hidden={!mini} className="musicStrip">
              {session ? (
                <>
                  <div>
                    <strong>{current?.name || 'Spotify'}</strong>
                    <small>
                      {current?.artists.map((a) => a.name).join(', ') ||
                        (device ? 'Choose a song' : 'Connecting…')}
                    </small>
                  </div>
                  {[
                    'previous',
                    track && !track.paused ? 'pause' : 'play',
                    'next',
                  ].map((action) => (
                    <button
                      key={action}
                      aria-label={'Spotify ' + action}
                      disabled={busy || !device}
                      onClick={() => void run(() => control(action))}
                    >
                      {action === 'play' ? (
                        <Play />
                      ) : action === 'pause' ? (
                        <Pause />
                      ) : action === 'previous' ? (
                        <SkipBack />
                      ) : (
                        <SkipForward />
                      )}
                    </button>
                  ))}
                </>
              ) : (
                <iframe
                  src={embed}
                  title="Spotify player"
                  allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                  height="80"
                  width="100%"
                />
              )}
              <button
                aria-label="Hide Spotify player"
                onClick={() => show(false)}
              >
                <Minus />
              </button>
              {!session && (
                <button
                  aria-label="Remove Spotify player"
                  onClick={() => {
                    load('')
                    localStorage.removeItem(storage + 'music')
                  }}
                >
                  <X />
                </button>
              )}
            </div>
            {mini && error && session && <small role="status">{error}</small>}
          </div>,
          // Keep playback mounted when the integrations panel is hidden.
          document.querySelector('main.workspace > .work') ?? document.body,
        )}
    </>
  )
}
