'use client'

import { Bell, Camera, Mic, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from './ui/dialog'

const labels = {
  messages: 'Direct messages',
  communities: 'Community messages & new members',
  updates: 'Friend requests & app updates',
  calls: 'Incoming voice & video calls',
  previews: 'Show sender and message on the lock screen',
}
const defaults = {
  messages: true,
  communities: true,
  updates: true,
  calls: true,
  previews: false,
}
type Options = typeof defaults
const storageKey = 'fuzion-push-v1'

function readChoice() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || 'null') as {
      userId: string
      preferences: Options
    } | null
    return saved
      ? { ...saved, preferences: { ...defaults, ...saved.preferences } }
      : null
  } catch {
    return null
  }
}
function remember(
  userId: string,
  preferences: Options,
  worker: ServiceWorkerRegistration,
) {
  localStorage.setItem(storageKey, JSON.stringify({ userId, preferences }))
  worker.active?.postMessage({
    type: 'release-alerts',
    enabled: preferences.updates,
  })
}
function availability() {
  if (!window.isSecureContext)
    return 'Open FuZion over HTTPS to enable device access.'
  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  if (
    ios &&
    !matchMedia('(display-mode: standalone)').matches &&
    !(navigator as Navigator & { standalone?: boolean }).standalone
  )
    return 'On iOS 16.4 or later, use Share → Add to Home Screen, then open FuZion from its icon.'
  if (!(
    'serviceWorker' in navigator &&
    'Notification' in window &&
    'PushManager' in window
  ))
    return 'This browser does not support Web Push. Try a current browser.'
  if (Notification.permission === 'denied')
    return 'Notifications blocked. Allow them in site or device settings, then reopen FuZion.'
  return ''
}
class PushError extends Error {}
async function pushRequest(
  op: 'save' | 'test' | 'remove',
  subscription: PushSubscription,
  preferences?: Options,
  userId?: string,
) {
  const { endpoint, keys } = subscription.toJSON()
  const response = await fetch('/api/push', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ op, endpoint, keys, preferences, userId }),
    keepalive: op === 'remove',
  })
  if (response.status === 409)
    throw new PushError(
      'This subscription has changed. Turn notifications off and enable them again on this device.',
    )
  if (response.status === 502)
    throw new PushError(
      'Delivery failed. Turn notifications off, enable them again and retry the test.',
    )
  if (!response.ok) throw Error('Push unavailable')
}

export async function disconnectPush() {
  try {
    localStorage.removeItem(storageKey)
  } catch {}
  const worker = await navigator.serviceWorker?.getRegistration()
  if (!worker) return
  worker.active?.postMessage({ type: 'release-alerts', enabled: false })
  worker.active?.postMessage({ type: 'preview-account', id: null })
  const subscription = await worker.pushManager?.getSubscription()
  if (subscription) {
    void pushRequest('remove', subscription).catch(() => {})
    await subscription.unsubscribe()
  }
  const alerts = await worker.getNotifications?.()
  alerts?.forEach((alert) => alert.close())
}

async function enable(userId: string, preferences: Options, restoring = false) {
  const [response] = await Promise.all([
    fetch('/api/push', { cache: 'no-store' }),
    navigator.serviceWorker.register('/sw.js', { scope: '/' }),
  ])
  if (!response.ok) throw Error('Push unavailable')
  const { key, profileId } = await response.json()
  if (!key) throw Error('Missing key')
  const worker = await navigator.serviceWorker.ready
  const applicationServerKey = Uint8Array.from(
    atob(key.replace(/-/g, '+').replace(/_/g, '/')),
    (c) => c.charCodeAt(0),
  )
  let existing = await worker.pushManager.getSubscription()
  function checkChoice() {
    if (!restoring) return
    const current = readChoice()
    if (
      current?.userId !== userId ||
      JSON.stringify(current.preferences) !== JSON.stringify(preferences)
    )
      throw Error('Device preferences changed')
  }
  checkChoice()
  const previous = existing?.options?.applicationServerKey
  if (
    existing &&
    ((existing.expirationTime != null &&
      existing.expirationTime <= Date.now()) ||
      (previous &&
        (previous.byteLength !== applicationServerKey.length ||
          new Uint8Array(previous).some(
            (v, i) => v !== applicationServerKey[i],
          ))))
  ) {
    await existing.unsubscribe()
    existing = null
  }
  const subscription =
    existing ||
    (await worker.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey,
    }))
  try {
    checkChoice()
    await pushRequest('save', subscription, preferences, userId)
    checkChoice()
    worker.active?.postMessage({
      type: 'preview-account',
      id: preferences.previews ? profileId : null,
    })
    if (!restoring) remember(userId, preferences, worker)
    return subscription
  } catch (e) {
    if (!existing) await subscription.unsubscribe()
    throw e
  }
}

export function DeviceWelcome({
  userId,
  paused,
}: {
  userId: string
  paused: boolean
}) {
  const [welcome, setWelcome] = useState(false)
  const key = 'fuzion-permissions-v1-' + userId
  useEffect(() => {
    const saved = readChoice()
    if (
      saved?.userId === userId &&
      !availability() &&
      Notification.permission === 'granted'
    ) {
      // A browser subscription can outlive its server registration.
      void enable(userId, saved.preferences, true).catch(() => {})
    } else if (saved && saved.userId !== userId) {
      void disconnectPush().catch(() => {})
    }
    try {
      if (localStorage.getItem(key)) return
    } catch {
      return
    }
    const timer = setTimeout(() => {
      if (!document.querySelector('[role="dialog"]')) setWelcome(true)
    }, 1800)
    return () => clearTimeout(timer)
  }, [key, userId])
  function dismiss() {
    try {
      localStorage.setItem(key, 'done')
    } catch {}
    setWelcome(false)
  }
  return (
    <Dialog
      open={welcome && !paused}
      onOpenChange={(value) => {
        if (!value) dismiss()
      }}
    >
      <DialogContent className="fz modal deviceWelcome">
        <div>
          <ShieldCheck className="shieldMark" />
          <DialogTitle>Set up this device</DialogTitle>
          <DialogDescription>
            Choose what FuZion can use. You can come back anytime in
            Preferences.
          </DialogDescription>
        </div>
        <PermissionPanel userId={userId} />
        <button type="button" className="primary" onClick={dismiss}>
          Continue to FuZion
        </button>
      </DialogContent>
    </Dialog>
  )
}

export function PermissionPanel({ userId }: { userId: string }) {
  const [options, setOptions] = useState<Options | null>(null)
  const [busy, setBusy] = useState(false)
  const [warning, setWarning] = useState('')
  const [notice, setNotice] = useState('')
  useEffect(() => {
    function refresh() {
      const saved = readChoice()
      const reason = availability()
      setWarning(reason)
      setOptions(
        !reason &&
          Notification.permission === 'granted' &&
          saved?.userId === userId
          ? saved.preferences
          : null,
      )
    }
    refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [userId])
  async function update(next: Options | null, test = false) {
    setBusy(true)
    setNotice('')
    try {
      if (test && next) {
        const sub = await enable(userId, next)
        await pushRequest('test', sub, undefined, userId)
        setNotice('Test sent. Check your device notifications.')
        return
      }
      if (next) {
        // Request synchronously from a tap, before doing network work.
        if (
          Notification.permission !== 'granted' &&
          (await Notification.requestPermission()) !== 'granted'
        ) {
          setWarning(availability())
          setNotice('Notifications are off.')
          return
        }
        if (readChoice()?.userId !== userId) await disconnectPush()
        await enable(userId, next)
      } else await disconnectPush()
      setOptions(next)
    } catch (err) {
      setNotice(
        err instanceof PushError
          ? err.message
          : 'Could not update notifications. Check site permissions and your connection, then try again.',
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <section
      className="devicePanel"
      aria-label="Device permissions"
      aria-busy={busy}
    >
      <div className="deviceRow">
        <Bell />
        <div>
          <strong>Notifications</strong>
          <small>
            {warning ||
              (options
                ? 'On for this device'
                : 'Get alerts even when FuZion is closed.')}
          </small>
        </div>
        {!warning && (
          <button
            disabled={busy}
            onClick={() => update(options ? null : defaults)}
          >
            {busy ? 'Saving…' : options ? 'Turn off' : 'Enable'}
          </button>
        )}
      </div>
      {options && (
        <div className="alertOptions">
          {(Object.keys(labels) as (keyof Options)[]).map((key) => (
            <label key={key}>
              <input
                type="checkbox"
                disabled={busy}
                checked={options[key]}
                onChange={(e) =>
                  update({ ...options, [key]: e.target.checked })
                }
              />
              {labels[key]}
            </label>
          ))}
          <button disabled={busy} onClick={() => update(options, true)}>
            Send test notification
          </button>
        </div>
      )}
      {notice && <small role="status">{notice}</small>}
      <MediaPermission kind="microphone" />
      <MediaPermission kind="camera" />
    </section>
  )
}

function MediaPermission({ kind }: { kind: 'microphone' | 'camera' }) {
  const mic = kind === 'microphone'
  const [state, setState] = useState<string>('prompt')
  const [checking, setChecking] = useState(false)
  useEffect(() => {
    let alive = true
    let permission: PermissionStatus | undefined
    function read() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setState('unavailable')
        return
      }
      navigator.permissions
        ?.query({ name: kind as PermissionName })
        .then((p) => {
          if (!alive) return
          permission = p
          p.onchange = () => setState(p.state)
          setState(p.state)
        })
        .catch(() => {})
    }
    read()
    window.addEventListener('focus', read)
    return () => {
      alive = false
      window.removeEventListener('focus', read)
      if (permission) permission.onchange = null
    }
  }, [kind])
  async function check() {
    setChecking(true)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: mic,
        video: !mic,
      })
      stream.getTracks().forEach((track) => track.stop())
      setState('granted')
    } catch (e) {
      setState(
        (e as DOMException).name === 'NotAllowedError' ? 'denied' : 'missing',
      )
    } finally {
      setChecking(false)
    }
  }
  return (
    <div className="deviceRow">
      {mic ? <Mic /> : <Camera />}
      <div>
        <strong>{mic ? 'Microphone' : 'Camera'}</strong>
        <small>
          {checking
            ? 'Waiting for permission…'
            : state === 'granted'
              ? 'Allowed for calls'
              : state === 'denied'
                ? 'Blocked. Allow access in site or device settings.'
                : state === 'missing'
                  ? 'Device missing or in use. Try again.'
                  : state === 'unavailable'
                    ? 'Unavailable here. Use HTTPS and a compatible browser.'
                    : mic
                      ? 'For voice and video calls.'
                      : 'For video calls only.'}
        </small>
      </div>
      {state !== 'unavailable' && (
        <button disabled={checking} onClick={check}>
          {state === 'granted'
            ? 'Check'
            : state === 'prompt'
              ? 'Allow'
              : 'Retry'}
        </button>
      )}
    </div>
  )
}
