import { waitUntil } from '@vercel/functions'
import { sendNotification } from 'web-push'
import type { PushSubscription } from '@prisma/client'
import { db } from './db'

const publicKey = process.env.VAPID_PUBLIC_KEY?.trim()
const privateKey = process.env.VAPID_PRIVATE_KEY?.trim()
export const pushKey = publicKey && privateKey ? publicKey : null

// Endpoints are supplied by the browser. Never turn this into a general URL relay.
export function supportedEndpoint(value: string) {
  try {
    const url = new URL(value)
    return (
      url.protocol === 'https:' &&
      !url.port &&
      !url.username &&
      !url.password &&
      !url.hash &&
      url.pathname.length > 1 &&
      (url.hostname === 'fcm.googleapis.com' ||
        url.hostname === 'updates.push.services.mozilla.com' ||
        url.hostname.endsWith('.push.apple.com') ||
        url.hostname.endsWith('.notify.windows.com') ||
        url.hostname.endsWith('.push.microsoft.com'))
    )
  } catch {
    return false
  }
}

type Alert = {
  body: string
  route: string
  title?: string
  call?: string
  expires?: number
  preview?: {
    owner: string
    actor: string
    clientId: string
    packet?: string
    id: number
    name: string
  }
}

export async function deliver(row: PushSubscription, alert: Alert) {
  if (!publicKey || !privateKey || !supportedEndpoint(row.endpoint))
    return false
  const { endpoint, auth, p256dh, profileId } = row
  try {
    await sendNotification(
      { endpoint, keys: { auth, p256dh } },
      JSON.stringify(alert),
      {
        TTL: alert.call ? 35 : 3600,
        timeout: 6000,
        urgency: 'high',
        vapidDetails: {
          subject: 'https://fuzion-chat.vercel.app',
          publicKey,
          privateKey,
        },
      },
    )
    return true
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode
    if (status === 404 || status === 410)
      await db.pushSubscription.deleteMany({
        where: { endpoint, profileId, auth },
      })
    else {
      const code = (e as { code?: string }).code
      console.warn(
        'Push delivery failed',
        status ??
          (code && /^[A-Z_0-9]{2,32}$/.test(code)
            ? code
            : e instanceof Error
              ? e.name
              : 'transport'),
      )
    }
    return false
  }
}

type Details = {
  call?: string
  video?: boolean
  name: string
  message?: {
    id: number
    clientId: string
    packet: NonNullable<ReturnType<typeof import('./events').parsePacket>>
    devices: { profileId: string; key: string }[]
  }
}
type Event =
  'call' | 'message' | 'community' | 'joined' | 'request' | 'accepted'
const descriptions: Record<Event, string> = {
  call: 'Incoming call',
  message: 'You have a new direct message.',
  community: 'New message in your community.',
  joined: 'A new member joined your community.',
  request: 'You have a new friend request.',
  accepted: 'Your friend request was accepted.',
}

async function broadcast(
  event: Event,
  actor: string,
  target: string,
  details?: Details,
) {
  const room = event === 'community' || event === 'joined'
  const subscriptions = await db.pushSubscription.findMany({
    where: room
      ? {
          communities: true,
          profileId: { not: actor },
          profile: { members: { some: { serverId: target } } },
        }
      : {
          profileId: target,
          ...(event === 'message'
            ? { messages: true }
            : event === 'call'
              ? { calls: true }
              : { updates: true }),
        },
  })
  const route = room
    ? '?community=' + target
    : event === 'request'
      ? '?requests=1'
      : '?chat=' + actor
  function alert(sub: PushSubscription): Alert {
    const base: Alert = { body: descriptions[event], route }
    if (event === 'call' && details?.call) {
      return {
        ...base,
        title: 'FuZion · ' + (details.video ? 'Video call' : 'Voice call'),
        body: details.name.slice(0, 80) + ' is calling',
        call: details.call,
        expires: Date.now() + 35000,
      }
    }
    if (sub.previews && details?.message) {
      const { id, clientId, packet, devices } = details.message
      const k = Object.fromEntries(
        devices
          .filter((d) => d.profileId === sub.profileId)
          .map((d) => [d.key, packet.k[d.key]]),
      )
      base.preview = {
        id,
        owner: sub.profileId,
        name: details.name.slice(0, 60),
        actor,
        clientId,
        packet: 'fz1:' + JSON.stringify({ ...packet, k }),
      }
      // Leave space for Web Push framing. The worker can fetch large ciphertext when signed in.
      if (Buffer.byteLength(JSON.stringify(base)) > 3400)
        delete base.preview.packet
    }
    return base
  }
  for (let i = 0; i < subscriptions.length; i += 12)
    await Promise.all(
      subscriptions.slice(i, i + 12).map((sub) => deliver(sub, alert(sub))),
    )
}

export function notifyDevices(
  event: Event,
  actor: string,
  target: string,
  details?: Details,
) {
  if (!pushKey || actor === target) return
  waitUntil(
    broadcast(event, actor, target, details).catch(() =>
      console.warn('Push dispatch unavailable'),
    ),
  )
}
