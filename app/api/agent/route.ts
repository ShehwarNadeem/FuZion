import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { hostOnline, mayWrite } from '@/lib/agent-policy'
import { currentProfile } from '@/lib/current-profile'
import { db } from '@/lib/db'
import { publish, validPacket } from '@/lib/events'

export const preferredRegion = 'sin1'
const id = z.string().uuid()
const cursor = z.number().int().min(0).max(50)
const input = z.discriminatedUnion('op', [
  z
    .object({
      op: z.literal('start'),
      peer: id,
      version: id,
      limit: z.union([z.literal(5), z.literal(25)]),
    })
    .strict(),
  z.object({ op: z.literal('sync'), id, cursor }).strict(),
  z
    .object({
      op: z.literal('write'),
      id,
      cursor,
      packet: z.string().startsWith('fz1:').max(95000),
    })
    .strict(),
  z.object({ op: z.literal('stop'), id }).strict(),
])
const fail = (status: number) => new NextResponse(null, { status })
const json = (data: unknown) =>
  NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } })
export async function POST(req: Request) {
  if (
    !req.headers.get('content-type')?.startsWith('application/json') ||
    req.headers.get('sec-fetch-site') === 'cross-site'
  )
    return fail(403)
  const me = await currentProfile()
  if (!me) return fail(401)
  const parsed = input.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return fail(400)
  const body = parsed.data
  const now = new Date()
  if (body.op === 'start') {
    const [friend, link] = await Promise.all([
      db.friendship.findFirst({
        where: {
          accepted: true,
          OR: [
            { senderId: me.id, receiverId: body.peer },
            { receiverId: me.id, senderId: body.peer },
          ],
        },
        select: { id: true },
      }),
      db.assistantLink.findUnique({
        where: { profileId: me.id },
        select: { version: true },
      }),
    ])
    if (!friend || link?.version !== body.version) return fail(403)
    await db.agentShare.deleteMany({ where: { expires: { lte: now } } })
    if ((await db.agentShare.count({ where: { hostId: me.id } })) >= 6)
      return fail(429)
    const expires = Date.now() + (body.limit === 5 ? 15 : 60) * 60000
    const session = await db.agentShare.create({
      data: {
        id: randomUUID(),
        hostId: me.id,
        friendshipId: friend.id,
        guestId: body.peer,
        maxTurns: body.limit,
        expires: new Date(expires),
        heartbeat: now,
      },
      select: { id: true },
    })
    return json({ id: session.id, until: expires })
  }
  const access = {
    id: body.id,
    OR: [{ hostId: me.id }, { guestId: me.id }],
    friendship: { accepted: true },
  }
  const row = await db.agentShare.findFirst({
    where: access,
    select: {
      hostId: true,
      guestId: true,
      friendshipId: true,
      expires: true,
      maxTurns: true,
      cursor: true,
      heartbeat: true,
    },
  })
  if (!row) return fail(410)
  const host = row.hostId === me.id
  const signal = () =>
    publish(row.friendshipId, { event: 'agent', id: body.id }).catch(() => {})
  if (body.op === 'stop' || row.expires <= now) {
    await db.agentShare.deleteMany({ where: access })
    await signal()
    return body.op === 'stop' ? json({ ok: true }) : fail(410)
  }
  const online = hostOnline(row, now)
  if (body.op === 'sync') {
    if (host && now.getTime() - row.heartbeat.getTime() > 10000)
      await db.agentShare.updateMany({
        where: access,
        data: { heartbeat: now },
      })
    const packets =
      body.cursor < row.cursor
        ? (
            await db.agentShare.findFirst({
              where: access,
              select: { packets: true },
            })
          )?.packets.slice(body.cursor, row.cursor)
        : []
    if (!packets) return fail(410)
    return json({
      packets,
      online: host || online,
      host: row.hostId,
      guest: row.guestId,
    })
  }
  if (!mayWrite(row, me.id, body.cursor, now)) return fail(409)
  if (!(await validPacket(me.id, body.packet, host ? row.guestId : row.hostId)))
    return fail(400)
  const changed = await db.agentShare.updateMany({
    where: { ...access, cursor: row.cursor, expires: { gt: new Date() } },
    data: {
      cursor: { increment: 1 },
      packets: { push: body.packet },
      ...(host ? { heartbeat: new Date() } : {}),
    },
  })
  if (!changed.count) return fail(409)
  await signal()
  return json({ ok: true })
}
