import { constants } from 'node:fs'
import { access, mkdir, open, readFile, unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { hostname } from 'node:os'
import { join } from 'node:path'

import { AppError } from '../utils/app-error.js'

const PROCESS_INSTANCE_ID = randomUUID()

async function isProcessAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error.code !== 'ESRCH'
  }
}

export class SessionFileLock {
  constructor(directory) {
    this.directory = directory
    this.path = join(directory, '.session.lock')
    this.handle = null
  }

  async acquire() {
    if (this.handle) return
    await mkdir(this.directory, { recursive: true })

    try {
      this.handle = await open(this.path, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY, 0o600)
    } catch (error) {
      if (error.code !== 'EEXIST' || !(await this.#removeStaleLock())) {
        throw new AppError(409, 'SESSION_LOCKED', 'Another process owns this messaging session')
      }

      this.handle = await open(this.path, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY, 0o600)
    }

    await this.handle.writeFile(JSON.stringify({
      pid: process.pid,
      hostname: hostname(),
      processInstanceId: PROCESS_INSTANCE_ID,
      acquiredAt: new Date().toISOString()
    }))
  }

  async release() {
    if (!this.handle) return
    await this.handle.close()
    this.handle = null

    try {
      await unlink(this.path)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }

  async #removeStaleLock() {
    try {
      await access(this.path)
      const owner = JSON.parse(await readFile(this.path, 'utf8'))
      const sameHost = owner.hostname === hostname()
      const reusedCurrentPid = sameHost &&
        owner.pid === process.pid &&
        owner.processInstanceId !== PROCESS_INSTANCE_ID

      if (reusedCurrentPid || (
        sameHost && Number.isInteger(owner.pid) && !(await isProcessAlive(owner.pid))
      )) {
        await unlink(this.path)
        return true
      }
    } catch {
      return false
    }

    return false
  }
}
