import type { ShiftDocumentTotals } from '../types/models'
import { formatLocalDateTime } from './dateTime'
import { formatTenge } from './format'

/** «26.12.2026 07:20 – 26.12.2026 19:20» */
export function formatShiftPeriod(startedAt: string | null, endedAt: string | null): string {
  return `${formatLocalDateTime(startedAt, '—')} – ${formatLocalDateTime(endedAt, '—')}`
}

/** Итог взаимозачёта: «Сдать в кассу N ₸» / «Касса доплачивает N ₸» / «Взаимозачёт 0 ₸». */
export function describeShiftOffset(totals: ShiftDocumentTotals): { text: string; tone: string } {
  if (totals.courierToDeposit > 0) {
    return { text: `Сдать в кассу ${formatTenge(totals.courierToDeposit, '0 ₸')}`, tone: 'tone-warn' }
  }

  if (totals.companyToPay > 0) {
    return { text: `Касса доплачивает ${formatTenge(totals.companyToPay, '0 ₸')}`, tone: 'tone-ok' }
  }

  return { text: 'Взаимозачёт 0 ₸', tone: '' }
}
