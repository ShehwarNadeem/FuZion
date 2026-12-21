import test from 'node:test'
import assert from 'node:assert/strict'
import {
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
  assert.deepEqual(output, [
    { role: 'system', content: 'Your name is Byte. Be playful.' },
    ...turns,
  ])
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
  assert.equal(
    next[0].content,
    'Your name is Orbit. Be concise.\n\nExplain promises.',
  )
  assert.deepEqual(next.slice(1), turns.slice(1))
  assert.deepEqual(turns[0], { role: 'user', content: 'Explain promises.' })
})
