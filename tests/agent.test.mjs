import assert from 'node:assert/strict'
import test from 'node:test'
import {
  hostOnline,
  mayWrite,
  questionLimits,
  maxCursor,
  sessionMinutes,
} from '../lib/agent-policy.ts'

const now = new Date(100000)
const share = {
  hostId: 'owner',
  guestId: 'friend',
  maxTurns: 5,
  cursor: 0,
  expires: new Date(110000),
  heartbeat: new Date(90000),
}
test('only the guest can ask and only the host can answer', () => {
  for (const sender of ['owner', 'friend', 'third']) {
    assert.equal(mayWrite(share, sender, 0, now), sender === 'friend')
    assert.equal(
      mayWrite({ ...share, cursor: 1 }, sender, 1, now),
      sender === 'owner',
    )
  }
})
test('duplicate sends, skipped turns, expired sessions and offline hosts cannot run prompts', () => {
  assert.equal(mayWrite({ ...share, cursor: 2 }, 'friend', 0, now), false)
  assert.equal(mayWrite(share, 'friend', 2, now), false)
  assert.equal(mayWrite(share, 'friend', 0, share.expires), false)
  const offline = { ...share, heartbeat: new Date(65000) }
  assert.equal(hostOnline(offline, now), false)
  assert.equal(mayWrite(offline, 'friend', 0, now), false)
})
test('extended sessions allow every exchange through the final reply, then stop', () => {
  assert.ok(questionLimits.includes(200) && questionLimits.includes(500))
  assert.equal(maxCursor, 1000)
  assert.ok(sessionMinutes.includes(1440))
  for (const maxTurns of questionLimits) {
    for (let i = 0; i < maxTurns * 2; i++)
      assert.ok(
        mayWrite(
          { ...share, maxTurns, cursor: i },
          i % 2 ? 'owner' : 'friend',
          i,
          now,
        ),
      )
    const cursor = 2 * maxTurns
    assert.ok(
      mayWrite(
        { ...share, maxTurns, cursor: cursor - 1 },
        'owner',
        cursor - 1,
        now,
      ),
    )
    assert.equal(
      mayWrite({ ...share, maxTurns, cursor }, 'friend', cursor, now),
      false,
    )
  }
})
