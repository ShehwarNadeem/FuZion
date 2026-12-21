import { deviceKey, validPacket, publish } from './events'
import { notifyDevices } from './push'
import { db } from './db'
import { createHash, randomBytes, randomUUID } from 'crypto'
import { inbox } from './inbox'
import { topics, emojis } from './social'
import { NextResponse } from 'next/server'
import { z } from 'zod'

export const input = z.object({
  op: z.string(),
  summary: z.boolean().optional(),
  key: deviceKey.optional(),
  attachment: z
    .string()
    .max(2800000)
    .regex(/^[A-Za-z0-9+/]+=*$/)
    .optional(),
  topic: z.enum(topics).optional(),
  clientId: z.string().uuid().optional(),
  duration: z.union([z.literal(1), z.literal(4), z.literal(12)]).optional(),
  messageId: z.number().int().positive().optional(),
  emoji: z.enum(emojis).optional(),
  remove: z.boolean().optional(),
  firstId: z.number().int().positive().optional(),
  icon: z
    .string()
    .max(35000)
    .regex(/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/)
    .optional(),
  after: z.number().int().positive().optional(),
  peer: z.string().uuid().optional(),
  community: z.string().uuid().optional(),
  call: z.string().uuid().optional(),
  video: z.boolean().optional(),
  text: z.string().trim().max(130000).optional(),
  sticker: z.boolean().optional(),
  sdp: z.string().startsWith('fz1:').max(180000).optional(),
  before: z.number().int().positive().optional(),
})
const person = { id: true, name: true, imageUrl: true } as const
const ok = (v: unknown = {}) => NextResponse.json(v)
const fail = (error = 'That action is unavailable.') =>
  NextResponse.json({ error }, { status: 400 })
export async function runAction(
  me: string,
  data: unknown,
  resolveUsername: (name: string) => Promise<string | null>,
  author?: { id: string; name: string; imageUrl: string },
) {
  const parsed = input.safeParse(data)
  if (!parsed.success) return fail('Check your details and try again.')
  const { op, peer, community, call, text, video, sdp, before } = parsed.data
  if ((peer && community) || (op !== 'send' && text && text.length > 2000))
    return fail()
  const now = new Date()
  if (op === 'register' && parsed.data.key) {
    const key = parsed.data.key
    const row = await db.device.upsert({
      where: { key },
      create: { key, profileId: me },
      update: {},
    })
    return row.profileId === me ? ok() : fail()
  }
  if (op === 'presence') {
    await db.profile.update({ where: { id: me }, data: { seenAt: now } })
    return ok()
  }
  const { duration, messageId, emoji, remove, firstId } = parsed.data
  if (
    op === 'activity' &&
    text !== undefined &&
    text.length <= 58 &&
    duration
  ) {
    await db.profile.update({
      where: { id: me },
      data: {
        activity: text || null,
        activityUntil: text
          ? new Date(now.getTime() + duration * 3600000)
          : null,
      },
    })
    return ok()
  }
  if (op === 'request' && text) {
    const legacy = z.string().uuid().safeParse(text).success
    const username = text.replace(/^@/, '').toLowerCase()
    if (!legacy && !/^[a-z0-9_.-]{1,64}$/.test(username))
      return fail('Enter a username like @nova.')
    const userId = legacy ? null : await resolveUsername(username)
    if (!legacy && !userId) return fail('Check the username and try again.')
    const other = await db.profile.findFirst({
      where: userId ? { userId } : { id: text },
      select: { id: true },
    })
    if (!other || other.id === me)
      return fail('No other member found. Check their username.')
    const id = [me, other.id].sort().join(':')
    const added = await db.friendship.createMany({
      data: [{ id, senderId: me, receiverId: other.id }],
      skipDuplicates: true,
    })
    if (added.count) {
      notifyDevices('request', me, other.id)
      return ok()
    }
    const row = await db.friendship.findUniqueOrThrow({ where: { id } })
    if (row.accepted) return fail('You are already friends.')
    if (row.receiverId === me)
      return fail('You already have a request from this person.')
    return ok()
  }
  if (op === 'discover') {
    return ok(
      await db.server.findMany({
        where: {
          topic: parsed.data.topic ?? { not: null },
          ...(text
            ? {
                name: {
                  contains: text.replace(/[\\%_]/g, '\\$&'),
                  mode: 'insensitive',
                },
              }
            : {}),
        },
        select: {
          id: true,
          name: true,
          topic: true,
          _count: { select: { members: true } },
        },
        orderBy: [{ members: { _count: 'desc' } }, { name: 'asc' }],
        take: 50,
      }),
    )
  }
  if (op === 'create' && text && text.length <= 48) {
    return ok(
      await db.server.create({
        data: {
          profileId: me,
          name: text,
          topic: parsed.data.topic,
          imageUrl: parsed.data.icon || '',
          inviteCode: randomUUID(),
          members: { create: { profileId: me, role: 'ADMIN' } },
          channels: { create: { profileId: me, name: 'general' } },
        },
        select: { id: true },
      }),
    )
  }
  if ((op === 'join' && text) || (op === 'joinPublic' && community)) {
    const room = await db.server.findFirst({
      where:
        op === 'joinPublic'
          ? { id: community, topic: { not: null } }
          : { inviteCode: text },
      select: { id: true },
    })
    if (!room) return fail('Invalid community invite code.')
    const key = { profileId: me, serverId: room.id }
    const joined = await db.member.createMany({
      data: [key],
      skipDuplicates: true,
    })
    if (joined.count) notifyDevices('joined', me, room.id)
    return ok(room)
  }
  // Older installed clients still request ICE settings on startup.
  if (op === 'ice') return ok([{ urls: 'stun:stun.l.google.com:19302' }])
  if (call) {
    const where = {
      id: call,
      OR: [{ caller: me }, { callee: me }],
      expires: { gt: now },
    }
    if (op === 'end') {
      const [ended] = await db.$queryRaw<
        { friendshipId: string; caller: string }[]
      >`
        DELETE FROM "Call" WHERE id=${call} AND (caller=${me} OR callee=${me})
        RETURNING "friendshipId",caller`
      if (ended)
        await publish(ended.friendshipId, {
          event: 'call',
          phase: 'end',
          caller: ended.caller,
          id: call,
        }).catch(() => {})
      return ok()
    }
    // Keep an answered direct call eligible for a network handoff. Don't
    // extend unanswered, expired or unrelated calls, or expose link credentials.
    if (op === 'keepCall') {
      const [row] = await db.$queryRaw<{ link: boolean }[]>`
        UPDATE "Call" SET expires=(now() AT TIME ZONE 'UTC')+interval '90 seconds'
        WHERE id=${call} AND (caller=${me} OR callee=${me})
          AND answer IS NOT NULL AND expires>now() AT TIME ZONE 'UTC'
        RETURNING ("callerLink" IS NOT NULL OR "calleeLink" IS NOT NULL) AS link`
      return ok(row ?? null)
    }
    if (op === 'answer' && sdp) {
      const session = await db.call.findFirst({
        where: { ...where, callee: me },
      })
      if (!session || !(await validPacket(me, sdp, session.caller)))
        return fail('Cannot verify call devices.')
      const saved = await db.call.updateMany({
        where: { ...where, callee: me, answer: null },
        data: { answer: sdp, offer: '', expires: new Date(Date.now() + 60000) },
      })
      if (saved.count)
        await publish(session.friendshipId, {
          event: 'call',
          phase: 'answer',
          caller: session.caller,
          id: call,
        }).catch(() => {})
      return saved.count ? ok() : fail('Call expired.')
    }
    if (op === 'candidates' && sdp) {
      const row = await db.call.findFirst({
        where,
        select: { caller: true, callee: true },
      })
      if (!row) return fail('Call expired.')
      const outgoing = row.caller === me
      if (!(await validPacket(me, sdp, outgoing ? row.callee : row.caller)))
        return fail('Cannot verify call devices.')
      const change = await db.call.updateMany({
        where,
        data: outgoing ? { callerIce: sdp } : { calleeIce: sdp },
      })
      return change.count ? ok() : fail('Call expired.')
    }
    if (op === 'link') {
      const ticket = randomBytes(32).toString('hex')
      const hash = createHash('sha256').update(ticket).digest('hex')
      const saved = await db.$executeRaw`
        UPDATE "Call" SET
          "callerLink"=CASE WHEN caller=${me} THEN ${hash} ELSE "callerLink" END,
          "calleeLink"=CASE WHEN callee=${me} THEN ${hash} ELSE "calleeLink" END,
          expires=(now() AT TIME ZONE 'UTC')+interval '90 seconds'
        WHERE id=${call} AND (caller=${me} OR callee=${me})
          AND answer IS NOT NULL AND expires>now() AT TIME ZONE 'UTC'`
      return saved
        ? NextResponse.json(
            { ticket },
            { headers: { 'Cache-Control': 'no-store' } },
          )
        : fail('This call is no longer active.')
    }
    if (op === 'status' || op === 'routes') {
      const row = await db.call.findFirst({
        where,
        select: {
          caller: true,
          callerLink: true,
          calleeLink: true,
          callerIce: true,
          calleeIce: true,
          offer: op === 'status',
          answer: op === 'status',
        },
      })
      if (!row) return ok(null)
      return ok({
        sdp: row.caller === me ? row.answer : row.offer,
        link: !!(row.callerLink || row.calleeLink),
        candidates: row.caller === me ? row.calleeIce : row.callerIce,
      })
    }
  }
  const id = [me, peer].sort().join(':')
  if (op === 'accept' || op === 'dismiss') {
    const where = {
      id,
      accepted: false,
      ...(op === 'accept' ? { receiverId: me } : {}),
    }
    if (op === 'accept') {
      const accepted = await db.friendship.updateMany({
        where,
        data: { accepted: true },
      })
      if (accepted.count && peer) notifyDevices('accepted', me, peer)
    } else await db.friendship.deleteMany({ where })
    return ok()
  }
  if (op === 'dial' && peer && sdp) {
    if (!(await validPacket(me, sdp, peer)))
      return fail('Cannot verify call devices.')
    if (!(await db.friendship.findFirst({ where: { id, accepted: true } })))
      return fail()
    await db.call.deleteMany({
      where: { OR: [{ expires: { lt: now } }, { caller: me }] },
    })
    const dialed = await db.call.create({
      data: {
        caller: me,
        callee: peer,
        friendshipId: id,
        video: !!video,
        offer: sdp,
        expires: new Date(Date.now() + 45000),
      },
      select: { id: true },
    })
    await publish(id, {
      event: 'call',
      phase: 'ring',
      caller: me,
      id: dialed.id,
      video: !!video,
    }).catch(() => {})
    notifyDevices('call', me, peer, {
      call: dialed.id,
      video: !!video,
      name: author?.name || 'A friend',
    })
    return ok(dialed)
  }
  const target = community
    ? { communityId: community }
    : peer
      ? { friendshipId: id }
      : null
  if (target) {
    const allowed = community
      ? await db.member.findFirst({
          where: { profileId: me, serverId: community },
        })
      : await db.friendship.findFirst({ where: { id, accepted: true } })
    if (!allowed) return fail('Conversation unavailable.')
  }
  if (op === 'devices' && target)
    return ok(
      await db.device.findMany({
        where: community
          ? { profile: { members: { some: { serverId: community } } } }
          : { profileId: { in: [me, peer!] } },
      }),
    )
  if (op === 'typing' && target) {
    await publish(community || id, {
      event: 'typing',
      author: me,
      name: author?.name,
      active: !remove,
    })
    return ok()
  }
  if (op === 'download' && target && messageId) {
    const row = await db.message.findFirst({
      where: { ...target, id: messageId },
      select: { attachment: true },
    })
    return row?.attachment ? ok(row) : fail('File is no longer available.')
  }
  if (op === 'delete' && target && messageId) {
    const deleted = await db.message.updateMany({
      where: { ...target, id: messageId, authorId: me },
      data: { text: '', attachment: null, sticker: false },
    })
    if (!deleted.count) return fail('You can only delete your own messages.')
    await publish(community || id, { event: 'delete', id: messageId }).catch(
      () => {},
    )
    return ok()
  }
  if (op === 'react' && target && messageId && emoji) {
    if (
      !(await db.message.findFirst({
        where: { ...target, id: messageId },
        select: { id: true },
      }))
    )
      return fail()
    const key = { messageId, profileId: me, emoji }
    if (remove) await db.reaction.deleteMany({ where: key })
    else
      await db.reaction.upsert({
        where: { messageId_profileId_emoji: key },
        create: key,
        update: {},
      })
    return ok()
  }
  if (op === 'search' && target && text) {
    return ok(
      await db.message.findMany({
        where: {
          ...target,
          text: {
            contains: text.replace(/[\\%_]/g, '\\$&'),
            mode: 'insensitive',
          },
          ...(before ? { id: { lt: before } } : {}),
        },
        orderBy: { id: 'desc' },
        take: 25,
        select: {
          id: true,
          text: true,
          createdAt: true,
          sticker: true,
          author: { select: person },
        },
      }),
    )
  }
  if (op !== 'sync' && op !== 'history') return fail()
  const read = () =>
    target
      ? db.message
          .findMany({
            where: {
              ...target,
              ...(before
                ? { id: { lt: before } }
                : parsed.data.after
                  ? { id: { gt: parsed.data.after } }
                  : {}),
            },
            orderBy: { id: parsed.data.after && !before ? 'asc' : 'desc' },
            take: 50,
            select: {
              id: true,
              clientId: true,
              text: true,
              sticker: true,
              createdAt: true,
              author: { select: person },
            },
          })
          .then((rows) =>
            parsed.data.after && !before ? rows : rows.reverse(),
          )
      : Promise.resolve([])
  if (op === 'history') return ok(await read())
  const [summary, messages] = await Promise.all([
    inbox(me, target, firstId),
    parsed.data.summary ? Promise.resolve([]) : read(),
  ])
  return ok({ ...summary, messages })
}
