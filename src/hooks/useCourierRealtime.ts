import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { connectCourierEvents, type CourierEvent } from '../api/courierEvents'
import { selectCourierCityId, useCourierStore } from '../store/courierStore'
import { useOrdersStore } from '../store/ordersStore'
import { useSessionStore } from '../store/sessionStore'
import { usePageVisible } from './usePageVisible'

const MY_ORDER_DEBOUNCE_MS = 400
const AVAILABLE_DEBOUNCE_MS = 1_000
const POLL_MY_ORDERS_MS = 30_000
const POLL_AVAILABLE_MS = 20_000

function ignore(): void {
  // Background refresh is best-effort; persisted data stays on screen.
}

/** Открыт ли сейчас экран деталей этого заказа. */
function isOrderDetailsOpen(pathname: string, orderId: string): boolean {
  return pathname === `/orders/${orderId}`
}

/**
 * Realtime-обновления заказов курьера.
 *
 * - SSE GET /courier/events?city=<city_id> (fetch-стрим с Authorization, переподключение 1 с → 30 с);
 * - `my_order` → перечитать «мои доставки» и открытый заказ;
 * - `available_changed` → перечитать доступные заказы города (debounce 1 с), если список показан;
 * - пока SSE не подключён и вкладка видима — поллинг: доставки раз в 30 с, доступные раз в 20 с.
 *
 * Монтируется один раз внутри Router для авторизованного курьера: размонтирование
 * при выходе закрывает поток и останавливает таймеры.
 */
export function useCourierRealtime(): void {
  const { pathname } = useLocation()
  const isOnline = useSessionStore((state) => state.isOnline)
  const realtimeState = useSessionStore((state) => state.realtimeState)
  const setRealtimeState = useSessionStore((state) => state.setRealtimeState)
  const cityId = useCourierStore(selectCourierCityId)
  const hasProfileInfo = useCourierStore((state) => state.profileInfo !== null)
  const loadProfileInfo = useCourierStore((state) => state.loadProfileInfo)
  const loadCities = useCourierStore((state) => state.loadCities)
  const mode = useOrdersStore((state) => state.mode)
  const refreshMyOrders = useOrdersStore((state) => state.refreshMyOrders)
  const refreshAvailableOrders = useOrdersStore((state) => state.refreshAvailableOrders)
  const fetchOrderById = useOrdersStore((state) => state.fetchOrderById)
  const isVisible = usePageVisible()

  const pathnameRef = useRef(pathname)
  const modeRef = useRef(mode)
  useEffect(() => {
    pathnameRef.current = pathname
    modeRef.current = mode
  }, [pathname, mode])

  // Город для подписки берём из профиля; если его нет — из списка городов (selectedCityId).
  const cityLookupStartedRef = useRef(false)
  useEffect(() => {
    if (cityId || !isOnline || cityLookupStartedRef.current) {
      return
    }
    cityLookupStartedRef.current = true
    const loadCityFallback = () => loadCities().catch(ignore)
    if (hasProfileInfo) {
      loadCityFallback()
      return
    }
    loadProfileInfo()
      .then(() => {
        if (!selectCourierCityId(useCourierStore.getState())) {
          loadCityFallback()
        }
      })
      .catch(loadCityFallback)
  }, [cityId, hasProfileInfo, isOnline, loadCities, loadProfileInfo])

  // SSE-подключение: перезапускается при смене города и при восстановлении сети.
  useEffect(() => {
    if (!isOnline) {
      setRealtimeState('idle')
      return
    }

    let myOrdersTimer = 0
    let availableTimer = 0
    const changedOrderIds = new Set<string>()

    const flushMyOrders = () => {
      refreshMyOrders().catch(ignore)
      for (const orderId of changedOrderIds) {
        if (isOrderDetailsOpen(pathnameRef.current, orderId)) {
          fetchOrderById(orderId).catch(ignore)
        }
      }
      changedOrderIds.clear()
    }

    const scheduleAvailable = () => {
      if (!cityId || modeRef.current !== 'available') {
        return
      }
      window.clearTimeout(availableTimer)
      availableTimer = window.setTimeout(() => {
        refreshAvailableOrders(cityId).catch(ignore)
      }, AVAILABLE_DEBOUNCE_MS)
    }

    const handleEvent = (event: CourierEvent) => {
      switch (event.type) {
        case 'ready':
          // После (пере)подключения догоняем пропущенные изменения.
          window.clearTimeout(myOrdersTimer)
          flushMyOrders()
          scheduleAvailable()
          break
        case 'my_order':
          changedOrderIds.add(String(event.data.order_id))
          window.clearTimeout(myOrdersTimer)
          myOrdersTimer = window.setTimeout(flushMyOrders, MY_ORDER_DEBOUNCE_MS)
          break
        case 'available_changed':
          scheduleAvailable()
          break
      }
    }

    const disconnect = connectCourierEvents({
      cityId,
      onEvent: handleEvent,
      onStateChange: setRealtimeState,
    })

    return () => {
      disconnect()
      window.clearTimeout(myOrdersTimer)
      window.clearTimeout(availableTimer)
      setRealtimeState('idle')
    }
  }, [cityId, fetchOrderById, isOnline, refreshAvailableOrders, refreshMyOrders, setRealtimeState])

  // Возврат в приложение: события могли потеряться, пока WebView был заморожен.
  const wasVisibleRef = useRef(isVisible)
  useEffect(() => {
    const becameVisible = isVisible && !wasVisibleRef.current
    wasVisibleRef.current = isVisible
    if (becameVisible && isOnline) {
      refreshMyOrders().catch(ignore)
    }
  }, [isOnline, isVisible, refreshMyOrders])

  // Резервный поллинг — только когда SSE не подключён и вкладка видима.
  const isSseOpen = realtimeState === 'open'
  useEffect(() => {
    if (isSseOpen || !isVisible || !isOnline) {
      return
    }
    const intervalId = window.setInterval(() => {
      refreshMyOrders().catch(ignore)
    }, POLL_MY_ORDERS_MS)
    return () => window.clearInterval(intervalId)
  }, [isOnline, isSseOpen, isVisible, refreshMyOrders])

  useEffect(() => {
    if (isSseOpen || !isVisible || !isOnline || !cityId || mode !== 'available') {
      return
    }
    const intervalId = window.setInterval(() => {
      refreshAvailableOrders(cityId).catch(ignore)
    }, POLL_AVAILABLE_MS)
    return () => window.clearInterval(intervalId)
  }, [cityId, isOnline, isSseOpen, isVisible, mode, refreshAvailableOrders])
}
