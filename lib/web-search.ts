import { cleanResults, type Result } from './ai-tools'
async function request(url: string) {
  const response = await fetch(url, {
    cache: 'no-store',
    redirect: 'error',
    headers: { 'User-Agent': 'FuZion/1.0 (https://fuzion-chat.vercel.app)' },
    signal: AbortSignal.timeout(6500),
  })
  if (!response.ok) throw Error()
  return response
}
function decode(s: string) {
  return s
    .replace(/<[^>]*>/g, '')
    .replaceAll('&amp;', '&')
    .replaceAll('&#39;', "'")
    .replaceAll('&quot;', '"')
    .trim()
}
async function news(q: string): Promise<Result[]> {
  const xml = await (
    await request(
      'https://news.google.com/rss/search?q=' +
        q +
        '&hl=en-US&gl=US&ceid=US:en',
    )
  ).text()
  return xml
    .split('<item>')
    .slice(1, 13)
    .map((item) => {
      const field = (name: string) =>
        decode(
          item.split('<' + name + '>')[1]?.split('</' + name + '>')[0] || '',
        )
      return {
        source: 'News · ' + field('pubDate').slice(5, 16),
        title: field('title'),
        url: field('link'),
        date: Date.parse(field('pubDate')) || 0,
      }
    })
    .sort((a, b) => b.date - a.date)
    .slice(0, 4)
}
async function encyclopedia(q: string): Promise<Result[]> {
  const data = await (
    await request(
      'https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=' +
        q +
        '&gsrlimit=3&prop=extracts%7Cpageimages&exintro=1&explaintext=1&exchars=450&pithumbsize=480&format=json&formatversion=2',
    )
  ).json()
  type Page = {
    pageid: number
    title: string
    extract?: string
    thumbnail?: { source: string }
    index: number
  }
  return ((data.query?.pages || []) as Page[])
    .sort((a, b) => a.index - b.index)
    .map((p) => ({
      title: p.title,
      source: 'Wikipedia',
      url: 'https://en.wikipedia.org/?curid=' + p.pageid,
      excerpt: p.extract,
      thumbnail: p.thumbnail?.source,
    }))
}
async function fallbackPages(q: string): Promise<Result[]> {
  const data = await (
    await request(
      'https://en.wikipedia.org/w/rest.php/v1/search/page?q=' + q + '&limit=3',
    )
  ).json()
  type Entry = {
    id: number
    title: string
    excerpt: string
    thumbnail?: { url: string }
  }
  return (data.pages as Entry[]).map((p) => ({
    title: p.title,
    source: 'Wikipedia',
    url: 'https://en.wikipedia.org/?curid=' + p.id,
    excerpt: decode(p.excerpt || ''),
    thumbnail: p.thumbnail?.url.replace(/^\/\//, 'https://'),
  }))
}
async function pictures(q: string): Promise<Result[]> {
  const data = await (
    await request(
      'https://api.openverse.org/v1/images/?mature=false&q=' +
        q +
        '&page_size=4',
    )
  ).json()
  type Photo = {
    title: string
    thumbnail: string
    foreign_landing_url: string
    license: string
    license_url: string
    creator: string
    mature: boolean
  }
  return (data.results as Photo[])
    .filter((p) => !p.mature)
    .slice(0, 3)
    .map((p) => ({
      title: p.title || 'Photo',
      source: 'Openverse · ' + (p.creator || 'Unknown') + ' · ' + p.license,
      url: p.foreign_landing_url,
      thumbnail: p.thumbnail,
      license: p.license_url,
    }))
}
export function keywords(query: string) {
  return (
    query
      .replace(
        /^(?:please\s+)?(?:search (?:the )?web for|look up|show me|find|what(?:'s| is| are)|who is)\s+/i,
        '',
      )
      .replace(
        /\b(?:the|latest|recent|current|updated|news|updates?|images?|photos?|pictures?|today|on|about|of)\b/gi,
        ' ',
      )
      .replace(/[?!]+/g, '')
      .replace(/\s+/g, ' ')
      .trim() || query
  )
}
export async function searchPublic(query: string) {
  const q = encodeURIComponent(keywords(query))
  const groups = await Promise.allSettled([
    news(q),
    encyclopedia(q).then(
      (rows) => (rows.length ? rows : fallbackPages(q)),
      () => fallbackPages(q),
    ),
    pictures(q),
  ])
  return cleanResults(
    groups.flatMap((g) => (g.status === 'fulfilled' ? g.value : [])),
  )
}
