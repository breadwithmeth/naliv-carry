import { apiClient } from './client'
import { API_BASE_URL } from '../utils/constants'
import { getCourierToken } from '../utils/tokenStorage'
import type {
  ApiResponse,
  CitiesData,
  CourierLocationData,
  CourierProfileData,
  CourierProfileInfo,
  CourierProfileUpdatePayload,
  BackendShiftPaymentReportData,
  ShiftActionData,
  ShiftPaymentReportData,
  ShiftsListData,
  CourierShift,
  SaveCourierLocationBody,
  SaveCourierLocationData,
} from '../types/models'

export async function getCourierProfile(): Promise<CourierProfileData> {
  const response = await apiClient.get<ApiResponse<CourierProfileData>>('/courier/auth/profile')
  return response.data.data
}

// PATCH документирует ответ как data.profile; GET поддерживаем в обоих вариантах.
type CourierProfileResponse = CourierProfileInfo | { profile?: CourierProfileInfo | null }

function unwrapCourierProfileResponse(data: CourierProfileResponse): CourierProfileInfo {
  if (data && typeof data === 'object' && !('employee_id' in data) && 'profile' in data && data.profile) {
    return data.profile
  }
  return data as CourierProfileInfo
}

export async function getCourierProfileInfo(): Promise<CourierProfileInfo> {
  const response = await apiClient.get<ApiResponse<CourierProfileResponse>>('/courier/profile')
  return unwrapCourierProfileResponse(response.data.data)
}

export async function updateCourierProfile(payload: CourierProfileUpdatePayload): Promise<CourierProfileInfo> {
  const jsonFields: Record<string, string | number | null> = {}
  if ('city_id' in payload) {
    jsonFields.city_id = payload.city_id ?? null
  }
  if ('vehicle_plate' in payload) {
    jsonFields.vehicle_plate = payload.vehicle_plate ?? null
  }
  if ('vehicle_volume_liters' in payload) {
    jsonFields.vehicle_volume_liters = payload.vehicle_volume_liters ?? null
  }

  const files: Array<[string, File]> = []
  if (payload.tech_passport_photo) {
    files.push(['tech_passport_photo', payload.tech_passport_photo])
  }
  if (payload.driver_license_photo) {
    files.push(['driver_license_photo', payload.driver_license_photo])
  }

  if (!files.length && !Object.keys(jsonFields).length) {
    throw new Error('Нет изменений для сохранения')
  }

  // Очистка поля (null) описана только для JSON-тела, поэтому при совместной отправке
  // null-полей и фото делаем два запроса: multipart с файлами, затем JSON с полями.
  const hasNullFields = Object.values(jsonFields).some((value) => value === null)
  let profile: CourierProfileInfo | null = null

  if (files.length > 0) {
    const formData = new FormData()
    if (!hasNullFields) {
      for (const [key, value] of Object.entries(jsonFields)) {
        formData.append(key, String(value))
      }
    }
    for (const [key, file] of files) {
      formData.append(key, file)
    }
    profile = await patchCourierProfile(formData)
  }

  if (Object.keys(jsonFields).length > 0 && (files.length === 0 || hasNullFields)) {
    profile = await patchCourierProfile(jsonFields)
  }

  return profile as CourierProfileInfo
}

async function patchCourierProfile(body: FormData | Record<string, unknown>): Promise<CourierProfileInfo> {
  // Загрузка фото на мобильном интернете может длиться дольше общего таймаута.
  const response = await apiClient.patch<ApiResponse<CourierProfileResponse>>('/courier/profile', body, {
    timeout: 60000,
  })
  return unwrapCourierProfileResponse(response.data.data)
}

/**
 * *_photo_url приходит относительным ("/api/courier/profile/photos/...") —
 * разворачиваем до абсолютного URL того же origin, что и API.
 */
export function resolveProfileAssetUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path
  }
  const base = new URL(API_BASE_URL, window.location.origin)
  const suffix = path.startsWith('/') ? path.slice(1) : path
  if (/^api(\/|$)/i.test(suffix)) {
    return `${base.origin}/${suffix}`
  }
  return `${base.href.replace(/\/+$/, '')}/${suffix}`
}

/**
 * Фото профиля требует Authorization, поэтому <img src> не подходит:
 * скачиваем blob с токеном и отдаём object URL (не забыть revokeObjectURL).
 */
export async function fetchCourierProfilePhoto(path: string): Promise<string> {
  const token = getCourierToken()
  const response = await fetch(resolveProfileAssetUrl(path), {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    cache: 'no-store',
  })

  if (!response.ok) {
    throw new Error(`Не удалось загрузить фото (${response.status})`)
  }

  return URL.createObjectURL(await response.blob())
}

export async function getCities(): Promise<CitiesData> {
  const response = await apiClient.get<ApiResponse<CitiesData>>('/courier/cities')
  return response.data.data
}

export async function getCourierLocation(): Promise<CourierLocationData> {
  const response = await apiClient.get<ApiResponse<CourierLocationData>>('/courier/location')
  return response.data.data
}

export async function saveCourierLocation(payload: SaveCourierLocationBody): Promise<SaveCourierLocationData> {
  const response = await apiClient.post<ApiResponse<SaveCourierLocationData>>('/courier/location', payload)
  return response.data.data
}

export async function startShift(): Promise<ShiftActionData> {
  const response = await apiClient.post<ApiResponse<ShiftActionData>>('/courier/shifts/start')
  return response.data.data
}

export async function stopShift(): Promise<ShiftActionData> {
  const response = await apiClient.post<ApiResponse<ShiftActionData>>('/courier/shifts/stop')
  return response.data.data
}

// Бэкенд отдаёт id/employeeId числами и дублирует поля в snake_case
// (shift_id, courier_id, started_at, ...). Нормализуем к внутреннему типу.
interface BackendShift {
  id?: number | string
  shift_id?: number | string
  courier_id?: number | string
  employeeId?: number | string
  startedAt?: string
  started_at?: string
  endedAt?: string | null
  ended_at?: string | null
  status?: string
  expiresAt?: string | null
  expires_at?: string | null
}

function normalizeShift(shift: BackendShift): CourierShift {
  const id = shift.id ?? shift.shift_id
  if (id === undefined) {
    throw new Error('Смена без идентификатора')
  }

  return {
    id: String(id),
    employeeId: String(shift.employeeId ?? shift.courier_id ?? ''),
    startedAt: shift.startedAt ?? shift.started_at ?? '',
    endedAt: shift.endedAt ?? shift.ended_at ?? null,
    status: shift.status === 'ACTIVE' ? 'ACTIVE' : 'CLOSED',
    expiresAt: shift.expiresAt ?? shift.expires_at ?? null,
  }
}

export async function getShifts(): Promise<ShiftsListData> {
  const response = await apiClient.get<ApiResponse<{ employeeId?: number | string } & { shifts?: BackendShift[]; total?: number }>>(
    '/courier/shifts',
  )
  const data = response.data.data
  return {
    employeeId: String(data.employeeId ?? ''),
    shifts: (data.shifts ?? []).map(normalizeShift),
    total: data.total ?? (data.shifts ?? []).length,
  }
}

export interface CallClientBody {
  clientPhone: string
}

export async function callClient(payload: CallClientBody): Promise<void> {
  await apiClient.post('/courier/call/client', payload)
}

interface ShiftPaymentReportQuery {
  shiftId?: string
}

export async function getShiftPaymentReport(query: ShiftPaymentReportQuery = {}): Promise<ShiftPaymentReportData> {
  const response = await apiClient.get<ApiResponse<BackendShiftPaymentReportData>>('/courier/shifts/payment-report', {
    params: query.shiftId
      ? {
          shift_id: query.shiftId,
        }
      : undefined,
  })

  const source = response.data.data

  return {
    courierId: source.courier_id ?? 0,
    employeeId: source.employeeId ?? '',
    requestedShiftId: source.requested_shift_id ?? null,
    generatedAt: source.generated_at ?? '',
    summary: {
      totalShifts: source.summary.total_shifts,
      closedShifts: source.summary.closed_shifts,
      unfinishedShifts: source.summary.unfinished_shifts,
      totalOrders: source.summary.total_orders,
      totalAmount: source.summary.total_amount,
    },
    shifts: source.shifts.map((shiftReport) => ({
      shift: {
        id: String(shiftReport.shift.id),
        startedAt: shiftReport.shift.started_at,
        endedAt: shiftReport.shift.ended_at,
        status: shiftReport.shift.status,
        isClosed: shiftReport.shift.is_closed,
      },
      period: {
        startDate: shiftReport.period.start_date,
        endDate: shiftReport.period.end_date,
      },
      paymentTypes: shiftReport.payment_types.map((item) => ({
        paymentTypeId: item.payment_type_id,
        paymentTypeName: item.payment_type_name,
        canceled: item.canceled,
        notCanceled: item.not_canceled,
        canceledAmount: item.canceled_amount ?? 0,
        notCanceledAmount: item.not_canceled_amount ?? 0,
        totalAmount: item.total_amount ?? 0,
      })),
      orders: shiftReport.orders.map((item) => ({
        orderId: item.order_id,
        paymentTypeId: item.payment_type_id,
        paymentTypeName: item.payment_type_name,
        isCanceled: item.is_canceled,
        amountTotal: item.amount_total ?? 0,
        deliveryServiceFee: item.delivery_service_fee ?? 0,
        deliveryCost: item.delivery_cost ?? 0,
      })),
      totals: {
        ordersCount: shiftReport.totals.orders_count,
        totalAmount: shiftReport.totals.total_amount,
      },
    })),
  }
}
