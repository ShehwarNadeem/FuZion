// Never store sign-in pages, profile data, messages, API responses or call metadata.
// Bump the shell version for releases that should announce an app update.
const cacheName = 'fuzion-shell-v3'
const previewAccount = '/message-preview-account'
if (typeof importScripts === 'function') importScripts('/sw-envelope.js')
const preferenceCache = 'fuzion-preferences'
const updatesFlag = '/release-alerts'
const assets = ['/offline.html', '/fuzion.svg']
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) => cache.addAll(assets))
      .then(() => self.skipWaiting()),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then(async (keys) => {
      const upgrading = keys.some(
        (k) => k.startsWith('fuzion-shell-') && k !== cacheName,
      )
      await Promise.all(
        keys
          .filter((k) => k.startsWith('fuzion-shell-') && k !== cacheName)
          .map((k) => caches.delete(k)),
      )
      await self.clients.claim()
      if (
        upgrading &&
        (await caches.match(updatesFlag, { cacheName: preferenceCache })) &&
        (await self.registration.pushManager?.getSubscription())
      )
        await showAlert(
          'FuZion has been updated. Open the app to see what’s new.',
          '',
        )
    }),
  )
})
self.addEventListener('message', (event) => {
  if (event.data?.type === 'preview-account') {
    const id = event.data.id
    event.waitUntil(
      caches
        .open(preferenceCache)
        .then((cache) =>
          id
            ? cache.put(previewAccount, new Response(id))
            : cache.delete(previewAccount),
        ),
    )
    return
  }
  if (event.data?.type !== 'release-alerts') return
  event.waitUntil(
    caches
      .open(preferenceCache)
      .then((cache) =>
        event.data.enabled
          ? cache.put(updatesFlag, new Response('on'))
          : cache.delete(updatesFlag),
      ),
  )
})

function destination(route) {
  return typeof route === 'string' &&
    /^\?(?:(?:community|chat)=[\da-f-]{36}|requests=1)$/i.test(route)
    ? route
    : ''
}
function showAlert(body, route, title = 'FuZion', call = '') {
  return self.registration.showNotification(title, {
    body,
    icon: '/icon-192.png',
    tag: call ? 'call-' + call : route || 'fuzion',
    ...(call
      ? {
          vibrate: [350, 180, 350, 180, 350],
          actions: [{ action: 'view', title: 'View call' }],
        }
      : {}),
    renotify: true,
    data: { route },
  })
}
// Do not create or replace keys in the worker. A missing key means a generic alert.
function storedKey(owner) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('fuzion-device-v1', 1)
    open.onupgradeneeded = () => open.transaction.abort()
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      try {
        const read = db.transaction('keys').objectStore('keys').get(owner)
        read.onsuccess = () => resolve(read.result)
        read.onerror = () => reject(read.error)
      } catch (e) {
        reject(e)
      } finally {
        db.close()
      }
    }
  })
}
async function previewText(preview, route) {
  const { owner, clientId, actor, id } = preview
  const allowed = await caches.match(previewAccount, {
    cacheName: preferenceCache,
  })
  if (!allowed || (await allowed.text()) !== owner) return
  const secret = await storedKey(owner)
  if (!secret) return
  let packet = preview.packet
  if (!packet && Number.isInteger(id)) {
    const r = await fetch('/api/push/preview?id=' + id, {
      cache: 'no-store',
      credentials: 'same-origin',
      signal: AbortSignal.timeout(2500),
    })
    if (!r.ok) return
    packet = await r.text()
  }
  const data = self.openEnvelope(secret, packet)
  const scope = route.startsWith('?community=')
    ? 'room:' + route.slice(11)
    : 'dm:' + [owner, actor].sort().join(':')
  if (
    data.author !== actor ||
    data.context !== 'message:' + clientId ||
    data.scope !== scope
  )
    return
  if (data.body.file) return 'Sent an attachment'
  if (typeof data.body.text !== 'string') return
  const text = data.body.text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
  return (
    (data.body.sticker ? 'Sticker · ' : '') +
    text.slice(0, 150) +
    (text.length > 150 ? '…' : '')
  )
}
async function notify(payload) {
  const route = destination(payload?.route)
  if (payload?.call && payload.expires < Date.now())
    return showAlert('You missed a call.', route)
  if (payload?.preview && route) {
    try {
      const text = await previewText(payload.preview, route)
      if (text)
        return showAlert(
          text,
          route,
          payload.preview.name +
            (route.startsWith('?community=') ? ' · Community' : ' · FuZion'),
        )
    } catch {}
  }
  return showAlert(
    payload?.body || 'New activity on FuZion.',
    route,
    payload?.title,
    payload?.call,
  )
}
self.addEventListener('push', (event) => {
  let payload
  try {
    payload = event.data.json()
  } catch {}
  event.waitUntil(notify(payload))
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const route = destination(event.notification.data?.route)
  event.waitUntil(
    (async () => {
      const tabs = await self.clients.matchAll({ type: 'window' })
      const tab = tabs.find((client) => new URL(client.url).pathname === '/')
      if (tab) {
        try {
          await tab.focus()
          if (route) tab.postMessage({ type: 'notification', route })
          return
        } catch {}
      }
      await self.clients.openWindow('/' + route)
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  const url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== location.origin) return
  if (req.mode === 'navigate' && !url.pathname.startsWith('/api/')) {
    event.respondWith(fetch(req).catch(() => caches.match('/offline.html')))
  } else if (assets.includes(url.pathname)) {
    event.respondWith(fetch(req).catch(() => caches.match(url.pathname)))
  }
})
