const BRAZIL_E164 = /^55[1-9]\d(?:9\d{8}|[2-5]\d{7})$/

export function normalizeBrazilianPhone(value) {
  const normalized = String(value ?? '').replace(/[\s()+-]/g, '')
  return BRAZIL_E164.test(normalized) ? normalized : null
}
