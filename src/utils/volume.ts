/**
 * Парсинг объёма кузова: запятая допустима ("2,5" → 2.5), округление до 0.1.
 * Возвращает null для пустой строки или нечислового ввода.
 */
export function parseVolumeLiters(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) {
    return null
  }

  const normalized = String(raw).trim().replace(',', '.')
  if (!normalized) {
    return null
  }

  const value = Number(normalized)
  if (!Number.isFinite(value)) {
    return null
  }

  return Math.round(value * 10) / 10
}

export function isValidVolumeLiters(value: number): boolean {
  return value >= 0.1 && value <= 99.9
}

/** Форматирование для показа: 2.5 → "2,5". */
export function formatVolumeLiters(value: number | null | undefined): string {
  if (value === null || value === undefined) {
    return ''
  }
  return String(value).replace('.', ',')
}
