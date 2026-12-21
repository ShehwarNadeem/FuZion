import { db } from '@/lib/db'
import { currentProfile } from '@/lib/current-profile'
export const preferredRegion = 'sin1'
export async function GET(request: Request) {
  const me = await currentProfile()
  if (!me) return new Response(null, { status: 401 })
  const id = Number(new URL(request.url).searchParams.get('id'))
  if (!Number.isInteger(id) || id < 1 || id > 2147483647)
    return new Response(null, { status: 400 })
  const row = await db.message.findFirst({
    where: {
      id,
      OR: [
        {
          friendship: {
            accepted: true,
            OR: [{ senderId: me.id }, { receiverId: me.id }],
          },
        },
        { community: { members: { some: { profileId: me.id } } } },
      ],
    },
    select: { text: true },
  })
  if (!row?.text.startsWith('fz1:')) return new Response(null, { status: 404 })
  return new Response(row.text, {
    headers: {
      'Cache-Control': 'private, no-store',
      'Content-Type': 'text/plain',
    },
  })
}
