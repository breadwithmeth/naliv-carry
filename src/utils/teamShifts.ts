import type { TeamShiftSettlementState } from '../types/models'

/** Расчётный день — по времени Казахстана (UTC+5), как на бэкенде */
const KZ_OFFSET_MS = 5 * 60 * 60 * 1000

export function kzDateString(date: Date): string {
  return new Date(date.getTime() + KZ_OFFSET_MS).toISOString().slice(0, 10)
}

export type TeamPeriodKey = 'today' | 'yesterday' | 'week' | 'month'

export const TEAM_PERIODS: Array<{ key: TeamPeriodKey; label: string }> = [
  { key: 'today', label: 'Сегодня' },
  { key: 'yesterday', label: 'Вчера' },
  { key: 'week', label: '7 дней' },
  { key: 'month', label: '30 дней' },
]

const DAY_MS = 24 * 60 * 60 * 1000

export function teamPeriodRange(key: TeamPeriodKey, now = new Date()): { startDate: string; endDate: string } {
  const today = kzDateString(now)
  switch (key) {
    case 'yesterday': {
      const day = kzDateString(new Date(now.getTime() - DAY_MS))
      return { startDate: day, endDate: day }
    }
    case 'week':
      return { startDate: kzDateString(new Date(now.getTime() - 6 * DAY_MS)), endDate: today }
    case 'month':
      return { startDate: kzDateString(new Date(now.getTime() - 29 * DAY_MS)), endDate: today }
    default:
      return { startDate: today, endDate: today }
  }
}

/** «7 ч 05 мин» */
export function formatWorked(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes))
  const hours = Math.floor(safe / 60)
  const rest = safe % 60
  return hours > 0 ? `${hours} ч ${String(rest).padStart(2, '0')} мин` : `${rest} мин`
}

export function describeSettlementState(
  state: TeamShiftSettlementState,
  pendingOrdersCount = 0,
): { text: string; tone: string } {
  switch (state) {
    case 'open':
      return { text: 'Смена идёт', tone: 'tone-ok' }
    case 'fixed':
      return { text: 'Закреплено', tone: '' }
    case 'pending_orders':
      return { text: `Не завершено заказов: ${pendingOrdersCount}`, tone: 'tone-warn' }
    case 'awaiting_document':
      return { text: 'Документ формируется', tone: 'tone-warn' }
    default:
      return { text: 'До документов смен', tone: 'tone-muted' }
  }
}
