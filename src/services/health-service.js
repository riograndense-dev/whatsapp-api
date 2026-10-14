function baseStatus(config) {
  return {
    service: config.serviceName,
    timestamp: new Date().toISOString(),
    uptimeSeconds: process.uptime()
  }
}

export function getHealth(config) {
  return { status: 'ok', ...baseStatus(config) }
}

export async function getReadiness(config, readinessChecks) {
  const checks = {}

  await Promise.all([...readinessChecks.entries()].map(async ([name, check]) => {
    try {
      checks[name] = await check() ? 'up' : 'down'
    } catch {
      checks[name] = 'down'
    }
  }))

  const ready = Object.values(checks).every((status) => status === 'up')

  return {
    ready,
    payload: {
      status: ready ? 'ready' : 'not_ready',
      ...baseStatus(config),
      checks
    }
  }
}
