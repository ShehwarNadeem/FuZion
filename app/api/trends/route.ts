import { auth } from '@clerk/nextjs'
import { NextResponse } from 'next/server'
import type { Source } from '@/lib/assistant'

export const dynamic = 'force-dynamic'
// The upstream sources only see fixed public feed requests, never the user's question.
async function feed(url: string) {
  const r = await fetch(url, {
    next: { revalidate: 900 },
    signal: AbortSignal.timeout(4500),
    headers: { 'User-Agent': 'FuZion/1.0 (https://fuzion-chat.vercel.app)' },
  })
  if (!r.ok) throw Error('Feed unavailable')
  return r.json()
}
function item(source: string, title: string, url: string): Source {
  return {
    source,
    title: title.replace(/[\x00-\x1f]/g, ' ').slice(0, 130),
    url,
  }
}
export async function GET() {
  if (!auth().userId) return new NextResponse(null, { status: 401 })
  const day = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10)
  const feeds = await Promise.allSettled([
    feed(
      'https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=10',
    ).then((d) =>
      d.hits
        .map((h: { title: string; objectID: string }) =>
          item(
            'Hacker News',
            h.title,
            'https://news.ycombinator.com/item?id=' +
              encodeURIComponent(h.objectID),
          ),
        )
        .slice(0, 5),
    ),
    feed('https://store.steampowered.com/api/featuredcategories').then((d) =>
      d.top_sellers.items
        .filter((g: { type: number }) => g.type === 0)
        .slice(0, 5)
        .map((g: { name: string; id: number }) =>
          item(
            'Steam top sellers',
            g.name,
            'https://store.steampowered.com/app/' + Number(g.id) + '/',
          ),
        ),
    ),
    feed(
      'https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/' +
        day.replaceAll('-', '/'),
    ).then((d) =>
      d.items[0].articles
        .filter(
          (a: { article: string }) =>
            a.article !== 'Main_Page' && !a.article.includes(':'),
        )
        .slice(0, 5)
        .map((a: { article: string; views: number }) =>
          item(
            'Wikipedia ' + day,
            a.article.replaceAll('_', ' ') + ' · ' + a.views + ' views',
            'https://en.wikipedia.org/wiki/' + encodeURIComponent(a.article),
          ),
        ),
    ),
  ])
  const sources = feeds.flatMap((f) =>
    f.status === 'fulfilled' ? f.value : [],
  )
  return NextResponse.json(
    { sources },
    { headers: { 'Cache-Control': 'private, max-age=300' } },
  )
}
