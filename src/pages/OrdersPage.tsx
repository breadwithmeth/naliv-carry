import { Button, Input, Spin, message } from 'antd'
import { RightOutlined, SearchOutlined } from '@ant-design/icons'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { getApiErrorMessage } from '../api/errors'
import { OrderCard } from '../features/orders/OrderCard'
import { useCloseShiftFlow } from '../hooks/useCloseShiftFlow'
import { useSnackbar } from '../hooks/useSnackbar'
import { selectCourierCityId, useCourierStore } from '../store/courierStore'
import { useOrdersStore } from '../store/ordersStore'
import { useSessionStore } from '../store/sessionStore'
import { useShiftsStore } from '../store/shiftsStore'
import type { Order } from '../types/models'

type OrdersTab = 'available' | 'my' | 'done' | 'problem' | 'all'

const ignore = () => {
  // Best-effort refresh: errors are shown elsewhere or the cached list stays.
}

function isActiveOrder(order: Order): boolean {
  return order.status === 'pending' || order.status === 'on_the_way'
}

function isProblemOrder(order: Order): boolean {
  return order.status === 'failed' || order.status === 'canceled_under_21' || order.status === 'canceled_client_rejected'
}

export function OrdersPage() {
  const navigate = useNavigate()
  const { showError } = useSnackbar()

  const setMode = useOrdersStore((state) => state.setMode)
  const myOrders = useOrdersStore((state) => (Array.isArray(state.orders) ? state.orders : []))
  const availableOrders = useOrdersStore((state) =>
    Array.isArray(state.availableOrders) ? state.availableOrders : [],
  )
  const deliveredOrders = useOrdersStore((state) =>
    Array.isArray(state.deliveredOrders) ? state.deliveredOrders : [],
  )
  const deliveredStats = useOrdersStore((state) => state.deliveredStats)
  const fetchOrders = useOrdersStore((state) => state.fetchOrders)
  const refreshMyOrders = useOrdersStore((state) => state.refreshMyOrders)
  const fetchAvailableOrders = useOrdersStore((state) => state.fetchAvailableOrders)
  const refreshAvailableOrders = useOrdersStore((state) => state.refreshAvailableOrders)
  const fetchDeliveredOrders = useOrdersStore((state) => state.fetchDeliveredOrders)
  const takeOrder = useOrdersStore((state) => state.takeOrder)
  const isLoading = useOrdersStore((state) => state.isLoading)

  const cityId = useCourierStore(selectCourierCityId)
  const cityName = useCourierStore((state) => {
    const id = selectCourierCityId(state)
    return state.profileInfo?.city?.name ?? state.cities.find((city) => city.city_id === id)?.name ?? null
  })
  const isOnline = useSessionStore((state) => state.isOnline)

  const activeShift = useShiftsStore((state) => state.activeShift)
  const isShiftLoading = useShiftsStore((state) => state.isLoading)
  const loadShifts = useShiftsStore((state) => state.loadShifts)
  const openShift = useShiftsStore((state) => state.openShift)
  const { requestCloseShift, isChecking: isCheckingOrders } = useCloseShiftFlow()

  const [tab, setTab] = useState<OrdersTab>(() => {
    const persisted = useOrdersStore.getState().orders
    return Array.isArray(persisted) && persisted.some(isActiveOrder) ? 'my' : 'available'
  })
  const initialTabRef = useRef(tab)
  const [query, setQuery] = useState('')
  const [deliveredLoadFailed, setDeliveredLoadFailed] = useState(false)
  const [deliveredByShiftId, setDeliveredByShiftId] = useState<number | null>(null)
  const [takingOrderId, setTakingOrderId] = useState<string | null>(null)

  useEffect(() => {
    if (initialTabRef.current === 'available') {
      // fetchOrders переключил бы режим store обратно на «мои» и остановил бы обновление доступных.
      refreshMyOrders().catch(ignore)
    } else {
      setMode('my')
      fetchOrders().catch(() => {
        // Ignored: page may use persisted/offline data.
      })
    }
    loadShifts().catch(() => {
      // Ignored: fallback period is used when the shift is unknown.
    })
  }, [fetchOrders, refreshMyOrders, setMode, loadShifts])

  // Режим store управляет фоновым обновлением (SSE/поллинг доступных заказов).
  useEffect(() => {
    if (tab !== 'available') {
      if (tab !== 'done' && useOrdersStore.getState().mode !== 'my') {
        setMode('my')
      }
      return
    }

    if (!cityId) {
      return
    }

    setMode('available')
    fetchAvailableOrders(cityId).catch(() => {
      // Cached list stays; realtime/polling will retry.
    })
  }, [tab, cityId, fetchAvailableOrders, setMode])

  useEffect(() => {
    return () => {
      if (useOrdersStore.getState().mode === 'available') {
        useOrdersStore.getState().setMode('my')
      }
    }
  }, [])

  useEffect(() => {
    if (tab !== 'done') {
      return
    }

    setDeliveredLoadFailed(false)

    const now = new Date()
    const formatDate = (date: Date): string =>
      `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

    const shiftId = activeShift ? Number(activeShift.id) : NaN
    if (Number.isInteger(shiftId) && shiftId > 0) {
      setDeliveredByShiftId(shiftId)
      fetchDeliveredOrders({ shiftId }).catch(() => {
        // Fallback: use client-side delivered orders from my-deliveries.
        setDeliveredLoadFailed(true)
      })
      return
    }

    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
    setDeliveredByShiftId(null)
    fetchDeliveredOrders({ startDate: formatDate(monthStart), endDate: formatDate(now) }).catch(() => {
      // Fallback: use client-side delivered orders from my-deliveries.
      setDeliveredLoadFailed(true)
    })
  }, [tab, activeShift, fetchDeliveredOrders])

  const doneOrders = deliveredLoadFailed ? myOrders.filter((order) => order.status === 'delivered') : deliveredOrders

  const activeOrders = useMemo(() => myOrders.filter(isActiveOrder), [myOrders])
  const problemCount = useMemo(() => myOrders.filter(isProblemOrder).length, [myOrders])
  const currentOrder = useMemo(
    () => activeOrders.find((order) => order.status === 'on_the_way') ?? activeOrders[0] ?? null,
    [activeOrders],
  )

  const filteredOrders = useMemo(() => {
    if (tab === 'available') {
      return availableOrders
    }

    const source = tab === 'done' ? doneOrders : myOrders
    const normalizedQuery = query.trim().toLowerCase()

    return source.filter((order) => {
      const searchMatch =
        !normalizedQuery ||
        `${order.id} ${order.customerName} ${order.address} ${order.customerPhone} ${order.businessName ?? ''}`
          .toLowerCase()
          .includes(normalizedQuery)

      const statusMatch =
        tab === 'all' ||
        (tab === 'my' && isActiveOrder(order)) ||
        (tab === 'done' && order.status === 'delivered') ||
        (tab === 'problem' && isProblemOrder(order))

      return searchMatch && statusMatch
    })
  }, [tab, availableOrders, myOrders, doneOrders, query])

  const tabs: Array<{ key: OrdersTab; label: string; count?: number }> = [
    { key: 'available', label: 'Доступные', count: cityId ? availableOrders.length : undefined },
    { key: 'my', label: 'Мои', count: activeOrders.length },
    { key: 'done', label: 'Выданы' },
    { key: 'problem', label: 'Проблемы', count: problemCount || undefined },
    { key: 'all', label: 'Все', count: myOrders.length || undefined },
  ]

  const handleTakeOrder = async (orderId: string): Promise<void> => {
    if (takingOrderId) {
      return
    }

    setTakingOrderId(orderId)

    try {
      const result = await takeOrder(orderId)
      message.success(result.alreadyDone ? result.message || 'Заказ уже у вас' : 'Заказ взят в доставку')
      refreshMyOrders().catch(ignore)
    } catch (error) {
      showError(getApiErrorMessage(error, 'Не удалось взять заказ в доставку'), { error })
      // 409: заказ забрал другой курьер — показываем актуальный список.
      if (cityId) {
        refreshAvailableOrders(cityId).catch(ignore)
      }
    } finally {
      setTakingOrderId(null)
    }
  }

  const handleShiftToggle = (): void => {
    if (isShiftLoading || isCheckingOrders) {
      return
    }

    if (!activeShift) {
      openShift()
        .then(() => message.success('Смена открыта'))
        .catch((error) => {
          showError(useShiftsStore.getState().errorMessage ?? 'Не удалось открыть смену', { error })
        })
      return
    }

    // Переключатель легко задеть, поэтому подтверждаем закрытие и без заказов в пути.
    void requestCloseShift({
      confirmWithoutOrders: {
        title: 'Закрыть смену?',
        content: 'Закройте смену, когда закончили работу. Открыть её снова можно здесь же.',
        cancelText: 'Остаться',
      },
    })
  }

  const isListLoading = isLoading && !filteredOrders.length

  return (
    <div className="screen">
      <section className="screen-hero screen-hero--compact">
        <div className="page-head">
          <h1 className="page-title">Заказы</h1>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(activeShift)}
            className="shift-switch"
            disabled={isShiftLoading || isCheckingOrders}
            onClick={handleShiftToggle}
          >
            На смене
            <span className="shift-switch__track" aria-hidden="true">
              <span className="shift-switch__thumb" />
            </span>
          </button>
        </div>
        <p className="page-sub">
          {cityName ?? 'Город не выбран'} · {isOnline ? 'обновляется само' : 'нет сети, показаны сохранённые'}
        </p>
      </section>

      {currentOrder && tab !== 'my' ? (
        <Link to={`/orders/${currentOrder.id}`} className="active-banner">
          <span className="active-banner__dot" aria-hidden="true" />
          <span className="active-banner__body">
            <span className="active-banner__title">
              {currentOrder.status === 'on_the_way' ? 'Заказ в пути' : 'Заказ ждёт вас'} · № {currentOrder.id}
            </span>
            <span className="active-banner__text">{currentOrder.address}</span>
          </span>
          <RightOutlined aria-hidden="true" />
        </Link>
      ) : null}

      <div className="list-tools">
        <div className="u-tabs" role="tablist" aria-label="Списки заказов">
          {tabs.map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              className="u-tab"
              onClick={() => setTab(item.key)}
            >
              {item.label}
              {item.count !== undefined ? <span className="u-tab__count">{item.count}</span> : null}
            </button>
          ))}
        </div>

        {tab !== 'available' ? (
          <Input
            allowClear
            prefix={<SearchOutlined aria-hidden="true" />}
            placeholder="Имя, адрес, телефон или №"
            aria-label="Поиск по заказам"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        ) : null}

        {tab === 'done' ? (
          <p className="list-note">
            {deliveredStats.totalDelivered
              ? `${deliveredByShiftId ? `За смену № ${deliveredByShiftId}` : 'За месяц'} оплачено ${deliveredStats.totalDelivered} заказов на ${deliveredStats.totalEarnings} ₸${
                  deliveredStats.totalTips ? `, из них чаевые ${deliveredStats.totalTips} ₸` : ''
                }`
              : deliveredByShiftId
                ? `За смену № ${deliveredByShiftId} оплаченных заказов нет`
                : 'За текущий месяц доставленных заказов нет'}
          </p>
        ) : null}
      </div>

      {tab === 'available' && !cityId ? (
        <div className="empty-state">
          <h2 className="empty-state__title">Город не выбран</h2>
          <p className="empty-state__text">Укажите город в профиле — по нему подбираются доступные заказы.</p>
          <Button className="touch-action secondary-action" onClick={() => navigate('/profile')}>
            Открыть профиль
          </Button>
        </div>
      ) : isListLoading ? (
        <div className="empty-state" aria-busy="true">
          <Spin />
          <p className="empty-state__text">Загружаем заказы</p>
        </div>
      ) : filteredOrders.length ? (
        <div className="order-list">
          {filteredOrders.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              variant={tab === 'available' ? 'available' : 'mine'}
              onTakeOrder={tab === 'available' ? (orderId) => void handleTakeOrder(orderId) : undefined}
              isTaking={takingOrderId === order.id}
              takeDisabled={Boolean(takingOrderId) || !isOnline}
            />
          ))}
        </div>
      ) : tab === 'available' ? (
        <div className="empty-state">
          <h2 className="empty-state__title">Свободных заказов нет</h2>
          <p className="empty-state__text">Список обновляется сам — новый заказ появится здесь.</p>
        </div>
      ) : tab === 'my' && !query ? (
        <div className="empty-state">
          <h2 className="empty-state__title">Активных заказов нет</h2>
          <p className="empty-state__text">Возьмите заказ из списка доступных.</p>
          <Button className="touch-action secondary-action" onClick={() => setTab('available')}>
            Смотреть доступные
          </Button>
        </div>
      ) : (
        <div className="empty-state">
          <h2 className="empty-state__title">Здесь пока пусто</h2>
          <p className="empty-state__text">Проверьте другой список или очистите поиск.</p>
          {query ? (
            <Button className="touch-action secondary-action" onClick={() => setQuery('')}>
              Очистить поиск
            </Button>
          ) : null}
        </div>
      )}
    </div>
  )
}
