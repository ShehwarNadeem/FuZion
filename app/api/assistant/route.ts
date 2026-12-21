import { NextResponse } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { currentProfile } from '@/lib/current-profile'
import { portraits, providerURL, safeModel } from '@/lib/assistant'

export const dynamic = 'force-dynamic'
export const preferredRegion = 'sin1'
const link = z
  .object({
    version: z.string().uuid(),
    provider: z.string().refine((p) => p === 'Custom' || !!providerURL(p)),
    model: z.string().refine(safeModel),
    name: z.string().trim().min(1).max(32),
    picture: z
      .number()
      .int()
      .min(0)
      .max(portraits.length - 1),
  })
  .strict()
const fail = (status: number) => new NextResponse(null, { status })
export async function GET() {
  const me = await currentProfile()
  if (!me) return fail(401)
  const row = await db.assistantLink.findUnique({ where: { profileId: me.id } })
  return NextResponse.json(row, { headers: { 'Cache-Control': 'no-store' } })
}
export async function POST(req: Request) {
  if (
    !req.headers.get('content-type')?.startsWith('application/json') ||
    req.headers.get('sec-fetch-site') === 'cross-site'
  )
    return fail(403)
  const me = await currentProfile()
  if (!me) return fail(401)
  const input = z
    .object({
      op: z.enum(['link', 'reconnect', 'profile', 'disconnect']),
      profileId: z.string(),
      data: link,
    })
    .strict()
    .safeParse(await req.json().catch(() => null))
  if (!input.success || input.data.profileId !== me.id) return fail(400)
  const { op, data } = input.data
  const where = { profileId: me.id, version: data.version }
  if (op === 'disconnect') await db.assistantLink.deleteMany({ where })
  else if (op === 'profile')
    await db.assistantLink.updateMany({
      where,
      data: { name: data.name, picture: data.picture },
    })
  else {
    // A stale tab must never replace a different link or revive a disconnected one.
    const key = { profileId: me.id }
    const row =
      op === 'reconnect'
        ? await db.assistantLink.findUnique({ where: key })
        : await db.assistantLink.upsert({
            where: key,
            create: { ...key, ...data },
            update: {},
          })
    if (
      !row ||
      row.version !== data.version ||
      row.provider !== data.provider ||
      row.model !== data.model
    )
      return fail(409)
  }
  return NextResponse.json({ ok: true })
}
