import test from 'node:test'
import assert from 'node:assert/strict'
import {
  compact,
  wantsTrends,
  providerFor,
  providerURL,
  safeModel,
  buildTurns,
  localAdapter,
  newProfile,
  portraits,
  readProfile,
} from '../lib/assistant.ts'

const profile = { name: 'Byte', picture: 2, personality: 'Be playful.' }
const turns = [
  { role: 'user', content: 'Explain promises.' },
  { role: 'assistant', content: 'They track future results.' },
  { role: 'user', content: 'An example?' },
]

test('first avatar comes from the AI gallery and survives profile reloads', () => {
  const initial = newProfile()
  assert.ok(portraits[initial.picture])
  assert.deepEqual(readProfile(JSON.parse(JSON.stringify(initial))), initial)
  assert.deepEqual(
    readProfile({ ...profile, token: 'private', history: turns }),
    profile,
  )
  for (const invalid of [
    null,
    {},
    { ...profile, name: ' ' },
    { ...profile, picture: portraits.length },
    { ...profile, picture: -1 },
    { ...profile, personality: 'x'.repeat(801) },
  ])
    assert.equal(readProfile(invalid), null)
})

test('a system message supplies the current personality without changing saved turns', () => {
  const output = buildTurns(
    profile,
    turns,
    'https://example.org/v1/chat/completions',
  )
  assert.equal(output[0].role, 'system')
  assert.match(output[0].content, /Your name is Byte\.\nBe playful\./)
  assert.match(output[0].content, /FuZion by Shehwar Nadeem/)
  assert.deepEqual(output.slice(1), turns)
  assert.equal(turns[0].content, 'Explain promises.')
})
test('FuZion adapter accepts user and assistant only and gets the latest profile once', () => {
  const first = buildTurns(profile, turns, localAdapter)
  const next = buildTurns(
    { ...profile, name: 'Orbit', personality: 'Be concise.' },
    turns,
    localAdapter,
  )
  assert.deepEqual(
    first.map((m) => m.role),
    ['user', 'assistant', 'user'],
  )
  assert.match(next[0].content, /Your name is Orbit\.\nBe concise\./)
  assert.ok(next[0].content.endsWith('Explain promises.'))
  assert.deepEqual(next.slice(1), turns.slice(1))
  assert.deepEqual(turns[0], { role: 'user', content: 'Explain promises.' })
})
test('long conversations keep the latest turn, whole pairs, and bounded older excerpts', () => {
  const log = Array.from({ length: 81 }, (_, i) => ({
    role: i % 2 ? 'assistant' : 'user',
    content: 'topic ' + i + ' ' + 'a'.repeat(700),
  }))
  const { recent, summary, omitted } = compact(log)
  assert.ok(omitted > 0 && omitted % 2 === 0)
  assert.equal(recent[0].role, 'user')
  assert.equal(recent.at(-1).content, log.at(-1).content)
  assert.ok(summary.includes('topic 0') && summary.length <= 1600)
  assert.equal(log.length, 81)
})
test('current requests use trends with honest fallback and no carryover of source metadata', () => {
  assert.ok(wantsTrends('What is trending today?'))
  assert.equal(wantsTrends('Write a for loop'), false)
  const feed = [
    { title: 'Tech item', source: 'Example', url: 'https://example.org' },
  ]
  const messages = buildTurns(profile, turns, 'test', feed, true)
  assert.match(messages[0].content, /Example: Tech item/)
  assert.match(
    buildTurns(profile, turns, 'test', [], true)[0].content,
    /trends are unavailable/,
  )
})
test('shared labels only resolve to built-in providers', () => {
  assert.equal(
    providerFor('https://private.example/v1/chat/completions'),
    'Custom',
  )
  assert.equal(providerURL('https://untrusted.example'), '')
  assert.equal(
    providerURL('Claude'),
    'https://api.anthropic.com/v1/chat/completions',
  )
  assert.equal(providerURL('FuZion adapter'), localAdapter)
  assert.equal(safeModel('sk-not-a-model'), false)
  assert.equal(safeModel('qwen/qwen3.5-9b'), true)
})
