// Never store sign-in pages, profile data, messages, API responses or call metadata.
// Bump the shell version for releases that should announce an app update.
const cacheName = 'fuzion-shell-v2'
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
function showAlert(body, route) {
  return self.registration.showNotification('FuZion', {
    body,
    icon: '/icon-192.png',
    tag: route || 'fuzion',
    renotify: true,
    data: { route },
  })
}
self.addEventListener('push', (event) => {
  let payload
  try {
    payload = event.data.json()
  } catch {}
  event.waitUntil(
    showAlert(
      payload?.body || 'New activity on FuZion.',
      destination(payload?.route),
    ),
  )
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
