import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { SessionFileLock } from '../src/providers/session-file-lock.js'

test('only one process owner can acquire a session directory lock', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'wpp-session-lock-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const first = new SessionFileLock(directory)
  const second = new SessionFileLock(directory)

  await first.acquire()
  await assert.rejects(() => second.acquire(), (error) => {
    assert.equal(error.code, 'SESSION_LOCKED')
    return true
  })

  await first.release()
  await second.acquire()
  await second.release()
})
