import { encode, decode, bytes, seal, unseal } from './envelope'
import nacl from 'tweetnacl'
import { api, ChatMessage, Thread } from './social'

type Pair = ReturnType<typeof nacl.box.keyPair>
export type Device = { key: string; profileId: string }
const identities = new Map<string, Promise<Pair>>()
function identity(id: string) {
  const found = identities.get(id)
  if (found) return found
  const task = new Promise<Pair>((resolve, reject) => {
    const req = indexedDB.open('fuzion-device-v1', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('keys')
    req.onerror = () => reject(Error('Device storage unavailable.'))
    req.onsuccess = () => {
      const db = req.result
      const tx = db.transaction('keys', 'readwrite')
      const keys = tx.objectStore('keys')
      const read = keys.get(id)
      let pair: Pair
      read.onsuccess = () => {
        pair = read.result
          ? nacl.box.keyPair.fromSecretKey(read.result)
          : nacl.box.keyPair()
        if (!read.result) keys.add(pair.secretKey, id)
      }
      tx.oncomplete = () => {
        db.close()
        resolve(pair)
      }
      tx.onabort = () => {
        db.close()
        reject(Error('Could not save device key.'))
      }
    }
  })
  identities.set(id, task)
  return task
}
// Keep AI secrets bound to this account, device and connection revision.
export async function assistantVault(
  me: string,
  version: string,
  value?: unknown,
) {
  const pair = await identity(me)
  const key = 'fuzion-assistant:' + me
  if (value !== undefined) {
    localStorage.setItem(
      key,
      seal(pair, [encode(pair.publicKey)], { me, version, value }),
    )
    return
  }
  const stored = localStorage.getItem(key)
  if (!stored) return null
  const data = unseal(pair, stored)
  return data.me === me && data.version === version ? data.value : null
}
// Diary entries stay on this browser and are sealed to this profile's local key.
export async function diaryEntry(
  me: string,
  day: string,
  save?: { text: string; mood: string },
) {
  const pair = await identity(me)
  const key = 'fuzion-diary:' + me + ':' + day
  if (save) {
    localStorage.setItem(
      key,
      seal(pair, [encode(pair.publicKey)], { ...save, day }),
    )
    return save
  }
  const stored = localStorage.getItem(key)
  if (!stored) return { text: '', mood: '' }
  const value = unseal(pair, stored)
  if (
    value.day !== day ||
    typeof value.text !== 'string' ||
    typeof value.mood !== 'string'
  )
    throw Error('Invalid entry')
  return { text: value.text as string, mood: value.mood as string }
}
const registrations = new Map<string, Promise<void>>()
export function register(id: string) {
  const task =
    registrations.get(id) ??
    identity(id)
      .then((pair) => api('register', { key: encode(pair.publicKey) }))
      .catch((e) => {
        registrations.delete(id)
        throw e
      })
  registrations.set(id, task)
  return task
}
const directory = new Map<string, { until: number; value: Promise<Device[]> }>()
function scope(me: string, t: Thread) {
  return t.community ? 'room:' + t.id : 'dm:' + [me, t.id].sort().join(':')
}
// The first page already contains the authorized public keys. Reading
// history must not wait for the separate registration of a new device.
export function primeDevices(me: string, t: Thread, devices: Device[]) {
  directory.set(me + '|' + scope(me, t), {
    until: Date.now() + 30000,
    value: Promise.resolve(devices),
  })
}

const fetching = new Map<string, Promise<Device[]>>()
export async function deviceList(me: string, t: Thread, force = false) {
  const id = me + '|' + scope(me, t)
  const saved = directory.get(id)
  if (!force && saved && saved.until > Date.now()) return saved.value
  const pending = fetching.get(id)
  if (pending) return pending
  const value = register(me).then(() =>
    api<Device[]>(
      'devices',
      t.community ? { community: t.id } : { peer: t.id },
    ),
  )
  fetching.set(id, value)
  try {
    const devices = await value
    primeDevices(me, t, devices)
    return devices
  } finally {
    fetching.delete(id)
  }
}
export async function encrypt(
  me: string,
  thread: Thread,
  context: string,
  body: unknown,
  refresh = false,
  mediaKeys?: [string, string],
) {
  let devices = await deviceList(me, thread, refresh)
  const pair = await identity(me)
  if (!devices.some((d) => d.key === encode(pair.publicKey)))
    devices = await deviceList(me, thread, true)
  if (!thread.community && !devices.some((d) => d.profileId === thread.id)) {
    directory.delete(me + '|' + scope(me, thread))
    throw Error(
      'Your friend must open the updated app first. Retry after they sign in.',
    )
  }
  if (!devices.some((d) => d.key === encode(pair.publicKey)))
    throw Error('Device key missing. Reload FuZion.')
  return seal(
    pair,
    devices.map((d) => d.key),
    { author: me, scope: scope(me, thread), context, body, mediaKeys },
  )
}
export async function decrypt(
  me: string,
  t: Thread,
  author: string,
  context: string,
  text: string,
  readKeys?: (keys: [string, string]) => void,
) {
  if (!text.startsWith('fz1:')) throw Error('Unencrypted payload.')
  const sender = JSON.parse(text.slice(4)).s
  const belongs = (d: Device) => d.profileId === author && d.key === sender
  const devices = await deviceList(me, t)
  if (!devices.some(belongs) && !(await deviceList(me, t, true)).some(belongs))
    throw Error('Unrecognized device.')
  const payload = unseal(await identity(me), text)
  if (
    payload.context !== context ||
    payload.author !== author ||
    payload.scope !== scope(me, t)
  )
    throw Error('Wrong conversation.')
  if (
    Array.isArray(payload.mediaKeys) &&
    payload.mediaKeys.length === 2 &&
    payload.mediaKeys.every(
      (s: unknown) => typeof s === 'string' && /^[A-Za-z0-9+/]{43}=$/.test(s),
    )
  )
    readKeys?.(payload.mediaKeys)
  return payload.body
}
export async function readable(
  me: string,
  t: Thread,
  m: ChatMessage,
): Promise<ChatMessage> {
  if (!m.text.startsWith('fz1:')) return m
  try {
    const body = await decrypt(
      me,
      t,
      m.author.id,
      'message:' + m.clientId,
      m.text,
    )
    if (
      typeof body.text !== 'string' ||
      body.text.length > 2000 ||
      (body.file &&
        (typeof body.file.name !== 'string' ||
          typeof body.file.secret !== 'string' ||
          typeof body.file.nonce !== 'string' ||
          !Number.isInteger(body.file.size)))
    )
      throw Error()
    return {
      ...m,
      text: body.text,
      modelCard: body.modelCard,
      sticker: !!body.sticker,
      file: body.file,
      secure: true,
    }
  } catch {
    return {
      ...m,
      text: 'Encrypted on another device or unable to verify.',
      locked: true,
    }
  }
}
export async function packFile(file: File) {
  if (file.size > 2 * 1024 * 1024) throw Error('Choose a file up to 2 MB.')
  const secret = nacl.randomBytes(32),
    nonce = nacl.randomBytes(24)
  return {
    file: {
      name: file.name,
      size: file.size,
      secret: encode(secret),
      nonce: encode(nonce),
    },
    attachment: encode(
      nacl.secretbox(new Uint8Array(await file.arrayBuffer()), nonce, secret),
    ),
  }
}
export async function download(t: Thread, m: ChatMessage) {
  if (!m.file) return
  const { attachment } = await api<{ attachment: string }>('download', {
    messageId: m.id,
    ...(t.community ? { community: t.id } : { peer: t.id }),
  })
  const clear = nacl.secretbox.open(
    decode(attachment),
    decode(m.file.nonce),
    decode(m.file.secret),
  )
  if (!clear) throw Error('File verification failed.')
  const a = document.createElement('a')
  a.download = m.file.name.replace(/[\\/]/g, '_')
  a.href = URL.createObjectURL(
    new Blob([clear], { type: 'application/octet-stream' }),
  )
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
export async function verification(me: string, t: Thread) {
  const devices = await deviceList(me, t, true)
  const hash = await crypto.subtle.digest(
    'SHA-256',
    bytes(
      devices
        .map((d) => d.profileId + ':' + d.key)
        .sort()
        .join('|'),
    ),
  )
  return Array.from(new Uint8Array(hash))
    .slice(0, 16)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .match(/.{4}/g)
    ?.join(' ')
}
