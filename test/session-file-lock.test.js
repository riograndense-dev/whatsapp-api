import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { hostname, tmpdir } from 'node:os'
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

test('reclaims a lock left by an older container process reusing the same PID', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'wpp-stale-session-lock-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  await writeFile(join(directory, '.session.lock'), JSON.stringify({
    pid: process.pid,
    hostname: hostname(),
    processInstanceId: 'previous-container-process',
    acquiredAt: '2026-01-01T00:00:00.000Z'
  }))

  const lock = new SessionFileLock(directory)
  await lock.acquire()
  await lock.release()
})
