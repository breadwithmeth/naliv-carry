import { apiClient } from './client'
import { normalizeShiftDocument, normalizeShiftDocumentTotals } from './courierApi'
import type {
  ApiResponse,
  BackendShiftDocument,
  BackendShiftDocumentTotals,
  ShiftDocumentOrder,
  TeamCourierRef,
  TeamShiftReport,
  TeamShiftRow,
  TeamShiftSettlementState,
  TeamShiftsListData,
  TeamShiftsSummaryData,
} from '../types/models'

/**
 * Расчёт по сменам всех курьеров: /api/courier/team/shifts…
 * Доступно только с правом shift_settlements (иначе бэкенд отвечает 403).
 */

export const SHIFT_SETTLEMENTS_PERMISSION = 'shift_settlements'

type Raw = Record<string, unknown>

const num = (value: unknown, fallback = 0): number => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

const str = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value : null)

const STATES: TeamShiftSettlementState[] = ['open', 'fixed', 'pending_orders', 'awaiting_document', 'legacy']

const state = (value: unknown): TeamShiftSettlementState =>
  STATES.includes(value as TeamShiftSettlementState) ? (value as TeamShiftSettlementState) : 'legacy'

const courier = (value: unknown): TeamCourierRef => {
  const source = (value ?? {}) as Raw
  return { courierId: num(source.courier_id), name: str(source.name) ?? str(source.login) }
}

const totals = (value: unknown) => normalizeShiftDocumentTotals((value ?? null) as BackendShiftDocumentTotals | null)

export interface TeamPeriod {
  /** YYYY-MM-DD, местное время (UTC+5) */
  startDate: string
  endDate: string
}

export async function getTeamShifts(
  query: TeamPeriod & { courierId?: number | null; page?: number; limit?: number },
): Promise<TeamShiftsListData> {
  const { startDate, endDate, courierId, page = 1, limit = 30 } = query
  const response = await apiClient.get<ApiResponse<{ shifts?: Raw[]; pagination?: Raw }>>('/courier/team/shifts', {
    params: {
      start_date: startDate,
      end_date: endDate,
      page,
      limit,
      ...(courierId ? { courier_id: courierId } : {}),
    },
  })
  const source = response.data.data
  const shifts: TeamShiftRow[] = (source.shifts ?? []).map((row) => ({
    shiftId: num(row.shift_id),
    courier: courier(row.courier),
    startedAt: str(row.started_at),
    endedAt: str(row.ended_at),
    isOpen: row.is_open === true,
    durationMinutes: num(row.duration_minutes),
    documentsCount: num(row.documents_count),
    pendingOrdersCount: num(row.pending_orders_count),
    settlementState: state(row.settlement_state),
    totals: row.totals ? totals(row.totals) : null,
  }))
  return {
    shifts,
    page: num(source.pagination?.page, page),
    totalPages: num(source.pagination?.totalPages, 1),
    total: num(source.pagination?.total, shifts.length),
  }
}

export async function getTeamShiftsSummary(query: TeamPeriod): Promise<TeamShiftsSummaryData> {
  const response = await apiClient.get<ApiResponse<{ couriers?: Raw[]; totals?: Raw }>>('/courier/team/shifts/summary', {
    params: { start_date: query.startDate, end_date: query.endDate },
  })
  const source = response.data.data
  const sum = (source.totals ?? {}) as Raw
  return {
    couriers: (source.couriers ?? []).map((row) => {
      const adjustments = (row.adjustments ?? {}) as Raw
      return {
        courier: courier(row.courier),
        shiftsCount: num(row.shifts_count),
        openShifts: num(row.open_shifts),
        shiftsWithoutDocuments: num(row.shifts_without_documents),
        workedMinutes: num(row.worked_minutes),
        totals: totals(row.totals),
        bonuses: num(adjustments.bonuses),
        deductions: num(adjustments.deductions),
        netPayout: num(row.net_payout),
      }
    }),
    totals: {
      ...totals(sum),
      shiftsCount: num(sum.shifts_count),
      workedMinutes: num(sum.worked_minutes),
      netPayout: num(sum.net_payout),
    },
  }
}

const previewOrder = (row: Raw): ShiftDocumentOrder => ({
  orderId: num(row.order_id),
  businessName: str(row.business_name),
  status: row.status == null ? null : num(row.status),
  statusName: str(row.status_name),
  paymentType: str(row.payment_type),
  isCash: row.is_cash === true,
  deliveryPay: num(row.delivery_pay),
  tips: num(row.tips),
  payout: num(row.payout),
  cashAmount: num(row.cash_amount),
  autoClosed: row.auto_closed === true,
})

export async function getTeamShiftReport(shiftId: number | string): Promise<TeamShiftReport> {
  const response = await apiClient.get<ApiResponse<{ report: Raw }>>(
    `/courier/team/shifts/${encodeURIComponent(String(shiftId))}`,
  )
  const report = response.data.data.report
  const preview = report.preview as Raw | null
  return {
    shiftId: num(report.shift_id),
    courier: courier(report.courier),
    startedAt: str(report.started_at),
    endedAt: str(report.ended_at),
    isOpen: report.is_open === true,
    durationMinutes: num(report.duration_minutes),
    settlementState: state(report.settlement_state),
    fixedTotals: totals(report.fixed_totals),
    expectedTotals: totals(report.expected_totals),
    preview: preview
      ? {
          totals: totals(preview.totals),
          orders: ((preview.orders ?? []) as Raw[]).map(previewOrder),
          pendingOrders: ((preview.pending_orders ?? []) as Raw[]).map((row) => ({
            orderId: num(row.order_id),
            businessName: str(row.business_name),
            status: row.status == null ? null : num(row.status),
            statusName: str(row.status_name),
          })),
        }
      : null,
    documents: ((report.documents ?? []) as BackendShiftDocument[]).flatMap((document) => {
      try {
        return [normalizeShiftDocument(document)]
      } catch {
        return []
      }
    }),
  }
}
