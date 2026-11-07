const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export function assertIsoDate(value, field = 'date') {
  if (!ISO_DATE_PATTERN.test(value)) {
    throw new TypeError(`${field} must use YYYY-MM-DD`)
  }

  const date = new Date(`${value}T00:00:00.000Z`)
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new TypeError(`${field} must be a valid calendar date`)
  }

  return value
}

export function currentDateInTimeZone(timeZone, now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now)
}

export function formatDateBr(isoDate) {
  const [year, month, day] = assertIsoDate(isoDate).split('-')
  return `${day}/${month}/${year}`
}

/** Dias corridos de `isoDate` até `referenceDate` (positivo = isoDate já passou). */
export function daysBetween(isoDate, referenceDate) {
  const ms = Date.parse(`${assertIsoDate(referenceDate)}T00:00:00Z`) -
    Date.parse(`${assertIsoDate(isoDate)}T00:00:00Z`)
  return Math.round(ms / 86_400_000)
}
