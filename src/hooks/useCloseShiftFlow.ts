import { App, message } from 'antd'
import { useCallback, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getOrdersInDelivery } from '../api/ordersApi'
import { useOrdersStore } from '../store/ordersStore'
import { useShiftsStore } from '../store/shiftsStore'
import type { Order } from '../types/models'
import { pluralize } from '../utils/format'
import { useSnackbar } from './useSnackbar'

interface CloseShiftConfirm {
  title: string
  content: string
  cancelText?: string
}

interface RequestCloseShiftOptions {
  /** Подтверждение, когда заказов в пути нет (например, для переключателя «На смене»). */
  confirmWithoutOrders?: CloseShiftConfirm
}

function isInDelivery(order: Order): boolean {
  return order.status === 'on_the_way' || order.statusCode === 3 || order.statusCode === 31
}

/**
 * Заказы курьера в пути. Спрашиваем сервер (фильтр по статусу), а без сети —
 * берём последний известный список «моих доставок» из store.
 */
async function loadOrdersInDelivery(): Promise<Order[]> {
  try {
    return await getOrdersInDelivery()
  } catch {
    const cached = useOrdersStore.getState().orders
    return Array.isArray(cached) ? cached.filter(isInDelivery) : []
  }
}

function buildInDeliveryWarning(orders: Order[]): string {
  const count = orders.length
  const numbers = orders.map((order) => `#${order.id}`).join(', ')
  return (
    `У вас ${count} ${pluralize(count, 'заказ', 'заказа', 'заказов')} в пути: ${numbers}. ` +
    (count === 1
      ? 'Он не войдёт в документ этой смены и попадёт в дополнительный документ после доставки. '
      : 'Они не войдут в документ этой смены и попадут в дополнительный документ после доставки. ') +
    'Не отмечайте доставку позже, чем через 2 часа: заказ, не отмеченный 12 часов, закроется без оплаты.'
  )
}

/**
 * Закрытие смены: предупреждаем о заказах в пути, закрываем и открываем документ смены.
 */
export function useCloseShiftFlow() {
  const navigate = useNavigate()
  const { modal } = App.useApp()
  const { showError } = useSnackbar()
  const closeShift = useShiftsStore((state) => state.closeShift)
  const [isChecking, setIsChecking] = useState(false)

  const performClose = useCallback(async (): Promise<void> => {
    try {
      const result = await closeShift()
      message.success(result.message ?? 'Смена закрыта')
      if (result.document) {
        navigate(`/shifts/documents/${result.document.documentId}`, { state: { document: result.document } })
      }
      // Заказы в пути остаются у курьера — обновляем «мои доставки» в фоне.
      useOrdersStore
        .getState()
        .refreshMyOrders()
        .catch(() => undefined)
    } catch (error) {
      showError(useShiftsStore.getState().errorMessage ?? 'Не удалось закрыть смену', { error })
    }
  }, [closeShift, navigate, showError])

  const requestCloseShift = useCallback(
    async (options: RequestCloseShiftOptions = {}): Promise<void> => {
      if (isChecking || useShiftsStore.getState().isLoading) {
        return
      }

      setIsChecking(true)
      let inDelivery: Order[] = []
      try {
        inDelivery = await loadOrdersInDelivery()
      } finally {
        setIsChecking(false)
      }

      if (inDelivery.length > 0) {
        modal.confirm({
          title: 'Закрыть смену?',
          content: buildInDeliveryWarning(inDelivery),
          okText: 'Закрыть смену',
          cancelText: 'Отмена',
          centered: true,
          onOk: performClose,
        })
        return
      }

      if (options.confirmWithoutOrders) {
        modal.confirm({
          title: options.confirmWithoutOrders.title,
          content: options.confirmWithoutOrders.content,
          okText: 'Закрыть смену',
          cancelText: options.confirmWithoutOrders.cancelText ?? 'Отмена',
          centered: true,
          onOk: performClose,
        })
        return
      }

      await performClose()
    },
    [isChecking, modal, performClose],
  )

  return { requestCloseShift, isChecking }
}
