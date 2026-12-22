import { randomUUID } from 'node:crypto'
import { maxCursor, questionLimits, sessionMinutes } from '@/lib/agent-policy'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { hostOnline, mayWrite } from '@/lib/agent-policy'
import { currentProfile } from '@/lib/current-profile'
import { db } from '@/lib/db'
import { publish, validPacket } from '@/lib/events'

export const preferredRegion = 'sin1'
const id = z.string().uuid()
const cursor = z.number().int().min(0).max(maxCursor)
const input = z.discriminatedUnion('op', [
  z
    .object({
      op: z.literal('start'),
      peer: id,
      version: id,
      limit: z.number().refine((n) => questionLimits.includes(n)),
      minutes: z
        .number()
        .refine((n) => sessionMinutes.includes(n))
        .optional(),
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
    const expires =
      Date.now() + (body.minutes ?? (body.limit === 5 ? 15 : 60)) * 60000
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
    // Slice in PostgreSQL. 32 packets fit below the response size limit
    // even when every encrypted packet is at its maximum size.
    const last = Math.min(body.cursor + 32, row.cursor)
    let packets: string[] = []
    if (body.cursor < last) {
      const [page] = await db.$queryRaw<{ packets: string[] }[]>`
        SELECT s.packets[${body.cursor + 1}::int:${last}::int] AS packets
        FROM "AgentShare" s JOIN "Friendship" f ON f.id=s."friendshipId"
        WHERE s.id=${body.id} AND f.accepted AND ${me.id} IN (s."hostId",s."guestId")
      `
      if (!page) return fail(410)
      packets = page.packets
    }
    return json({
      packets,
      more: last < row.cursor,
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
