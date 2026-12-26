import { useEffect, useRef } from 'react'
import { useCourierStore } from '../store/courierStore'
import { useOrdersStore } from '../store/ordersStore'
import { useSessionStore } from '../store/sessionStore'
import { useShiftsStore } from '../store/shiftsStore'
import { usePageVisible } from './usePageVisible'
import { useSnackbar } from './useSnackbar'

/** Не чаще одного POST /courier/location за этот интервал. */
const MIN_SEND_INTERVAL_MS = 20_000
/** Отправляем, если сместились дальше этого расстояния от последней отправленной точки… */
const MIN_DISTANCE_M = 25
/** …или если с последней отправки прошло столько времени (даже стоя на месте). */
const MAX_SEND_INTERVAL_MS = 60_000
/** Как часто перепроверять условие «прошло 60 с», когда watchPosition молчит (курьер стоит). */
const HEARTBEAT_CHECK_MS = 15_000
/** Старый фикс не отправляем повторно как «текущий». */
const MAX_FIX_AGE_MS = 2 * 60_000

const WATCH_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  maximumAge: 10_000,
  timeout: 20_000,
}

interface Fix {
  lat: number
  lon: number
  takenAt: number
}

interface SentPoint {
  lat: number
  lon: number
  sentAt: number
}

/** Расстояние между точками в метрах (haversine). */
function distanceMeters(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const toRad = (value: number) => (value * Math.PI) / 180
  const earthRadius = 6_371_000
  const dLat = toRad(b.lat - a.lat)
  const dLon = toRad(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * earthRadius * Math.asin(Math.min(1, Math.sqrt(h)))
}

/**
 * Непрерывная отправка геопозиции курьера, пока приложение открыто.
 *
 * Активна, когда у курьера открыта смена или есть заказы в доставке. Пока вкладка
 * скрыта — watch снимается (в Telegram фоновую передачу делает приложение Traccar).
 * После отказа в доступе к геолокации — один снекбар и пауза до ручной отправки
 * точки на экране «Карта».
 */
export function useCourierLocationTracking(): void {
  const activeShift = useShiftsStore((state) => state.activeShift)
  const loadShifts = useShiftsStore((state) => state.loadShifts)
  const hasOrdersInDelivery = useOrdersStore((state) =>
    Array.isArray(state.orders) ? state.orders.some((order) => order.status === 'on_the_way') : false,
  )
  const saveLocation = useCourierStore((state) => state.saveLocation)
  const isOnline = useSessionStore((state) => state.isOnline)
  const isGeoPermissionDenied = useSessionStore((state) => state.isGeoPermissionDenied)
  const setGeoPermissionDenied = useSessionStore((state) => state.setGeoPermissionDenied)
  const setTrackingState = useSessionStore((state) => state.setLocationTrackingState)
  const setLastLocationSentAt = useSessionStore((state) => state.setLastLocationSentAt)
  const isVisible = usePageVisible()
  const { showError } = useSnackbar()

  const lastSentRef = useRef<SentPoint | null>(null)
  const isOnlineRef = useRef(isOnline)
  useEffect(() => {
    isOnlineRef.current = isOnline
  }, [isOnline])

  // Активная смена нужна для решения «следить или нет» — загружаем один раз при входе.
  useEffect(() => {
    loadShifts().catch(() => {
      // Without shift info we still track while orders are in delivery.
    })
  }, [loadShifts])

  const shouldTrack = Boolean(activeShift) || hasOrdersInDelivery
  const isSupported = typeof navigator !== 'undefined' && 'geolocation' in navigator

  useEffect(() => {
    if (!shouldTrack) {
      setTrackingState('off')
      return
    }
    if (!isSupported) {
      setTrackingState('unsupported')
      return
    }
    if (isGeoPermissionDenied) {
      setTrackingState('denied')
      return
    }
    if (!isVisible) {
      setTrackingState('paused')
      return
    }

    setTrackingState('active')

    let disposed = false
    let isSending = false
    let lastFix: Fix | null = null

    const maybeSend = (fix: Fix) => {
      if (disposed || isSending || !isOnlineRef.current) {
        return
      }

      const now = Date.now()
      if (now - fix.takenAt > MAX_FIX_AGE_MS) {
        return
      }

      const lastSent = lastSentRef.current
      if (lastSent) {
        const sinceLastSend = now - lastSent.sentAt
        if (sinceLastSend < MIN_SEND_INTERVAL_MS) {
          return
        }
        const moved = distanceMeters(lastSent, fix)
        if (moved <= MIN_DISTANCE_M && sinceLastSend < MAX_SEND_INTERVAL_MS) {
          return
        }
      }

      isSending = true
      saveLocation(fix.lat, fix.lon)
        .then(() => {
          const sentAt = Date.now()
          lastSentRef.current = { lat: fix.lat, lon: fix.lon, sentAt }
          setLastLocationSentAt(new Date(sentAt).toISOString())
        })
        .catch(() => {
          // Network/server error: the next fix or heartbeat tick will retry.
        })
        .finally(() => {
          isSending = false
        })
    }

    const handlePosition = (position: GeolocationPosition) => {
      if (disposed) {
        return
      }
      lastFix = {
        lat: position.coords.latitude,
        lon: position.coords.longitude,
        takenAt: position.timestamp || Date.now(),
      }
      maybeSend(lastFix)
    }

    let isRequestingFix = false

    const watchId = navigator.geolocation.watchPosition(
      handlePosition,
      (error) => {
        if (disposed) {
          return
        }
        if (error.code === error.PERMISSION_DENIED) {
          // Перестаём пытаться до ручного нажатия «Сохранить мою геолокацию» на карте.
          setGeoPermissionDenied(true)
          showError(
            'Доступ к геолокации запрещён — диспетчер не видит, где вы. Разрешите доступ и нажмите «Сохранить мою геолокацию» на экране «Карта».',
            { title: 'Геолокация отключена', duration: 8 },
          )
        }
        // TIMEOUT / POSITION_UNAVAILABLE: watch продолжает работать сам.
      },
      WATCH_OPTIONS,
    )

    // watchPosition может молчать, пока курьер стоит, — раз в 15 с проверяем условие «прошло 60 с».
    const heartbeatId = window.setInterval(() => {
      const now = Date.now()
      const lastSent = lastSentRef.current
      if (lastSent && now - lastSent.sentAt < MAX_SEND_INTERVAL_MS) {
        return
      }
      if (lastFix && now - lastFix.takenAt < MAX_FIX_AGE_MS) {
        maybeSend(lastFix)
        return
      }
      if (isRequestingFix || !isOnlineRef.current) {
        return
      }
      // Свежего фикса нет — запрашиваем разовый (ошибки обрабатывает watch).
      isRequestingFix = true
      navigator.geolocation.getCurrentPosition(
        (position) => {
          isRequestingFix = false
          handlePosition(position)
        },
        () => {
          isRequestingFix = false
        },
        WATCH_OPTIONS,
      )
    }, HEARTBEAT_CHECK_MS)

    return () => {
      disposed = true
      navigator.geolocation.clearWatch(watchId)
      window.clearInterval(heartbeatId)
    }
  }, [
    isGeoPermissionDenied,
    isSupported,
    isVisible,
    saveLocation,
    setGeoPermissionDenied,
    setLastLocationSentAt,
    setTrackingState,
    shouldTrack,
    showError,
  ])

  // Выход из аккаунта размонтирует хук — сбрасываем статус.
  useEffect(() => () => setTrackingState('off'), [setTrackingState])
}
