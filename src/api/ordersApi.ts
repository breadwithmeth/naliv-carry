import axios from 'axios'
import { apiClient } from './client'
import type {
  ApiResponse,
  AvailableOrdersData,
  BackendDeliveryOrder,
  BackendOrderDetailsData,
  CancelOrderData,
  DeliverOrderData,
  DeliveredOrdersData,
  DeliveryStatus,
  MyDeliveriesData,
  Order,
  OrderActionResult,
  ReleaseOrderBody,
  ReleaseReason,
  ReleaseReasonCode,
  TakeOrderData,
} from '../types/models'

const releaseReasonLabels: Record<ReleaseReasonCode, string> = {
  wrong_order: 'Взял не тот заказ',
  breakdown: 'Поломка транспорта',
  shift_ended: 'Закончилась смена',
  health_issue: 'Плохое самочувствие',
  route_issue: 'Проблема с маршрутом',
  store_delay: 'Долгое ожидание в магазине',
  emergency: 'Форс-мажор',
  other: 'Другое',
}

function isReleaseReasonCode(value: unknown): value is ReleaseReasonCode {
  return typeof value === 'string' && value in releaseReasonLabels
}

function normalizeReleaseReasons(data: unknown): ReleaseReason[] {
  const source = Array.isArray(data)
    ? data
    : typeof data === 'object' && data !== null && 'reasons' in data
      ? (data as { reasons?: unknown }).reasons
      : null

  if (!Array.isArray(source)) {
    throw new Error('Сервер вернул некорректный список причин')
  }

  const reasons = source.flatMap((item): ReleaseReason[] => {
    if (isReleaseReasonCode(item)) {
      return [{ code: item, label: releaseReasonLabels[item] }]
    }

    if (typeof item !== 'object' || item === null) {
      return []
    }

    const value = item as Record<string, unknown>
    const code = value.code ?? value.value ?? value.reason

    if (!isReleaseReasonCode(code)) {
      return []
    }

    const label = value.label ?? value.name ?? value.title
    return [{ code, label: typeof label === 'string' && label.trim() ? label : releaseReasonLabels[code] }]
  })

  const uniqueReasons = reasons.filter(
    (reason, index) => reasons.findIndex((item) => item.code === reason.code) === index,
  )

  if (uniqueReasons.length === 0) {
    throw new Error('Сервер вернул пустой список причин')
  }

  return uniqueReasons
}

function normalizeStatus(statusName?: string, statusCode?: number): DeliveryStatus {
  // 31 — «Курьер рядом»: доставка идёт, ждём код от клиента.
  if (statusCode === 3 || statusCode === 31) {
    return 'on_the_way'
  }
  if (statusCode === 4) {
    return 'delivered'
  }
  if (statusCode === 5) {
    return 'failed'
  }
  if (statusCode === 53) {
    return 'canceled_under_21'
  }
  if (statusCode === 54) {
    return 'canceled_client_rejected'
  }

  const value = (statusName ?? '').toLowerCase()

  if (value.includes('доставляется') || value.includes('on the way')) {
    return 'on_the_way'
  }
  if (value.includes('доставлен') || value.includes('delivered')) {
    return 'delivered'
  }
  if (value.includes('не доставлен') || value.includes('failed')) {
    return 'failed'
  }
  if (value.includes('нет 21')) {
    return 'canceled_under_21'
  }
  if (value.includes('отказ') || value.includes('не принимает')) {
    return 'canceled_client_rejected'
  }

  return 'pending'
}

function mapBackendOrder(item: BackendDeliveryOrder): Order {
  const statusCode = item.current_status?.status ?? item.status?.status
  const statusName = item.current_status?.status_name ?? item.status?.status_name
  const resolvedPhone = item.user?.phone ?? item.user?.phone_number ?? '-'

  return {
    id: String(item.order_id),
    orderUuid: item.order_uuid ?? undefined,
    customerName: item.user?.name ?? 'Customer',
    customerPhone: resolvedPhone,
    businessId: item.business?.business_id,
    businessName: item.business?.name,
    businessAddress: item.business?.address,
    businessCity: item.business?.city,
    address: item.delivery_address?.address ?? item.business?.address ?? '-',
    notes: `Order UUID: ${item.order_uuid}`,
    status: normalizeStatus(statusName, statusCode),
    statusCode,
    statusName,
    deliveryPrice: item.delivery_price,
    courierTips: item.courier_tips,
    totalCost: item.total_cost,
    deliveryAddressName: item.delivery_address?.name,
    deliveryAddressCoordinates: item.delivery_address?.coordinates,
    deliveryAddressDetails: item.delivery_address?.details,
    paymentTypeName: item.payment_type?.name,
    statusHistory: item.status ? [{ status: item.status.status, statusName: item.status.status_name }] : undefined,
    itemsCount: item.items_count,
    extra: item.extra,
    createdAt: item.created_at,
    bonus: item.bonus,
    latitude: item.business?.coordinates?.lat,
    longitude: item.business?.coordinates?.lon,
    updatedAt: new Date().toISOString(),
  }
}

export async function getOrders(page = 1, limit = 20): Promise<{ orders: Order[]; pagination: MyDeliveriesData['pagination'] }> {
  const response = await apiClient.get<ApiResponse<MyDeliveriesData>>('/courier/orders/my-deliveries', {
    params: { page, limit },
  })

  return {
    orders: response.data.data.orders.map(mapBackendOrder),
    pagination: response.data.data.pagination,
  }
}

/** Статусы «в пути» у курьера: 3 «Доставляется» и 31 «Курьер рядом» (ждём код). */
const IN_DELIVERY_STATUS_CODES = [3, 31]

/**
 * Заказы курьера, которые сейчас в доставке. Фильтр по статусу на сервере, поэтому
 * не зависит от того, сколько заказов уместилось в первую страницу «моих доставок».
 */
export async function getOrdersInDelivery(): Promise<Order[]> {
  const pages = await Promise.all(
    IN_DELIVERY_STATUS_CODES.map((status) =>
      apiClient.get<ApiResponse<MyDeliveriesData>>('/courier/orders/my-deliveries', {
        params: { page: 1, limit: 100, status },
      }),
    ),
  )

  const seen: Record<string, true> = {}
  const result: Order[] = []
  for (const response of pages) {
    for (const item of response.data.data.orders) {
      const order = mapBackendOrder(item)
      if (!seen[order.id]) {
        seen[order.id] = true
        result.push(order)
      }
    }
  }
  return result
}

export async function getAvailableOrders(
  cityId: number,
  page = 1,
  limit = 20,
): Promise<{ orders: Order[]; pagination: MyDeliveriesData['pagination'] }> {
  const response = await apiClient.get<ApiResponse<AvailableOrdersData>>('/courier/orders/available', {
    params: { city: cityId, page, limit },
  })

  return {
    // Бэкенд отдаёт сюда только заказы в статусе 2 «Готов к выдаче», но сам статус не присылает.
    orders: response.data.data.orders.map((item) => {
      const order = mapBackendOrder(item)
      return order.statusCode === undefined ? { ...order, statusCode: 2, statusName: order.statusName ?? 'Готов к выдаче' } : order
    }),
    pagination: response.data.data.pagination,
  }
}

export interface DeliveredOrdersQuery {
  /** ID смены — при передаче start_date/end_date не нужны (бэкенд берет диапазон из смены) */
  shiftId?: number
  startDate?: string
  endDate?: string
  page?: number
  limit?: number
}

export async function getDeliveredOrders(query: DeliveredOrdersQuery = {}): Promise<{
  orders: Order[]
  statistics: DeliveredOrdersData['statistics']
  period?: DeliveredOrdersData['period']
  shift?: DeliveredOrdersData['shift']
  pagination: MyDeliveriesData['pagination']
}> {
  const { shiftId, startDate, endDate, page = 1, limit = 20 } = query

  const response = await apiClient.get<ApiResponse<DeliveredOrdersData>>('/courier/orders/delivered', {
    params:
      shiftId !== undefined
        ? { shift_id: shiftId, page, limit }
        : {
            start_date: startDate,
            end_date: endDate,
            page,
            limit,
          },
  })

  return {
    orders: response.data.data.orders.map(mapBackendOrder),
    statistics: response.data.data.statistics,
    period: response.data.data.period,
    shift: response.data.data.shift,
    pagination: response.data.data.pagination,
  }
}

export async function getOrderById(orderId: string): Promise<Order> {
  const response = await apiClient.get<ApiResponse<BackendOrderDetailsData>>(`/courier/orders/${orderId}`)
  const sourceOrder = response.data.data.order
  const order = mapBackendOrder(sourceOrder)

  order.statusHistory = sourceOrder.status_history?.map((item) => ({
    status: item.status,
    statusName: item.status_name,
    timestamp: item.timestamp ?? item.created_at,
  }))

  order.items = sourceOrder.items?.map((item) => ({
    relationId: item.relation_id,
    itemId: item.item_id,
    name: item.name,
    description: item.description,
    image: item.img,
    amount: item.amount ?? item.quantity,
    price: item.price,
    unit: item.unit,
    originalPrice: item.original_price,
    totalCost: item.total_cost,
  }))

  order.costSummary = sourceOrder.cost_summary
    ? {
        itemsTotal: sourceOrder.cost_summary.items_total ?? sourceOrder.cost_summary.products_total,
        deliveryPrice: sourceOrder.cost_summary.delivery_price,
        deliveryServiceFee: sourceOrder.cost_summary.delivery_service_fee,
        serviceFee: sourceOrder.cost_summary.service_fee,
        bonusUsed: sourceOrder.cost_summary.bonus_used,
        subtotal: sourceOrder.cost_summary.subtotal,
        totalSum: sourceOrder.cost_summary.total_sum,
        discount: sourceOrder.cost_summary.discount,
        finalTotal: sourceOrder.cost_summary.final_total,
      }
    : undefined

  order.notes = sourceOrder.delivery_address?.details?.comment ?? order.notes

  return order
}

/**
 * Взять заказ. Повторный запрос того же курьера сервер подтверждает как успех
 * (`data.already_taken: true`); чужой/неоплаченный/отменённый заказ — HTTP 409.
 */
export async function takeOrder(orderId: string): Promise<OrderActionResult> {
  const response = await apiClient.post<ApiResponse<TakeOrderData>>(`/courier/orders/${orderId}/take`)
  return {
    alreadyDone: response.data?.data?.already_taken === true,
    message: response.data?.message,
  }
}

/**
 * «Вручил». Повтор для уже доставленного заказа — успех с `already_delivered: true`.
 * Если на сервере включено подтверждение кодом, заказ не закрывается: клиенту уходит код в WhatsApp,
 * статус становится 31, и доставку завершает {@link confirmDeliveryCode}. Повторный вызов в статусе 31
 * отправляет клиенту новый код.
 */
export async function deliverOrder(orderId: string): Promise<OrderActionResult> {
  const response = await apiClient.post<ApiResponse<DeliverOrderData>>(`/courier/orders/${orderId}/deliver`)
  const data = response.data?.data
  return {
    alreadyDone: data?.already_delivered === true,
    message: response.data?.message,
    awaitingCode: data?.new_status?.status === 31 || Boolean(data?.delivery_confirmation),
  }
}

/** Код из WhatsApp клиента (4 цифры) — завершает доставку. 409 «уже доставлен» считаем успехом. */
export async function confirmDeliveryCode(orderId: string, code: string): Promise<OrderActionResult> {
  try {
    const response = await apiClient.post<ApiResponse<unknown>>(`/courier/orders/${orderId}/confirm-delivery`, { code })
    return { alreadyDone: false, message: response.data?.message }
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 409) {
      return { alreadyDone: true, message: 'Заказ уже доставлен' }
    }
    throw error
  }
}

export async function cancelOrderUnder21(orderId: string): Promise<ApiResponse<CancelOrderData>> {
  const response = await apiClient.post<ApiResponse<CancelOrderData>>(
    `/courier/orders/${orderId}/cancel-under-21`,
  )
  return response.data
}

export async function cancelOrderClientRejected(orderId: string): Promise<ApiResponse<CancelOrderData>> {
  const response = await apiClient.post<ApiResponse<CancelOrderData>>(
    `/courier/orders/${orderId}/cancel-client-rejected`,
  )
  return response.data
}

export async function getReleaseReasons(): Promise<ReleaseReason[]> {
  const response = await apiClient.get<ApiResponse<unknown>>('/courier/orders/release-reasons')
  return normalizeReleaseReasons(response.data.data)
}

export async function releaseOrder(orderId: string, payload: ReleaseOrderBody): Promise<string> {
  const response = await apiClient.post<ApiResponse<unknown>>(`/courier/orders/${orderId}/release`, payload)
  return response.data.message ?? 'Заказ освобожден'
}

export async function updateOrderStatus(orderId: string, status: DeliveryStatus): Promise<OrderActionResult> {
  if (status === 'on_the_way') {
    return takeOrder(orderId)
  }

  if (status === 'delivered') {
    return deliverOrder(orderId)
  }

  if (status === 'canceled_under_21' || status === 'canceled_client_rejected') {
    const response =
      status === 'canceled_under_21' ? await cancelOrderUnder21(orderId) : await cancelOrderClientRejected(orderId)
    return { alreadyDone: response.data?.already_canceled === true, message: response.message }
  }

  throw new Error('Unsupported status transition')
}
