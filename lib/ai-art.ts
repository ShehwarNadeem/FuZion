import type { Connection, Profile, Studio, Turn } from './assistant'
import { localAdapter } from './assistant'
import { imagePrompt } from './ai-tools'
import { askModel } from './ai-request'
import { endpoint, jpeg } from './ai-tools'

// The chat model draws using a small data format. Never execute generated code or markup.
export async function renderArt(text: string, shared: boolean) {
  const scene = JSON.parse(
    text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1),
  )
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const ctx = canvas.getContext('2d')!
  ctx.scale(2, 2)
  const bg = ctx.createLinearGradient(0, 0, 0, 512)
  bg.addColorStop(0, scene.top)
  bg.addColorStop(1, scene.bottom)
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, 512, 512)
  if (
    !Array.isArray(scene.layers) ||
    !scene.layers.length ||
    scene.layers.length > 160
  )
    throw Error()
  for (const [color, path] of scene.layers) {
    if (
      typeof path !== 'string' ||
      path.length > 2000 ||
      typeof color !== 'string'
    )
      throw Error()
    ctx.fillStyle = color
    ctx.fill(new Path2D(path))
  }
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(Error()))),
  )
  return jpeg(blob, shared)
}
export async function createArt(
  connection: Connection,
  profile: Profile,
  studio: Studio,
  prompt: string,
  signal: AbortSignal,
  shared = false,
): Promise<Turn> {
  let image: string
  const local = !studio.imageUrl && connection.url === localAdapter
  if (local || studio.imageUrl) {
    const url = local
      ? new URL('/v1/images/generations', localAdapter)
      : endpoint(studio.imageUrl)
    const key = local ? connection.token : studio.imageKey
    const model = local ? 'fuzion/sd-turbo' : studio.imageModel
    if (local) prompt = imagePrompt(prompt)
    const sd = url.pathname.endsWith('/sdapi/v1/txt2img')
    const response = await fetch(url, {
      method: 'POST',
      signal,
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      headers: {
        'Content-Type': 'application/json',
        ...(key ? { Authorization: 'Bearer ' + key } : {}),
      },
      body: JSON.stringify(
        sd
          ? { prompt, width: 512, height: 512, steps: 20, batch_size: 1 }
          : {
              prompt,
              model,
              n: 1,
              ...(!model.startsWith('gpt-image')
                ? { response_format: 'b64_json' }
                : {}),
            },
      ),
    })
    if (!response.ok) throw Error(String(response.status))
    const data = await response.json()
    const b64 = sd ? data.images?.[0] : data.data?.[0]?.b64_json
    if (typeof b64 !== 'string' || b64.length > 14000000) throw Error()
    image = await jpeg(
      new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))]),
      shared,
    )
  } else {
    const result = await askModel(
      connection,
      profile,
      [
        {
          role: 'user',
          content:
            'Create a beautiful flat vector illustration of ' +
            JSON.stringify(prompt) +
            '. Output ONLY valid JSON in this exact format: {"top":"#261667","bottom":"#fd9067","layers":[["#ffdf90","M 200 180 A 56 56 0 1 0 312 180 A 56 56 0 1 0 200 180 Z"],["#314066","M0 410 L200 250 L512 430 V512 H0 Z"]]}. Change colors and shapes to match the request. Canvas 512 by 512, top and bottom are background gradient colors. Use 12 to 28 overlapping filled SVG path strings, distinctive silhouettes, details and highlights. No markdown or explanation.',
        },
      ],
      signal,
    )
    image = await renderArt(result.content, shared)
  }
  return {
    role: 'assistant',
    content: local
      ? 'Generated locally · SD-Turbo'
      : studio.imageUrl
        ? 'Generated image'
        : 'Vector illustration',
    image,
  }
}
