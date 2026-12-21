import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

import nacl from 'tweetnacl'
import { encode, seal, unseal } from '../lib/envelope.ts'

function worker(tabs = [], secret) {
  const events = {},
    shown = [],
    opened = [],
    flags = new Map()
  const cache = {
    put: (k, v) => flags.set(k, v),
    delete: (k) => flags.delete(k),
  }
  const self = {
    openEnvelope: (key, packet) =>
      unseal(nacl.box.keyPair.fromSecretKey(key), packet),
    addEventListener: (name, handler) => {
      events[name] = handler
    },
    registration: {
      showNotification: (title, options) => shown.push({ title, ...options }),
      pushManager: { getSubscription: async () => ({}) },
    },
    clients: {
      matchAll: async () => tabs,
      openWindow: (url) => opened.push(url),
      claim: async () => {},
    },
  }
  const caches = {
    open: async () => cache,
    match: async (k) => flags.get(k),
    keys: async () => ['fuzion-shell-old'],
    delete: async () => true,
  }
  runInNewContext(
    readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'),
    {
      self,
      URL,
      Response,
      caches,
      indexedDB: {
        open: () => {
          const read = { result: secret }
          const request = {
            result: {
              close() {},
              transaction: () => ({
                objectStore: () => ({
                  get() {
                    queueMicrotask(() => read.onsuccess())
                    return read
                  },
                }),
              }),
            },
          }
          queueMicrotask(() => request.onsuccess())
          return request
        },
      },
    },
  )
  function send(name, event = {}) {
    let promise
    events[name]({
      ...event,
      waitUntil: (p) => {
        promise = Promise.resolve(p)
      },
    })
    return promise
  }
  return { send, shown, opened }
}
const chat = '?chat=05b889ae-63bd-45cb-8eb3-f26b79fe1265'

test('push opens the intended chat and never follows arbitrary URLs', async () => {
  const { send, shown, opened } = worker()
  for (const route of [
    chat,
    chat.replace('chat', 'community'),
    '?requests=1',
    '//example.com',
  ]) {
    await send('push', {
      data: { json: () => ({ route, body: 'New message' }) },
    })
    const alert = shown.at(-1)
    assert.equal(alert.title, 'FuZion')
    assert.equal(alert.renotify, true)
    assert.ok(alert.tag)
    await send('notificationclick', { notification: { ...alert, close() {} } })
  }
  assert.deepEqual(opened, [
    '/' + chat,
    '/' + chat.replace('chat', 'community'),
    '/?requests=1',
    '/',
  ])
})

test('notification click reuses a running window without reloading it', async () => {
  let focused = 0
  const messages = []
  const { send, opened } = worker([
    {
      url: 'https://example.test/',
      focus: async () => focused++,
      postMessage: (m) => messages.push(m),
    },
  ])
  await send('notificationclick', {
    notification: { data: { route: chat }, close() {} },
  })
  assert.equal(focused, 1)
  assert.equal(messages[0].route, chat)
  assert.equal(opened.length, 0)
})

test('release alerts respect the device preference', async () => {
  const { send, shown } = worker()
  await send('activate')
  assert.equal(shown.length, 0)
  for (const enabled of [true, false]) {
    await send('message', { data: { type: 'release-alerts', enabled } })
    await send('activate')
    assert.equal(shown.length, 1)
  }
})
test('preview decryption requires device opt-in and checks account, author and message context', async () => {
  const user = nacl.box.keyPair(),
    sender = nacl.box.keyPair()
  const { send, shown } = worker([], user.secretKey)
  const actor = chat.slice(6),
    owner = 'device-user'
  const packet = seal(sender, [encode(user.publicKey)], {
    author: actor,
    scope: 'dm:' + actor + ':' + owner,
    context: 'message:1',
    body: { text: '**Time** for tea!' },
  })
  const preview = { owner, actor, clientId: '1', packet, name: 'Robin' }
  const push = async (overrides) => {
    await send('push', {
      data: {
        json: () => ({
          route: chat,
          body: 'New message',
          preview: { ...preview, ...overrides },
        }),
      },
    })
    return shown.at(-1)
  }
  assert.equal((await push()).body, 'New message')
  await send('message', { data: { type: 'preview-account', id: owner } })
  assert.equal((await push()).body, 'Time for tea!')
  for (const change of [
    { actor: 'other' },
    { clientId: '2' },
    { owner: 'other' },
    { packet: 'broken' },
  ])
    assert.equal((await push(change)).body, 'New message')
  await send('message', { data: { type: 'preview-account', id: null } })
  assert.equal((await push()).body, 'New message')
})
test('call push alerts open the caller and label expired invites as missed', async () => {
  const { send, shown } = worker()
  const push = (expires) =>
    send('push', {
      data: {
        json: () => ({
          route: chat,
          title: 'FuZion · Voice call',
          call: 'id',
          expires,
          body: 'Robin is calling',
        }),
      },
    })
  await push(Date.now() + 30000)
  assert.equal(shown.at(-1).tag, 'call-id')
  assert.equal(shown.at(-1).data.route, chat)
  await push(Date.now() - 1)
  assert.match(shown.at(-1).body, /missed/)
})
