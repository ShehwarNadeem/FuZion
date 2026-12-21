import { Prisma } from '@prisma/client'
import { db } from './db'
import { channel, parsePacket } from './events'
import { notifyDevices } from './push'
import type { ChatMessage, Person } from './social'

type Device = { key: string; profileId: string }
type Page = { rows: ChatMessage[]; devices: Device[] }

// Resolve both authorization and the indexed conversation key before scanning
// messages. A missing membership produces no result, including no device list.
function access(userId: string, peer?: string, community?: string) {
  const membership = community
    ? Prisma.sql`
    JOIN "Member" m ON m."profileId"=p.id AND m."serverId"=${community}
  `
    : Prisma.sql`
    JOIN "Friendship" f ON f.accepted AND
      ((f."senderId"=p.id AND f."receiverId"=${peer}) OR
       (f."receiverId"=p.id AND f."senderId"=${peer}))
  `
  const thread = community ? Prisma.sql`m."serverId"` : Prisma.sql`f.id`
  return Prisma.sql`SELECT p.id,p.name,p."imageUrl",${thread} AS thread
    FROM "Profile" p ${membership} WHERE p."userId"=${userId}`
}
function deviceScope(peer?: string) {
  return peer
    ? Prisma.sql`d."profileId" IN (a.id,${peer})`
    : Prisma.sql`d."profileId" IN (SELECT "profileId" FROM "Member" WHERE "serverId"=a.thread)`
}
export async function readChat(
  userId: string,
  peer: string | undefined,
  community: string | undefined,
  initial: boolean,
  after: number,
) {
  const target = community
    ? Prisma.sql`m."communityId"`
    : Prisma.sql`m."friendshipId"`
  const directory = initial
    ? Prisma.sql`(SELECT json_agg(d) FROM "Device" d WHERE ${deviceScope(peer)})`
    : Prisma.sql`NULL::json`
  const [page] = await db.$queryRaw<Page[]>`
    SELECT COALESCE(${directory},'[]') AS devices, COALESCE((
      SELECT json_agg(r ORDER BY r.id) FROM (
        SELECT m.id,m."clientId",m.text,m.sticker,m."createdAt" AT TIME ZONE 'UTC' AS "createdAt",
          json_build_object('id',p.id,'name',p.name,'imageUrl',p."imageUrl") AS author
        FROM "Message" m JOIN "Profile" p ON p.id=m."authorId"
        WHERE ${target}=a.thread AND m.id>${after}::int
        ORDER BY m.id ${initial ? Prisma.sql`DESC` : Prisma.sql`ASC`} LIMIT 50
      ) r
    ),'[]') AS rows FROM (${access(userId, peer, community)}) a`
  return page
}

type Submission = {
  peer?: string
  community?: string
  text: string
  clientId: string
  attachment?: string
}
type Saved = { id: number; createdAt: Date; sticker: boolean }

// The write and NOTIFY commit together. A retried client ID must never
// duplicate a row, live event or device alert.
export async function submitChat(
  userId: string,
  { peer, community, text, clientId, attachment }: Submission,
) {
  const packet = parsePacket(text)
  if (!packet) return null
  const [actor] = await db.$queryRaw<
    (Person & { thread: string; devices: Device[] })[]
  >`
    SELECT a.*, COALESCE((SELECT json_agg(d) FROM "Device" d WHERE ${deviceScope(peer)}),'[]') AS devices
    FROM (${access(userId, peer, community)}) a`
  if (!actor) return null
  const { devices, thread, ...author } = actor
  if (
    !devices.some((d) => d.key === packet.s && d.profileId === author.id) ||
    (peer && !devices.some((d) => d.profileId === peer)) ||
    devices.length !== Object.keys(packet.k).length ||
    devices.some((d) => !packet.k[d.key])
  )
    return null
  const friendship = peer ? thread : null
  const authorJson = JSON.stringify(author)
  const [saved] = await db.$queryRaw<Saved[]>`
    WITH inserted AS (
      INSERT INTO "Message" ("authorId","clientId","friendshipId","communityId",text,attachment)
      VALUES (${author.id},${clientId},${friendship},${community ?? null},${text},${attachment ?? null})
      ON CONFLICT ("authorId","clientId") DO NOTHING
      RETURNING id,"clientId","createdAt",text,sticker
    ), outgoing AS (
      SELECT i.*,json_build_object('event','message','message',
        to_jsonb(i) || jsonb_build_object('author',${authorJson}::jsonb,'createdAt',i."createdAt" AT TIME ZONE 'UTC'))::text AS payload
      FROM inserted i
    )
    SELECT id,"clientId","createdAt",text,sticker,pg_notify(${channel(thread)},
      CASE WHEN octet_length(payload)<7600 THEN payload ELSE '{"event":"refresh"}' END)::text AS signal
    FROM outgoing`
  if (saved) {
    notifyDevices(
      community ? 'community' : 'message',
      author.id,
      community || peer!,
      {
        name: author.name,
        message: { id: saved.id, clientId, packet, devices },
      },
    )
    const { id, createdAt, sticker } = saved
    return { id, createdAt, sticker, clientId, text }
  }
  return db.message.findFirst({
    where: {
      authorId: author.id,
      clientId,
      friendshipId: friendship,
      communityId: community ?? null,
    },
    select: {
      id: true,
      createdAt: true,
      clientId: true,
      text: true,
      sticker: true,
    },
  })
}
