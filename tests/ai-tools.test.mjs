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
