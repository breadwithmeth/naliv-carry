import { useEffect } from 'react'
import { getApiErrorMessage, isRetryableRequestError } from '../api/errors'
import { updateOrderStatus } from '../api/ordersApi'
import { useAuthStore } from '../store/authStore'
import { useOrdersStore } from '../store/ordersStore'
import { useSessionStore } from '../store/sessionStore'
import { getQueue, OFFLINE_QUEUE_CHANGED_EVENT, setQueue, type QueuedStatusUpdate } from '../utils/offlineQueue'
import { useSnackbar } from './useSnackbar'

const RETRY_INTERVAL_MS = 30_000

interface SyncOutcome {
  synced: number
  rejected: Array<{ item: QueuedStatusUpdate; message: string }>
}

let syncInFlight: Promise<SyncOutcome> | null = null

function removeFromQueue(target: QueuedStatusUpdate): void {
  setQueue(getQueue().filter((item) => !(item.orderId === target.orderId && item.status === target.status)))
}

function bumpAttempts(target: QueuedStatusUpdate): void {
  setQueue(
    getQueue().map((item) =>
      item.orderId === target.orderId && item.status === target.status
        ? { ...item, attempts: (item.attempts ?? 0) + 1 }
        : item,
    ),
  )
}

/**
 * Отправляет очередь по порядку. Очередь перечитывается из хранилища после каждого
 * элемента, чтобы не потерять записи, добавленные во время синхронизации.
 */
async function processQueue(): Promise<SyncOutcome> {
  const outcome: SyncOutcome = { synced: 0, rejected: [] }

  for (const item of getQueue()) {
    try {
      // already_taken / already_delivered / already_canceled приходят как success — это успех.
      await updateOrderStatus(item.orderId, item.status)
      removeFromQueue(item)
      outcome.synced += 1
    } catch (error) {
      if (isRetryableRequestError(error)) {
        // Сеть/5xx/408/429: оставляем элемент и последующие — порядок действий важен.
        bumpAttempts(item)
        break
      }

      // 4xx (включая 409) — окончательный отказ сервера, повтор не поможет.
      removeFromQueue(item)
      outcome.rejected.push({
        item,
        message: getApiErrorMessage(error, `Не удалось обновить заказ #${item.orderId}`),
      })
    }
  }

  return outcome
}

function syncQueueOnce(): Promise<SyncOutcome> {
  if (!syncInFlight) {
    syncInFlight = processQueue().finally(() => {
      syncInFlight = null
    })
  }
  return syncInFlight
}

export function useSyncQueue(): void {
  const isOnline = useSessionStore((state) => state.isOnline)
  const setLastSyncAt = useSessionStore((state) => state.setLastSyncAt)
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const refreshMyOrders = useOrdersStore((state) => state.refreshMyOrders)
  const { showError } = useSnackbar()

  useEffect(() => {
    if (!isOnline || !isAuthenticated) {
      return
    }

    let disposed = false

    const run = () => {
      if (disposed || !navigator.onLine || !getQueue().length) {
        return
      }

      syncQueueOnce()
        .then(({ synced, rejected }) => {
          if (disposed) {
            return
          }

          if (synced > 0 || rejected.length > 0) {
            setLastSyncAt(new Date().toISOString())
          }

          for (const { item, message } of rejected) {
            showError(message, { title: `Заказ #${item.orderId}: действие отклонено`, duration: 8 })
          }

          if (synced > 0 || rejected.length > 0) {
            refreshMyOrders().catch(() => {
              // Background refresh is best-effort.
            })
          }
        })
        .catch(() => {
          // Keep queue for the next retry cycle.
        })
    }

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        run()
      }
    }

    run()
    const intervalId = window.setInterval(run, RETRY_INTERVAL_MS)
    window.addEventListener(OFFLINE_QUEUE_CHANGED_EVENT, run)
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      disposed = true
      window.clearInterval(intervalId)
      window.removeEventListener(OFFLINE_QUEUE_CHANGED_EVENT, run)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [isAuthenticated, isOnline, refreshMyOrders, setLastSyncAt, showError])
}
