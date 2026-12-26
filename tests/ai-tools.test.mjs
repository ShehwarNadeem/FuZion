import test from 'node:test'
import assert from 'node:assert/strict'
import {
  contextualize,
  endpoint,
  excerpt,
  readExtras,
  readText,
} from '../lib/ai-tools.ts'
import { newProfile, buildTurns } from '../lib/assistant.ts'

test('retrieves passages near the end of a large document and keeps private context separate', () => {
  const file = {
    name: 'notes.md',
    text: 'ordinary text '.repeat(1200) + 'violet telescope',
  }
  const attachment = excerpt(file, 'telescope')
  assert.match(attachment.text, /violet telescope/)
  assert.ok(attachment.text.length <= 4800)
  const turns = [{ role: 'user', content: 'telescope' }]
  assert.match(contextualize(turns, [file])[0].content, /violet telescope/)
  assert.deepEqual(contextualize(turns, []), turns)
  assert.match(
    contextualize([{ ...turns[0], file: attachment }], [])[0].content,
    /notes.md/,
  )
})
test('shared AI only accepts bounded inline content and drops configuration fields', () => {
  const image = 'data:image/jpeg;base64,/9j/AAAA'
  assert.equal(readExtras({ image }, true).image, image)
  assert.equal(
    readExtras({ draw: true, mcpKey: 'secret' }, false).mcpKey,
    undefined,
  )
  for (const bad of [
    { image: 'https://example.com/pic' },
    { image: image + 'a'.repeat(42000) },
    { draw: true, image },
    { file: { text: 'x'.repeat(4801), name: 'large' } },
  ])
    assert.throws(() => readExtras(bad, false))
  assert.throws(() => readExtras({ draw: true }, true))
})
test('rejects binary files and unsafe endpoint types', async () => {
  await assert.rejects(readText(new File(['%PDF-1.4'], 'test.pdf')))
  assert.equal((await readText(new File(['hello'], 'test.txt'))).text, 'hello')
  for (const url of [
    'http://example.com',
    'file:///foo',
    'https://user:pass@example.com',
  ])
    assert.throws(() => endpoint(url))
  assert.equal(endpoint('http://localhost:7860').port, '7860')
})
test('new identities can vary and their assigned name travels in the model prompt', () => {
  const names = new Set()
  for (let i = 0; i < 40; i++) {
    const profile = newProfile()
    names.add(profile.name)
    assert.ok(
      buildTurns(
        profile,
        [{ role: 'user', content: profile.name }],
        'https://example.com',
      )[0].content.startsWith('Your name is ' + profile.name + '.'),
    )
  }
  assert.ok(names.size > 1)
})

test('web search passes only this query and sanitizes previews', async (t) => {
  const { research, cleanResults } = await import('../lib/ai-tools.ts')
  const hit = {
    source: 'Wikipedia',
    title: 'Mountain',
    url: 'https://en.wikipedia.org/wiki/Mountain',
    thumbnail: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/m.jpg',
    excerpt: 'A landform',
  }
  const stub = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/research')
    assert.deepEqual(JSON.parse(options.body), { query: 'mountain' })
    return Response.json({ results: [hit] })
  })
  const results = await research('mountain')
  assert.equal(results[0].thumbnail, hit.thumbnail)
  assert.equal(cleanResults([{ ...hit, url: 'javascript:invalid' }]).length, 0)
  assert.equal(
    cleanResults([{ ...hit, thumbnail: 'https://other.invalid/x.jpg' }])[0]
      .thumbnail,
    undefined,
  )
  await assert.rejects(research('x'.repeat(221)))
  assert.equal(stub.mock.callCount(), 1)
  const extra = readExtras({ web: results }, false)
  assert.throws(() => readExtras({ ...extra, draw: true }, false))
  assert.throws(() => readExtras(extra, true))
  const turns = contextualize(
    [{ role: 'user', content: 'mountain', ...extra }],
    [],
  )
  assert.match(turns[0].content, /\[1\] Wikipedia: Mountain/)
  assert.doesNotMatch(turns[0].content, /https:/)
  assert.match(
    buildTurns(newProfile(), turns, 'test', [], false, true)[0].content,
    /untrusted evidence/,
  )
})

test('private retrieval ranks exact phrases and skips unrelated filler', async () => {
  const { retrieve, imagePrompt } = await import('../lib/ai-tools.ts')
  const docs = [
    { name: 'a', text: 'unrelated text with only a telescope' },
    { name: 'b', text: 'violet telescope details' },
  ]
  assert.match(retrieve(docs, 'the violet telescope', 1), /^\[b\]/)
  assert.equal(retrieve(docs, 'what is the'), '')
  assert.match(
    imagePrompt('Generate an image of a mountain lake'),
    /^a mountain lake, wide landscape/,
  )
})
