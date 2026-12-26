export function getFiniteNumber(value: number | null | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

/** «6 751 ₸»; дробная часть — только если она есть. */
export function formatTenge(value: number | null | undefined, fallback = '—'): string {
  const amount = getFiniteNumber(value)
  if (amount === undefined) {
    return fallback
  }

  const hasFraction = Math.round(amount * 100) % 100 !== 0
  return `${amount.toLocaleString('ru-RU', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  })} ₸`
}

/** «+1 300 ₸» / «−200 ₸» для начислений. */
export function formatSignedTenge(value: number | null | undefined, fallback = '—'): string {
  const amount = getFiniteNumber(value)
  if (amount === undefined) {
    return fallback
  }

  if (amount < 0) {
    return `−${formatTenge(Math.abs(amount))}`
  }

  return `+${formatTenge(amount)}`
}

export function pluralize(count: number, one: string, few: string, many: string): string {
  const mod10 = Math.abs(count) % 10
  const mod100 = Math.abs(count) % 100

  if (mod10 === 1 && mod100 !== 11) {
    return one
  }

  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return few
  }

  return many
}

export function formatItemsCount(count: number): string {
  return `${count} ${pluralize(count, 'позиция', 'позиции', 'позиций')}`
}

/** Оплата наличными (а не «безналичный расчёт»). */
export function isCashPayment(paymentTypeName: string | null | undefined): boolean {
  const name = String(paymentTypeName ?? '').toLowerCase()
  return name.includes('нал') && !name.includes('безнал')
}

/** «3 ч 12 мин» с момента startedMs (см. getDateTimeMs в utils/dateTime). */
export function formatDurationSince(startedMs: number | null | undefined, nowMs = Date.now()): string | null {
  if (typeof startedMs !== 'number' || !Number.isFinite(startedMs) || startedMs > nowMs) {
    return null
  }

  const totalMinutes = Math.floor((nowMs - startedMs) / 60_000)
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60

  return hours > 0 ? `${hours} ч ${minutes} мин` : `${minutes} мин`
}
