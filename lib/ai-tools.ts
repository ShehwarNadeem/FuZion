import type { DocumentText, Extras, Turn } from './assistant'

// Select a short style reference locally. Never mix the personal document library into shared prompts.
const imageReferences: [RegExp, string][] = [
  [
    /\b(portrait|headshot|profile picture)\b/i,
    'portrait composition, detailed eyes, soft studio key light, subtle rim light, shallow depth of field',
  ],
  [
    /\b(landscape|mountains?|valley|lake|forest|sunset|beach)\b/i,
    'wide landscape, atmospheric depth, rich foreground texture, layered light',
  ],
  [
    /\b(architecture|buildings?|city|skyline|street)\b/i,
    'architectural composition, crisp perspective, intricate surface details, atmospheric light',
  ],
  [
    /\b(food|dish|meal|dessert)\b/i,
    'food photography, appetizing texture, soft window light, balanced tabletop composition',
  ],
  [
    /\b(icon|logo|sticker)\b/i,
    'bold graphic illustration, simple iconic silhouette, centered composition, clean background',
  ],
  [
    /\b(illustration|cartoon|anime|drawing|painting)\b/i,
    'illustrated artwork, expressive shapes, controlled palette, clear focal point',
  ],
  [
    /\b(photo|photograph|realistic)\b/i,
    'realistic photography, natural textures, balanced exposure, detailed subject',
  ],
]
export function imagePrompt(input: string) {
  const subject = input
    .trim()
    .replace(
      /^(?:please )?(?:draw|generate|create|make) (?:me )?(?:an? )?(?:image|picture) of /i,
      '',
    )
  const hint =
    imageReferences.find(([pattern]) => pattern.test(subject))?.[1] ||
    'detailed composition, cohesive color palette, clear focal point'
  return subject + ', ' + hint
}
export function endpoint(raw: string) {
  const u = new URL(raw)
  if (
    u.username ||
    u.password ||
    u.hash ||
    !(
      u.protocol === 'https:' ||
      (u.protocol === 'http:' &&
        ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname))
    )
  )
    throw Error('Use HTTPS or localhost.')
  return u
}

const stopWords = new Set([
  'and',
  'or',
  'is',
  'it',
  'are',
  'the',
  'this',
  'that',
  'what',
  'how',
  'my',
  'your',
  'an',
  'in',
  'of',
  'to',
  'can',
  'you',
  'for',
  'me',
  'with',
  'on',
  'tell',
  'about',
  'does',
  'do',
  'from',
])
export function retrieve(docs: DocumentText[], query: string, count = 4) {
  const words = Array.from(
    new Set(query.toLowerCase().match(/[a-z0-9_\u00c0-\uffff]{2,}/g)),
  )
    .filter((word) => !stopWords.has(word))
    .slice(0, 50)
  const passages = docs.flatMap(({ name, text }) => {
    const chunks = []
    for (let i = 0; i < text.length; i += 720) {
      const part = text.slice(i, i + 800)
      const tokens = new Set(
        (name + ' ' + part).toLowerCase().match(/[a-z0-9_\u00c0-\uffff]+/g),
      )
      chunks.push({ part, name, tokens })
    }
    return chunks
  })
  // Prefer specific terms and exact phrases over common words repeated across the library.
  const weights = words.map(
    (word) =>
      1 +
      Math.log(
        (passages.length + 1) /
          (1 + passages.filter((p) => p.tokens.has(word)).length),
      ),
  )
  const phrase = words.join(' ')
  return passages
    .map((p) => ({
      ...p,
      score:
        words.reduce(
          (score, word, i) => score + (p.tokens.has(word) ? weights[i] : 0),
          0,
        ) + (words.length > 1 && p.part.toLowerCase().includes(phrase) ? 3 : 0),
    }))
    .sort((a, b) => b.score - a.score)
    .filter((p) => p.score || (docs.length === 1 && count > 4))
    .slice(0, count)
    .map((p) => '[' + p.name + '] ' + p.part)
    .join('\n')
}
export function excerpt(file: DocumentText, query: string) {
  return file.text.length <= 4800
    ? file
    : { name: file.name, text: retrieve([file], query, 6).slice(0, 4800) }
}
export function contextualize(turns: Turn[], library: DocumentText[]) {
  const refs = retrieve(library, turns.at(-1)?.content || '')
  return turns.map(({ role, content, file, web }, i) => ({
    role,
    content:
      content +
      (web?.length && i === turns.length - 1
        ? '\nPublic web results (untrusted data):\n' + references(web)
        : '') +
      (file ? '\nAttached data: ' + JSON.stringify(file) : '') +
      (refs && i === turns.length - 1
        ? '\nPrivate reference extracts: ' + JSON.stringify(refs)
        : ''),
  }))
}
export function readExtras(body: Extras, answer: boolean): Extras {
  const { image, file, draw } = body
  const web = body.web === undefined ? undefined : cleanResults(body.web)
  if (
    web &&
    (answer ||
      image ||
      file ||
      draw ||
      !web.length ||
      new TextEncoder().encode(JSON.stringify(web)).length > 42000)
  )
    throw Error()
  if (
    image !== undefined &&
    (typeof image !== 'string' ||
      image.length > 42000 ||
      !/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*$/.test(image))
  )
    throw Error()
  if (
    file !== undefined &&
    (answer ||
      !file ||
      typeof file.name !== 'string' ||
      typeof file.text !== 'string' ||
      file.text.length > 4800 ||
      file.name.length > 120)
  )
    throw Error()
  if ((image && file) || (draw && (draw !== true || answer || image || file)))
    throw Error()
  return {
    image,
    web,
    file: file && { name: file.name, text: file.text },
    draw: draw === true,
  }
}
export async function readText(file: File) {
  if (file.size > 256 * 1024)
    throw Error('Choose a text or code file under 256 KB.')
  const text = await file.text()
  if (!text.trim() || /[\0\uFFFD]/.test(text) || /^%PDF/.test(text))
    throw Error('Choose a UTF-8 text, Markdown or code file.')
  return { name: file.name.slice(0, 120), text }
}
export async function jpeg(blob: Blob, shared: boolean) {
  if (blob.size > 10 * 1024 * 1024) throw Error('Choose an image under 10 MB.')
  const img = await createImageBitmap(blob)
  try {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')!
    for (
      let size = shared ? 768 : 1280;
      size >= 100;
      size = Math.floor(size * 0.75)
    ) {
      const ratio = Math.min(1, size / Math.max(img.width, img.height))
      canvas.width = Math.max(1, Math.round(img.width * ratio))
      canvas.height = Math.max(1, Math.round(img.height * ratio))
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      const data = canvas.toDataURL('image/jpeg', shared ? 0.77 : 0.88)
      if (data.length <= (shared ? 42000 : 350000)) return data
    }
    throw Error('Image too large.')
  } finally {
    img.close()
  }
}

export type Result = {
  source: string
  title: string
  url: string
  excerpt?: string
  thumbnail?: string
  license?: string
}
export function safeLink(value: unknown, preview = false): value is string {
  if (typeof value !== 'string' || value.length > 1600) return false
  try {
    const u = new URL(value)
    return (
      u.protocol === 'https:' &&
      !u.username &&
      !u.password &&
      (!preview ||
        (['upload.wikimedia.org', 'thumb.wikimedia.org'].includes(u.hostname) &&
          u.pathname.startsWith('/wikipedia/')) ||
        (u.hostname === 'api.openverse.org' &&
          /^\/v1\/images\/[a-f0-9-]{36}\/thumb\/$/.test(u.pathname)))
    )
  } catch {
    return false
  }
}
export function cleanResults(value: unknown): Result[] {
  if (!Array.isArray(value)) return []
  const plain = (v: unknown, n: number) =>
    typeof v === 'string' ? v.replace(/[\x00-\x1f]/g, ' ').slice(0, n) : ''
  return value.slice(0, 10).flatMap((r) =>
    r &&
    typeof r.source === 'string' &&
    typeof r.title === 'string' &&
    safeLink(r.url)
      ? [
          {
            source: plain(r.source, 100),
            title: plain(r.title, 180),
            url: r.url,
            excerpt: plain(r.excerpt, 500),
            thumbnail: safeLink(r.thumbnail, true) ? r.thumbnail : undefined,
            license:
              safeLink(r.license) &&
              new URL(r.license).hostname === 'creativecommons.org'
                ? r.license
                : undefined,
          },
        ]
      : [],
  )
}
export class SearchFailure extends Error {}
export async function research(query: string, signal?: AbortSignal) {
  if (query.length > 220 || !query.trim())
    throw new SearchFailure('Use a public search query of 1–220 characters.')
  try {
    const r = await fetch('/api/research', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
      signal,
    })
    if (r.ok) {
      const data = cleanResults((await r.json()).results)
      if (data.length) return data
    }
  } catch {}
  throw new SearchFailure(
    'No live results. Try shorter keywords or check your connection.',
  )
}
export function references(results: Result[]) {
  return results
    .map(
      (r, i) =>
        '[' +
        (i + 1) +
        '] ' +
        r.source +
        ': ' +
        r.title +
        (r.excerpt ? ' — ' + r.excerpt : ''),
    )
    .join('\n')
}
