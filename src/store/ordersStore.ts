import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import {
  cancelOrderClientRejected,
  cancelOrderUnder21,
  confirmDeliveryCode,
  deliverOrder,
  getAvailableOrders,
  getDeliveredOrders,
  getOrderById,
  getOrders,
  releaseOrder,
  takeOrder,
  updateOrderStatus,
} from '../api/ordersApi'
import { isRetryableRequestError } from '../api/errors'
import type { CancelOrderData, DeliveryStatus, Order, OrderActionResult, ReleaseOrderBody } from '../types/models'
import { enqueueStatusUpdate } from '../utils/offlineQueue'
import { safePersistStorage } from '../utils/persistStorage'

type OrdersViewMode = 'my' | 'available' | 'delivered'

interface OrdersState {
  orders: Order[]
  availableOrders: Order[]
  deliveredOrders: Order[]
  selectedOrder: Order | null
  mode: OrdersViewMode
  isLoading: boolean
  page: number
  limit: number
  total: number
  deliveredStats: {
    totalDelivered: number
    /** Доставка + чаевые */
    totalEarnings: number
    totalTips: number
    avgDeliveryPrice: number
  }
  fetchOrders: (page?: number, limit?: number) => Promise<void>
  fetchAvailableOrders: (cityId: number, page?: number, limit?: number) => Promise<void>
  fetchDeliveredOrders: (query?: {
    shiftId?: number
    startDate?: string
    endDate?: string
    page?: number
    limit?: number
  }) => Promise<void>
  fetchOrderById: (orderId: string) => Promise<Order | null>
  /** Показать заказ сразу из уже загруженных списков, пока грузятся подробности. */
  previewOrder: (orderId: string) => boolean
  /** Фоновое обновление «моих доставок» (SSE/поллинг): без спиннера и без смены mode. */
  refreshMyOrders: () => Promise<void>
  /** Фоновое обновление доступных заказов города: без спиннера и без смены mode. */
  refreshAvailableOrders: (cityId: number) => Promise<void>
  updateStatus: (orderId: string, status: DeliveryStatus) => Promise<void>
  takeOrder: (orderId: string) => Promise<OrderActionResult>
  deliverOrder: (orderId: string) => Promise<OrderActionResult>
  confirmDeliveryCode: (orderId: string, code: string) => Promise<OrderActionResult>
  /** Пометить заказ доставленным в списках и в открытом заказе. */
  markOrderDelivered: (orderId: string) => void
  cancelOrderUnder21: (orderId: string) => Promise<string>
  cancelOrderClientRejected: (orderId: string) => Promise<string>
  releaseOrder: (orderId: string, payload: ReleaseOrderBody) => Promise<string>
  setMode: (mode: OrdersViewMode) => void
}

interface PersistedOrdersState {
  orders?: unknown
  availableOrders?: unknown
  deliveredOrders?: unknown
  page?: unknown
  limit?: unknown
  total?: unknown
  mode?: unknown
}

function normalizeOrders(value: unknown): Order[] {
  return Array.isArray(value) ? (value as Order[]) : []
}

function normalizeNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function patchOrderStatus(orders: Order[], orderId: string, status: DeliveryStatus): Order[] {
  return orders.map((order) =>
    order.id === orderId ? { ...order, status, updatedAt: new Date().toISOString() } : order,
  )
}

function patchCanceledOrder(
  order: Order,
  status: DeliveryStatus,
  statusCode: number,
  statusName: string,
  timestamp: string,
  appendHistory = true,
): Order {
  return {
    ...order,
    status,
    statusCode,
    statusName,
    updatedAt: timestamp,
    statusHistory: appendHistory
      ? [
          ...(order.statusHistory ?? []),
          {
            status: statusCode,
            statusName,
            timestamp,
          },
        ]
      : order.statusHistory,
  }
}

const CANCELED_STATUS_FALLBACK_NAMES: Record<'canceled_under_21' | 'canceled_client_rejected', string> = {
  canceled_under_21: 'Отменён: нет 21 года',
  canceled_client_rejected: 'Отменён: клиент отказался',
}

/** Идемпотентный ответ (already_canceled) содержит только new_status.status — дополняем поля. */
function resolveCanceledStatus(
  data: CancelOrderData | undefined,
  status: 'canceled_under_21' | 'canceled_client_rejected',
  fallbackCode: number,
): { statusCode: number; statusName: string; timestamp: string; alreadyCanceled: boolean } {
  return {
    statusCode: data?.new_status?.status ?? fallbackCode,
    statusName: data?.new_status?.status_name ?? CANCELED_STATUS_FALLBACK_NAMES[status],
    timestamp: data?.new_status?.timestamp ?? new Date().toISOString(),
    alreadyCanceled: data?.already_canceled === true,
  }
}

const PERSISTED_ORDERS_LIMIT = 20

/** Заказ без тяжёлых полей (товары, история, расчёт) — для списка и хранилища. */
function toListOrder(order: Order): Order {
  const { items, statusHistory, costSummary, ...rest } = order
  void statusHistory
  void costSummary
  return { ...rest, itemsCount: order.itemsCount ?? items?.length }
}

let refreshMyOrdersInFlight: Promise<void> | null = null
let refreshAvailableInFlight: Promise<void> | null = null

function patchCanceledOrders(
  orders: Order[],
  orderId: string,
  status: DeliveryStatus,
  statusCode: number,
  statusName: string,
  timestamp: string,
  appendHistory = true,
): Order[] {
  return orders.map((order) =>
    order.id === orderId
      ? patchCanceledOrder(order, status, statusCode, statusName, timestamp, appendHistory)
      : order,
  )
}

export const useOrdersStore = create<OrdersState>()(
  persist(
    (set, get) => ({
      orders: [],
      availableOrders: [],
      deliveredOrders: [],
      selectedOrder: null,
      mode: 'my',
      isLoading: false,
      page: 1,
      limit: 20,
      total: 0,
      deliveredStats: {
        totalDelivered: 0,
        totalEarnings: 0,
        totalTips: 0,
        avgDeliveryPrice: 0,
      },
      setMode: (mode) => set({ mode }),
      fetchOrders: async (page = 1, limit = 20) => {
        set({ isLoading: true })

        try {
          const response = await getOrders(page, limit)
          set({
            orders: response.orders,
            mode: 'my',
            page: response.pagination.page,
            limit: response.pagination.limit,
            total: response.pagination.total,
          })
        } finally {
          set({ isLoading: false })
        }
      },
      fetchAvailableOrders: async (cityId, page = 1, limit = 20) => {
        set({ isLoading: true })

        try {
          const response = await getAvailableOrders(cityId, page, limit)
          set({
            availableOrders: response.orders,
            mode: 'available',
            page: response.pagination.page,
            limit: response.pagination.limit,
            total: response.pagination.total,
          })
        } finally {
          set({ isLoading: false })
        }
      },
      fetchDeliveredOrders: async (query = {}) => {
        set({ isLoading: true })

        try {
          const response = await getDeliveredOrders(query)
          set({
            deliveredOrders: response.orders,
            mode: 'delivered',
            page: response.pagination.page,
            limit: response.pagination.limit,
            total: response.pagination.total,
            deliveredStats: {
              totalDelivered: response.statistics.total_delivered,
              totalEarnings: response.statistics.total_earnings,
              totalTips: response.statistics.total_tips ?? 0,
              avgDeliveryPrice: response.statistics.avg_delivery_price,
            },
          })
        } finally {
          set({ isLoading: false })
        }
      },
      fetchOrderById: async (orderId: string) => {
        try {
          const order = await getOrderById(orderId)
          set((state) => {
            const orders = normalizeOrders(state.orders)
            const exists = orders.some((item) => item.id === order.id)
            // Взятый курьером заказ сразу появляется в «моих»; прочие открытые
            // заказы в список не дописываем — иначе он растёт без предела.
            const nextOrders = exists
              ? orders.map((item) => (item.id === order.id ? { ...item, ...toListOrder(order) } : item))
              : order.status === 'on_the_way'
                ? [...orders, toListOrder(order)]
                : orders
            return { selectedOrder: order, orders: nextOrders }
          })
          return order
        } catch {
          return null
        }
      },
      previewOrder: (orderId: string) => {
        const state = get()
        if (state.selectedOrder?.id === orderId) {
          return true
        }
        const found = [
          ...normalizeOrders(state.orders),
          ...normalizeOrders(state.availableOrders),
          ...normalizeOrders(state.deliveredOrders),
        ].find((order) => order.id === orderId)
        if (!found) {
          return false
        }
        set({ selectedOrder: found })
        return true
      },
      refreshMyOrders: () => {
        if (refreshMyOrdersInFlight) {
          return refreshMyOrdersInFlight
        }

        refreshMyOrdersInFlight = (async () => {
          try {
            const response = await getOrders(1, 20)
            const isMyMode = get().mode === 'my'
            set({
              orders: response.orders,
              ...(isMyMode
                ? {
                    page: response.pagination.page,
                    limit: response.pagination.limit,
                    total: response.pagination.total,
                  }
                : {}),
            })
          } finally {
            refreshMyOrdersInFlight = null
          }
        })()

        return refreshMyOrdersInFlight
      },
      refreshAvailableOrders: (cityId: number) => {
        if (refreshAvailableInFlight) {
          return refreshAvailableInFlight
        }

        refreshAvailableInFlight = (async () => {
          try {
            const response = await getAvailableOrders(cityId, 1, 20)
            const isAvailableMode = get().mode === 'available'
            set({
              availableOrders: response.orders,
              ...(isAvailableMode
                ? {
                    page: response.pagination.page,
                    limit: response.pagination.limit,
                    total: response.pagination.total,
                  }
                : {}),
            })
          } finally {
            refreshAvailableInFlight = null
          }
        })()

        return refreshAvailableInFlight
      },
      updateStatus: async (orderId: string, status: DeliveryStatus) => {
        set((state) => ({
          orders: patchOrderStatus(normalizeOrders(state.orders), orderId, status),
          availableOrders: patchOrderStatus(normalizeOrders(state.availableOrders), orderId, status),
          deliveredOrders: patchOrderStatus(normalizeOrders(state.deliveredOrders), orderId, status),
          selectedOrder:
            state.selectedOrder?.id === orderId
              ? { ...state.selectedOrder, status, updatedAt: new Date().toISOString() }
              : state.selectedOrder,
        }))

        try {
          // already_* ответы — обычный успех, оптимистичный статус уже применён.
          await updateOrderStatus(orderId, status)
        } catch (error) {
          if (!isRetryableRequestError(error)) {
            // 4xx (в т.ч. 409) — окончательный отказ: откатываем оптимизм, перечитывая заказы.
            get()
              .refreshMyOrders()
              .catch(() => {
                // Background refresh is best-effort.
              })
            throw error
          }

          enqueueStatusUpdate({
            orderId,
            status,
            createdAt: new Date().toISOString(),
          })
          throw new Error('Status update queued for sync')
        }
      },
      takeOrder: async (orderId: string) => {
        // already_taken (повтор того же курьера) — такой же успех, как обычное взятие.
        const result = await takeOrder(orderId)
        set((state) => ({
          orders: patchOrderStatus(normalizeOrders(state.orders), orderId, 'on_the_way'),
          availableOrders: normalizeOrders(state.availableOrders).filter((order) => order.id !== orderId),
          selectedOrder:
            state.selectedOrder?.id === orderId
              ? { ...state.selectedOrder, status: 'on_the_way', statusCode: 3, statusName: 'Доставляется' }
              : state.selectedOrder,
        }))
        return result
      },
      deliverOrder: async (orderId: string) => {
        const result = await deliverOrder(orderId)
        if (result.awaitingCode) {
          // Заказ ещё не закрыт: ждём код клиента.
          set((state) => ({
            selectedOrder:
              state.selectedOrder?.id === orderId
                ? { ...state.selectedOrder, status: 'on_the_way', statusCode: 31, statusName: 'Курьер рядом' }
                : state.selectedOrder,
          }))
          return result
        }
        get().markOrderDelivered(orderId)
        return result
      },
      confirmDeliveryCode: async (orderId: string, code: string) => {
        const result = await confirmDeliveryCode(orderId, code)
        get().markOrderDelivered(orderId)
        return result
      },
      markOrderDelivered: (orderId: string) => {
        // already_delivered — заказ уже доставлен, применяем тот же патч.
        set((state) => {
          const selectedDeliveredOrder: Order | null =
            state.selectedOrder?.id === orderId
              ? {
                  ...state.selectedOrder,
                  status: 'delivered',
                  statusCode: 4,
                  statusName: 'Доставлен',
                }
              : null

          return {
            orders: patchOrderStatus(normalizeOrders(state.orders), orderId, 'delivered'),
            deliveredOrders: normalizeOrders(state.deliveredOrders).some((order) => order.id === orderId)
              ? patchOrderStatus(normalizeOrders(state.deliveredOrders), orderId, 'delivered')
              : [
                  ...normalizeOrders(state.deliveredOrders),
                  ...(selectedDeliveredOrder ? [selectedDeliveredOrder] : []),
                ],
            selectedOrder: selectedDeliveredOrder ?? state.selectedOrder,
          }
        })
      },
      cancelOrderUnder21: async (orderId: string) => {
        const response = await cancelOrderUnder21(orderId)
        const {
          statusCode: status,
          statusName,
          timestamp,
          alreadyCanceled,
        } = resolveCanceledStatus(response.data, 'canceled_under_21', 53)

        set((state) => ({
          orders: patchCanceledOrders(
            normalizeOrders(state.orders),
            orderId,
            'canceled_under_21',
            status,
            statusName,
            timestamp,
            !alreadyCanceled,
          ),
          availableOrders: normalizeOrders(state.availableOrders).filter((order) => order.id !== orderId),
          selectedOrder:
            state.selectedOrder?.id === orderId
              ? patchCanceledOrder(
                  state.selectedOrder,
                  'canceled_under_21',
                  status,
                  statusName,
                  timestamp,
                  !alreadyCanceled,
                )
              : state.selectedOrder,
        }))

        return response.message ?? 'Заказ отменен'
      },
      cancelOrderClientRejected: async (orderId: string) => {
        const response = await cancelOrderClientRejected(orderId)
        const {
          statusCode: status,
          statusName,
          timestamp,
          alreadyCanceled,
        } = resolveCanceledStatus(response.data, 'canceled_client_rejected', 54)

        set((state) => ({
          orders: patchCanceledOrders(
            normalizeOrders(state.orders),
            orderId,
            'canceled_client_rejected',
            status,
            statusName,
            timestamp,
            !alreadyCanceled,
          ),
          availableOrders: normalizeOrders(state.availableOrders).filter((order) => order.id !== orderId),
          selectedOrder:
            state.selectedOrder?.id === orderId
              ? patchCanceledOrder(
                  state.selectedOrder,
                  'canceled_client_rejected',
                  status,
                  statusName,
                  timestamp,
                  !alreadyCanceled,
                )
              : state.selectedOrder,
        }))

        return response.message ?? 'Заказ отменен'
      },
      releaseOrder: async (orderId: string, payload: ReleaseOrderBody) => {
        const responseMessage = await releaseOrder(orderId, payload)

        set((state) => ({
          orders: normalizeOrders(state.orders).filter((order) => order.id !== orderId),
          availableOrders: normalizeOrders(state.availableOrders).filter((order) => order.id !== orderId),
          selectedOrder: state.selectedOrder?.id === orderId ? null : state.selectedOrder,
        }))

        return responseMessage
      },
    }),
    {
      name: 'naliv-carry-orders',
      storage: safePersistStorage,
      // v2: храним только короткий список «моих» заказов без товаров и истории.
      version: 2,
      migrate: (persistedState) => {
        const persisted = (persistedState ?? {}) as PersistedOrdersState
        return {
          orders: normalizeOrders(persisted.orders).slice(0, PERSISTED_ORDERS_LIMIT).map(toListOrder),
          mode: persisted.mode,
        } as unknown as OrdersState
      },
      merge: (persistedState, currentState) => {
        const persisted = persistedState as PersistedOrdersState
        return {
          ...currentState,
          ...persisted,
          orders: normalizeOrders(persisted?.orders),
          availableOrders: normalizeOrders(persisted?.availableOrders),
          deliveredOrders: normalizeOrders(persisted?.deliveredOrders),
          mode: persisted?.mode === 'available' || persisted?.mode === 'delivered' ? persisted.mode : 'my',
          page: normalizeNumber(persisted?.page, currentState.page),
          limit: normalizeNumber(persisted?.limit, currentState.limit),
          total: normalizeNumber(persisted?.total, currentState.total),
        }
      },
      partialize: (state) => ({
        orders: normalizeOrders(state.orders).slice(0, PERSISTED_ORDERS_LIMIT).map(toListOrder),
        mode: state.mode,
      }),
    },
  ),
)
