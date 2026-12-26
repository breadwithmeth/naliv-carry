import { API_BASE_URL } from '../utils/constants'
import { getCourierToken } from '../utils/tokenStorage'

/**
 * Клиент SSE-потока GET {API_BASE}/courier/events?city=<city_id>.
 *
 * Используем fetch + ReadableStream, а не EventSource: EventSource не умеет
 * заголовок Authorization, а токен в URL передавать нельзя (попадает в логи).
 */

export interface CourierOrderEventPayload {
  order_id: number
  status: number
  at: string
}

export type CourierEvent =
  | { type: 'ready'; data: { channel?: string; at?: string } }
  | { type: 'my_order'; data: CourierOrderEventPayload }
  | { type: 'available_changed'; data: CourierOrderEventPayload }

export type CourierEventsConnectionState = 'connecting' | 'open' | 'reconnecting' | 'unavailable'

export interface CourierEventsOptions {
  cityId: number | null
  onEvent: (event: CourierEvent) => void
  onStateChange: (state: CourierEventsConnectionState) => void
}

interface SseFrame {
  event: string
  data: string
  id?: string
}

const INITIAL_BACKOFF_MS = 1_000
const MAX_BACKOFF_MS = 30_000
const STABLE_CONNECTION_MS = 15_000
/** Сервер шлёт heartbeat (`:`-строку) каждые 25 с; без данных дольше — соединение мёртвое. */
const IDLE_TIMEOUT_MS = 60_000

/** Ответы, после которых переподключаться бессмысленно (нет доступа / эндпоинта нет). */
const FATAL_HTTP_STATUSES = new Set([401, 403, 404])

class FatalStreamError extends Error {}

export function isCourierEventsSupported(): boolean {
  return (
    typeof fetch === 'function' &&
    typeof AbortController !== 'undefined' &&
    typeof TextDecoder !== 'undefined' &&
    typeof ReadableStream !== 'undefined'
  )
}

function buildEventsUrl(cityId: number | null): string {
  const base = API_BASE_URL.replace(/\/+$/, '')
  return cityId ? `${base}/courier/events?city=${encodeURIComponent(String(cityId))}` : `${base}/courier/events`
}

/** Разбирает один SSE-кадр (строки между пустыми строками). null — кадр без данных (heartbeat/комментарий). */
function parseFrame(raw: string): SseFrame | null {
  let event = 'message'
  let id: string | undefined
  const dataLines: string[] = []

  for (const line of raw.split('\n')) {
    if (!line || line.startsWith(':')) {
      continue
    }

    const colonIndex = line.indexOf(':')
    const field = colonIndex === -1 ? line : line.slice(0, colonIndex)
    let value = colonIndex === -1 ? '' : line.slice(colonIndex + 1)
    if (value.startsWith(' ')) {
      value = value.slice(1)
    }

    if (field === 'event') {
      event = value
    } else if (field === 'data') {
      dataLines.push(value)
    } else if (field === 'id') {
      id = value
    }
  }

  if (!dataLines.length && event === 'message') {
    return null
  }

  return { event, data: dataLines.join('\n'), id }
}

function toCourierEvent(frame: SseFrame): CourierEvent | null {
  let data: unknown = null
  if (frame.data) {
    try {
      data = JSON.parse(frame.data)
    } catch {
      return null
    }
  }

  if (frame.event === 'ready') {
    return { type: 'ready', data: (data ?? {}) as { channel?: string; at?: string } }
  }

  if (frame.event === 'my_order' || frame.event === 'available_changed') {
    if (typeof data !== 'object' || data === null) {
      return null
    }
    const payload = data as Partial<CourierOrderEventPayload>
    const orderId = Number(payload.order_id)
    if (!Number.isFinite(orderId)) {
      return null
    }
    return {
      type: frame.event,
      data: { order_id: orderId, status: Number(payload.status), at: String(payload.at ?? '') },
    }
  }

  return null
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve()
      return
    }
    const timer = window.setTimeout(done, ms)
    function done() {
      window.clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve()
    }
    signal.addEventListener('abort', done)
  })
}

/**
 * Одна сессия чтения потока. Резолвится, когда сервер закрыл поток;
 * бросает при сетевой ошибке, таймауте простоя или HTTP-ошибке.
 */
async function readStream(
  options: CourierEventsOptions,
  signal: AbortSignal,
  onOpen: () => void,
): Promise<void> {
  const token = getCourierToken()
  if (!token) {
    throw new FatalStreamError('Нет токена курьера')
  }

  const attempt = new AbortController()
  const abortAttempt = () => attempt.abort()
  signal.addEventListener('abort', abortAttempt)

  let idleTimer = 0
  const resetIdleTimer = () => {
    window.clearTimeout(idleTimer)
    idleTimer = window.setTimeout(abortAttempt, IDLE_TIMEOUT_MS)
  }

  try {
    resetIdleTimer()
    const response = await fetch(buildEventsUrl(options.cityId), {
      method: 'GET',
      headers: {
        Accept: 'text/event-stream',
        Authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
      signal: attempt.signal,
    })

    if (!response.ok) {
      if (FATAL_HTTP_STATUSES.has(response.status)) {
        throw new FatalStreamError(`SSE HTTP ${response.status}`)
      }
      throw new Error(`SSE HTTP ${response.status}`)
    }

    if (!response.body) {
      throw new FatalStreamError('ReadableStream недоступен')
    }

    onOpen()

    const reader = response.body.getReader()
    const decoder = new TextDecoder('utf-8')
    let buffer = ''

    for (;;) {
      const { value, done } = await reader.read()
      if (done) {
        return
      }

      resetIdleTimer()
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n?/g, '\n')

      let separatorIndex = buffer.indexOf('\n\n')
      while (separatorIndex !== -1) {
        const rawFrame = buffer.slice(0, separatorIndex)
        buffer = buffer.slice(separatorIndex + 2)
        const frame = parseFrame(rawFrame)
        const event = frame ? toCourierEvent(frame) : null
        if (event) {
          try {
            options.onEvent(event)
          } catch {
            // Listener errors must not kill the stream.
          }
        }
        separatorIndex = buffer.indexOf('\n\n')
      }
    }
  } finally {
    window.clearTimeout(idleTimer)
    signal.removeEventListener('abort', abortAttempt)
    attempt.abort()
  }
}

/**
 * Подключается к SSE и держит соединение с экспоненциальным backoff (1 с → 30 с).
 * Возвращает функцию остановки.
 */
export function connectCourierEvents(options: CourierEventsOptions): () => void {
  const controller = new AbortController()

  if (!isCourierEventsSupported()) {
    options.onStateChange('unavailable')
    return () => undefined
  }

  const loop = async () => {
    let backoffMs = INITIAL_BACKOFF_MS
    let isFirstAttempt = true

    while (!controller.signal.aborted) {
      options.onStateChange(isFirstAttempt ? 'connecting' : 'reconnecting')
      isFirstAttempt = false
      let openedAt = 0

      try {
        await readStream(options, controller.signal, () => {
          openedAt = Date.now()
          options.onStateChange('open')
        })
      } catch (error) {
        if (controller.signal.aborted) {
          return
        }
        if (error instanceof FatalStreamError) {
          options.onStateChange('unavailable')
          return
        }
      }

      if (controller.signal.aborted) {
        return
      }

      // Сбрасываем backoff, только если соединение прожило достаточно долго:
      // иначе сервер, рвущий поток сразу после открытия, получил бы шквал переподключений.
      if (openedAt && Date.now() - openedAt >= STABLE_CONNECTION_MS) {
        backoffMs = INITIAL_BACKOFF_MS
      }

      options.onStateChange('reconnecting')
      // Небольшой джиттер, чтобы курьеры не переподключались синхронно после рестарта сервера.
      await sleep(backoffMs + Math.floor(Math.random() * 300), controller.signal)
      backoffMs = Math.min(backoffMs * 2, MAX_BACKOFF_MS)
    }
  }

  void loop()

  return () => controller.abort()
}
