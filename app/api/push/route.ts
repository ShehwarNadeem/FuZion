import { NextResponse } from 'next/server'
import { z } from 'zod'
import { currentProfile } from '@/lib/current-profile'
import { db } from '@/lib/db'
import { pushKey, supportedEndpoint, deliver } from '@/lib/push'

export const preferredRegion = 'sin1'
const payload = z.object({
  op: z.enum(['save', 'test', 'remove']),
  userId: z.string().optional(),
  endpoint: z.string().max(2048).refine(supportedEndpoint),
  keys: z.object({
    auth: z.string().regex(/^[\w-]{22}$/),
    p256dh: z.string().regex(/^B[\w-]{86}$/),
  }),
  preferences: z
    .object({
      messages: z.boolean(),
      previews: z.boolean().default(false),
      calls: z.boolean().default(true),
      communities: z.boolean(),
      updates: z.boolean(),
    })
    .optional(),
})
const error = (status: number) => new NextResponse(null, { status })

export async function GET() {
  const me = await currentProfile()
  if (!me) return error(401)
  return NextResponse.json(
    { key: pushKey, profileId: me.id },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}

export async function POST(req: Request) {
  if (
    !req.headers.get('content-type')?.startsWith('application/json') ||
    req.headers.get('sec-fetch-site') === 'cross-site'
  )
    return error(403)
  const me = await currentProfile()
  if (!me) return error(401)
  const parsed = payload.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return error(400)
  if (parsed.data.userId && parsed.data.userId !== me.userId) return error(403)
  const { op, endpoint, keys, preferences } = parsed.data
  const where = { profileId: me.id, endpoint, ...keys }
  if (op === 'remove') {
    await db.pushSubscription.deleteMany({ where })
    return NextResponse.json({ ok: true })
  }
  if (!pushKey) return error(503)
  if (op === 'test') {
    const row = await db.pushSubscription.findFirst({ where })
    if (!row) return error(404)
    return (await deliver(row, {
      body: 'Notifications are ready on this device.',
      route: '',
    }))
      ? NextResponse.json({ ok: true })
      : error(502)
  }
  if (!preferences) return error(400)
  // Never replace another account's endpoint or keys with a guessed subscription.
  const inserted = await db.pushSubscription.createMany({
    data: [{ ...where, ...preferences }],
    skipDuplicates: true,
  })
  if (
    !inserted.count &&
    !(await db.pushSubscription.updateMany({ where, data: preferences })).count
  )
    return error(409)
  return NextResponse.json({ ok: true })
}
