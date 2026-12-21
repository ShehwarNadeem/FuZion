import assert from 'node:assert/strict'
import test from 'node:test'
import { inlineParts } from '../lib/message-format.ts'
import { readAnswer } from '../lib/stream-answer.ts'
import { wantsTrends } from '../lib/assistant.ts'
import { renderTone, score, sampleRate } from '../lib/tones.ts'
test('bold supports repeated spans, inline code, unmatched markers and literal escapes', () => {
  const parts = inlineParts('**Chat** & **Files** `**literal**` **')
  assert.deepEqual(
    parts.filter((p) => p.kind === 'bold').map((p) => p.text),
    ['Chat', 'Files'],
  )
  assert.equal(parts.find((p) => p.kind === 'code').text, '**literal**')
  assert.equal(parts.at(-1).text, ' **')
  assert.equal(
    inlineParts('\\**literal**').some((p) => p.kind === 'bold'),
    false,
  )
})
test('stream parser joins split UTF-8 bytes and ignores reasoning channels', async () => {
  const lines =
    [
      { reasoning_content: 'private' },
      { content: '**Hey' },
      { content: ' 🌈**' },
    ]
      .map(
        (delta) =>
          'data: ' + JSON.stringify({ choices: [{ delta }] }) + '\r\n\r\n',
      )
      .join('') + 'data: [DONE]'
  const bytes = new TextEncoder().encode(lines)
  const stream = new ReadableStream({
    start(c) {
      for (const b of bytes) c.enqueue(new Uint8Array([b]))
      c.close()
    },
  })
  const parts = []
  const value = await readAnswer(
    new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } }),
    (p) => parts.push(p),
  )
  assert.equal(parts[0], '**Hey')
  assert.equal(value, '**Hey 🌈**')
  assert.equal(
    await readAnswer(
      Response.json({ choices: [{ message: { content: 'OK' } }] }),
    ),
    'OK',
  )
  await assert.rejects(readAnswer(Response.json({ choices: [] })))
})
test('regular FuZion questions skip trend lookups', () => {
  assert.equal(wantsTrends('What can you do in FuZion right now?'), false)
  assert.equal(wantsTrends('How do I change my current ringtone?'), false)
  assert.equal(wantsTrends('What games are popular today?'), true)
})
test('each selectable effect renders finite audio without clipping or long tails', () => {
  for (const key of Object.keys(score)) {
    const audio = renderTone(key)
    assert.ok(audio.length < sampleRate * 2, key)
    assert.ok(
      audio.some((v) => Math.abs(v) > 0.03),
      key,
    )
    assert.ok(
      audio.every((v) => Number.isFinite(v) && Math.abs(v) < 1),
      key,
    )
  }
})
