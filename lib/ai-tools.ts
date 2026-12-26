import type { DocumentText, Extras, Turn } from './assistant'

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

export function retrieve(docs: DocumentText[], query: string, count = 4) {
  const words = Array.from(
    new Set(query.toLowerCase().match(/[a-z0-9_\u00c0-\uffff]{2,}/g)),
  ).slice(0, 50)
  const passages = docs.flatMap(({ name, text }) => {
    const chunks = []
    for (let i = 0; i < text.length; i += 720) {
      const part = text.slice(i, i + 800)
      const tokens = new Set(
        (name + ' ' + part).toLowerCase().match(/[a-z0-9_\u00c0-\uffff]+/g),
      )
      const score = words.reduce((n, w) => n + (tokens.has(w) ? 1 : 0), 0)
      chunks.push({ part, name, score })
    }
    return chunks
  })
  return passages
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
  return turns.map(({ role, content, file }, i) => ({
    role,
    content:
      content +
      (file ? '\nAttached data: ' + JSON.stringify(file) : '') +
      (refs && i === turns.length - 1
        ? '\nPrivate reference extracts: ' + JSON.stringify(refs)
        : ''),
  }))
}
export function readExtras(body: Extras, answer: boolean): Extras {
  const { image, file, draw } = body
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
