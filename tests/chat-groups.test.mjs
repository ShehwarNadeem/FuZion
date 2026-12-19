import test from 'node:test'
import assert from 'node:assert/strict'
import { groupChats } from '../lib/chat-groups.ts'

const chats = [
  { id: 'a', latest: 7 },
  { id: 'b', latest: 6 },
  { id: 'c', latest: 4, topic: 'Gaming' },
  { id: 'd', latest: 1 },
  { id: 'e', latest: 8 },
]
const prefs = { pins: ['d'], stars: ['b'], categories: { a: 'Gamer' } }
const ordered = (dev, options = prefs) =>
  groupChats(chats, dev, options).map(({ name, rows }) => [
    name,
    ...rows.map((t) => t.id),
  ])

test('stars precede both categories and pinned chats lead within a category', () => {
  const first = ['Starred', 'b']
  const code = ['Coder', 'd', 'e']
  const games = ['Gamer', 'a', 'c']
  assert.deepEqual(ordered(true), [first, code, games])
  assert.deepEqual(ordered(false), [first, games, code])
})

test('unstar returns the chat to its chosen category without duplicates', () => {
  const categories = { c: 'Coder', b: 'Gamer' }
  assert.deepEqual(ordered(false, { ...prefs, categories, stars: [] }), [
    ['Starred'],
    ['Gamer', 'b'],
    ['Coder', 'd', 'e', 'a', 'c'],
  ])
})
