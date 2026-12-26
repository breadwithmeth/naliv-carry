import { OFFLINE_QUEUE_KEY } from './constants'
import { safeGetItem, safeRemoveItem, safeSetItem } from './safeStorage'
import type { DeliveryStatus } from '../types/models'

/**
 * Отложенное изменение статуса заказа (офлайн-очередь).
 *
 * Семантика синхронизации (см. useSyncQueue):
 * - сетевая ошибка / 5xx / 408 / 429 — элемент остаётся, повторяем позже;
 * - успех, в том числе идемпотентные ответы `already_taken` / `already_delivered` /
 *   `already_canceled`, — элемент удаляется;
 * - прочие 4xx (включая 409 «Заказ уже назначен другому курьеру») — окончательный
 *   отказ: элемент удаляется, курьер получает сообщение сервера.
 */
export interface QueuedStatusUpdate {
  orderId: string
  status: DeliveryStatus
  createdAt: string
  /** Сколько раз запрос уже пытались отправить (для диагностики). */
  attempts?: number
}

const MAX_QUEUE_SIZE = 100

/** Событие окна, которым очередь сообщает об изменении (useSyncQueue запускает синхронизацию). */
export const OFFLINE_QUEUE_CHANGED_EVENT = 'naliv-carry:offline-queue-changed'

function isQueuedStatusUpdate(value: unknown): value is QueuedStatusUpdate {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const item = value as Record<string, unknown>
  return typeof item.orderId === 'string' && typeof item.status === 'string'
}

export function getQueue(): QueuedStatusUpdate[] {
  const raw = safeGetItem(OFFLINE_QUEUE_KEY)
  if (!raw) {
    return []
  }

  try {
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? parsed.filter(isQueuedStatusUpdate) : []
  } catch {
    return []
  }
}

export function setQueue(queue: QueuedStatusUpdate[]): boolean {
  if (!queue.length) {
    safeRemoveItem(OFFLINE_QUEUE_KEY)
    return true
  }
  return safeSetItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue.slice(-MAX_QUEUE_SIZE)))
}

function notifyQueueChanged(): void {
  try {
    window.dispatchEvent(new Event(OFFLINE_QUEUE_CHANGED_EVENT))
  } catch {
    // Old WebViews without the Event constructor — the periodic sync will pick it up.
  }
}

export function enqueueStatusUpdate(item: QueuedStatusUpdate): boolean {
  // Один заказ + один статус = одна запись: повтор того же действия не нужен,
  // сервер всё равно идемпотентен.
  const queue = getQueue().filter((entry) => !(entry.orderId === item.orderId && entry.status === item.status))
  queue.push(item)
  // Drop the oldest entries when the queue grows unbounded.
  const saved = setQueue(queue)
  notifyQueueChanged()
  return saved
}

export function clearQueue(): void {
  safeRemoveItem(OFFLINE_QUEUE_KEY)
}
