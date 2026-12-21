'use client'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { Moon, PictureInPicture2 } from 'lucide-react'

type NearSensor = EventTarget & { near: boolean; start(): void; stop(): void }
type Video = HTMLVideoElement & {
  webkitSetPresentationMode?: (value: string) => void
  webkitSupportsPresentationMode?: (value: string) => boolean
}
type SessionControls = MediaSession & {
  setMicrophoneActive?: (value: boolean) => void
  setCameraActive?: (value: boolean) => void
}

export function CallMobile({
  connected,
  muted,
  mode,
  remoteVideo,
  remote,
  canvas,
  backup,
  output,
  peer,
  finish,
  toggle,
  notice,
  resume,
}: {
  connected: boolean
  muted: boolean
  mode: string
  remoteVideo: boolean
  remote: RefObject<HTMLVideoElement>
  canvas: RefObject<HTMLCanvasElement>
  backup: boolean
  output: string
  peer: string
  finish: () => void
  toggle: () => void
  notice: (s: string) => void
  resume: () => void
}) {
  const [manual, cover] = useState(false)
  const [near, proximity] = useState(false)
  const [pip, available] = useState(false)
  const fallback = useRef<HTMLVideoElement>(null)
  const handlers = useRef({ finish, toggle, resume })
  handlers.current = { finish, toggle, resume }
  const voice = !remoteVideo && !mode
  // Keep visible video and presentations awake. Browsers release the lock when hidden.
  useEffect(() => {
    if (voice || !connected || !navigator.wakeLock) return
    let lock: WakeLockSentinel | undefined,
      disposed = false,
      requesting = false
    async function acquire() {
      if (document.hidden || disposed || requesting || (lock && !lock.released))
        return
      requesting = true
      try {
        lock = await navigator.wakeLock.request('screen')
        if (disposed || document.hidden) await lock.release()
      } catch {
        /* Power-saving policies can deny a screen lock. */
      } finally {
        requesting = false
      }
    }
    document.addEventListener('visibilitychange', acquire)
    void acquire()
    return () => {
      disposed = true
      document.removeEventListener('visibilitychange', acquire)
      void lock?.release().catch(() => {})
    }
  }, [voice, connected])
  const auto =
    connected &&
    voice &&
    !/speaker|headset|headphone|bluetooth|earbuds|airpods/i.test(output)
  useEffect(() => {
    if (!auto) return
    const Sensor = (
      window as Window & { ProximitySensor?: new () => NearSensor }
    ).ProximitySensor
    let sensor: NearSensor | undefined
    function setNear(e: Event) {
      const value = e as Event & { near?: boolean; value?: number }
      if (typeof value.near === 'boolean') proximity(value.near)
      else if (typeof value.value === 'number')
        proximity(value.value >= 0 && value.value < 5)
    }
    const read = () => proximity(sensor?.near === true)
    const fail = () => proximity(false)
    if (Sensor) {
      try {
        sensor = new Sensor()
        sensor.addEventListener('reading', read)
        sensor.addEventListener('error', fail)
        sensor.start()
      } catch {
        fail()
      }
    }
    window.addEventListener('userproximity', setNear)
    window.addEventListener('deviceproximity', setNear)
    return () => {
      sensor?.removeEventListener('reading', read)
      sensor?.removeEventListener('error', fail)
      sensor?.stop()
      window.removeEventListener('userproximity', setNear)
      window.removeEventListener('deviceproximity', setNear)
      proximity(false)
    }
  }, [auto])
  useEffect(() => {
    if (!connected || !voice) cover(false)
  }, [connected, voice])
  useEffect(() => {
    if (!connected) return
    const resume = () => {
      if (!document.hidden) handlers.current.resume()
    }
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('pageshow', resume)
    const session = navigator.mediaSession
    const actions = {
      hangup: () => handlers.current.finish(),
      togglemicrophone: () => handlers.current.toggle(),
    }
    const keys = Object.keys(actions) as (keyof typeof actions)[]
    if (session) {
      try {
        session.metadata = new MediaMetadata({
          title: 'FuZion call',
          artist: peer,
          artwork: [
            { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          ],
        })
        session.playbackState = 'playing'
      } catch {}
      for (const key of keys)
        try {
          session.setActionHandler(key as MediaSessionAction, actions[key])
        } catch {}
    }
    return () => {
      window.removeEventListener('pageshow', resume)
      document.removeEventListener('visibilitychange', resume)
      if (!session) return
      for (const key of keys)
        try {
          session.setActionHandler(key as MediaSessionAction, null)
        } catch {}
      try {
        session.metadata = null
        session.playbackState = 'none'
      } catch {}
    }
  }, [connected, peer])
  useEffect(() => {
    if (!connected) return
    const session = navigator.mediaSession as SessionControls | undefined
    try {
      session?.setMicrophoneActive?.(!muted)
      session?.setCameraActive?.(mode === 'camera')
    } catch {}
    return () => {
      try {
        session?.setMicrophoneActive?.(false)
        session?.setCameraActive?.(false)
      } catch {}
    }
  }, [connected, mode, muted])
  useEffect(() => {
    if (!connected || !remoteVideo) return
    const video = (backup ? fallback.current : remote.current) as Video | null
    if (!video) return
    let capture: MediaStream | undefined
    if (backup) {
      try {
        capture = canvas.current?.captureStream?.(15)
        if (!capture) return
        video.srcObject = capture
        void video.play().catch(() => {})
      } catch {
        return
      }
    }
    const check = () =>
      available(
        !!(
          document.pictureInPictureEnabled ||
          video.webkitSupportsPresentationMode?.('picture-in-picture')
        ),
      )
    check()
    video.addEventListener('loadedmetadata', check)
    async function enter() {
      if (!video || document.pictureInPictureElement === video) return
      if (document.pictureInPictureEnabled)
        await video.requestPictureInPicture()
      else video.webkitSetPresentationMode?.('picture-in-picture')
    }
    const autoPip = 'enterpictureinpicture' as MediaSessionAction
    try {
      navigator.mediaSession?.setActionHandler(
        autoPip,
        () => void enter().catch(() => {}),
      )
    } catch {}
    return () => {
      available(false)
      video.removeEventListener('loadedmetadata', check)
      try {
        navigator.mediaSession?.setActionHandler(autoPip, null)
      } catch {}
      if (document.pictureInPictureElement === video)
        void document.exitPictureInPicture().catch(() => {})
      if (capture) {
        capture.getTracks().forEach((t) => t.stop())
        video.srcObject = null
      }
    }
  }, [backup, connected, remoteVideo, remote, canvas])
  async function mini() {
    const video = (backup ? fallback.current : remote.current) as Video | null
    if (!video) return
    try {
      if (document.pictureInPictureElement === video)
        await document.exitPictureInPicture()
      else if (document.pictureInPictureEnabled)
        await video.requestPictureInPicture()
      else video.webkitSetPresentationMode?.('picture-in-picture')
    } catch {
      notice('Picture-in-picture is unavailable for this video.')
    }
  }
  const last = useRef(0)
  return (
    <>
      <video
        ref={fallback}
        muted
        playsInline
        className="pipSource"
        aria-hidden
      />
      {connected && voice && (
        <button
          className="callUtility"
          onClick={() => cover(true)}
          aria-label="Hide screen for earpiece"
        >
          <Moon />
          Hide screen
        </button>
      )}
      {pip && remoteVideo && (
        <button
          className="callUtility pipButton"
          onClick={() => void mini()}
          aria-label="Picture in picture"
        >
          <PictureInPicture2 />
          Mini view
        </button>
      )}
      {(manual || near) && (
        <button
          className="earCover"
          aria-label="Double tap to show call controls"
          onClick={(e) => {
            if (e.detail === 0 || Date.now() - last.current < 450) {
              cover(false)
              proximity(false)
            }
            last.current = Date.now()
          }}
        >
          Double tap to show controls
        </button>
      )}
    </>
  )
}
