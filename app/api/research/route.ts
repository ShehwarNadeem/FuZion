import { auth } from '@clerk/nextjs'
import { NextResponse } from 'next/server'
import { searchPublic } from '@/lib/web-search'
export async function POST(req: Request) {
  if (!auth().userId) return new NextResponse(null, { status: 401 })
  if (
    !req.headers.get('content-type')?.startsWith('application/json') ||
    req.headers.get('sec-fetch-site') === 'cross-site'
  )
    return new NextResponse(null, { status: 403 })
  const query = (await req.json().catch(() => null))?.query
  if (typeof query !== 'string' || !query.trim() || query.length > 220)
    return new NextResponse(null, { status: 400 })
  return NextResponse.json(
    { results: await searchPublic(query.trim()) },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}
