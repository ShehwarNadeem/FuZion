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
        TTL: 3600,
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

type Event = 'message' | 'community' | 'joined' | 'request' | 'accepted'
const descriptions: Record<Event, string> = {
  message: 'You have a new direct message.',
  community: 'New message in your community.',
  joined: 'A new member joined your community.',
  request: 'You have a new friend request.',
  accepted: 'Your friend request was accepted.',
}

async function broadcast(event: Event, actor: string, target: string) {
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
          ...(event === 'message' ? { messages: true } : { updates: true }),
        },
  })
  const route = room
    ? '?community=' + target
    : event === 'request'
      ? '?requests=1'
      : '?chat=' + actor
  // Only generic text and a navigation target leave FuZion. No names or chat content.
  for (let i = 0; i < subscriptions.length; i += 12)
    await Promise.all(
      subscriptions
        .slice(i, i + 12)
        .map((sub) => deliver(sub, { body: descriptions[event], route })),
    )
}

export function notifyDevices(event: Event, actor: string, target: string) {
  if (!pushKey || actor === target) return
  waitUntil(
    broadcast(event, actor, target).catch(() =>
      console.warn('Push dispatch unavailable'),
    ),
  )
}
