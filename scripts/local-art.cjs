'use strict'
// Optional extension for the authenticated Windows FuZion adapter. Do not expose a second HTTP listener.
const fs = require('node:fs/promises')
const path = require('node:path')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const run = promisify(execFile)
let active = false
module.exports = async function generate(root, body, response, send) {
  const text = body?.prompt
  if (
    body?.model !== 'fuzion/sd-turbo' ||
    typeof text !== 'string' ||
    !text.trim() ||
    text.length > 8000
  )
    return send(400)
  if (active) return send(429)
  active = true
  const controller = new AbortController()
  response.once('close', () => controller.abort())
  let dir
  try {
    dir = await fs.mkdtemp(path.join(root, 'render-'))
    const output = path.join(dir, 'image.png')
    const input = path.join(dir, 'input.txt')
    // No user-controlled command line, paths, network references or model modifiers.
    const prompt = text
      .replace(/[\x00-\x1f<>]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 700)
    await fs.writeFile(input, prompt, { flag: 'wx' })
    await run(
      path.join(root, 'engine', 'sd-cli.exe'),
      [
        '-m',
        path.join(root, 'sd_turbo.safetensors'),
        '--type',
        'f16',
        '--taesd',
        path.join(root, 'taesd.safetensors'),
        '--prompt-file',
        input,
        '-o',
        output,
        '-W',
        '512',
        '-H',
        '512',
        '--steps',
        '2',
        '--cfg-scale',
        '1',
        '--sampling-method',
        'euler',
        '-s',
        '-1',
        '-t',
        '4',
      ],
      {
        cwd: dir,
        windowsHide: true,
        timeout: 155000,
        signal: controller.signal,
        maxBuffer: 2097152,
      },
    )
    const png = await fs.readFile(output)
    if (!response.destroyed)
      send(200, { data: [{ b64_json: png.toString('base64') }] })
  } catch (e) {
    if (!response.destroyed) send(e.code === 'ENOENT' ? 503 : 502)
  } finally {
    if (dir)
      await fs
        .rm(dir, { recursive: true, force: true, maxRetries: 2 })
        .catch(() => {})
    active = false
  }
}
