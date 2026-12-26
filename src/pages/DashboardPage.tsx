import { Button, Input, Spin, message } from 'antd'
import { RightOutlined } from '@ant-design/icons'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useSnackbar } from '../hooks/useSnackbar'
import { useCourierStore } from '../store/courierStore'
import { useOrdersStore } from '../store/ordersStore'
import { useShiftsStore } from '../store/shiftsStore'
import { formatLocalTime, getDateTimeMs } from '../utils/dateTime'

const PAGE_OPENED_AT_MS = Date.now()
const finishedOrderStatuses = new Set(['delivered', 'failed', 'canceled_under_21', 'canceled_client_rejected'])

export function DashboardPage() {
  const navigate = useNavigate()
  const orders = useOrdersStore((state) => (Array.isArray(state.orders) ? state.orders : []))
  const fetchOrders = useOrdersStore((state) => state.fetchOrders)
  const activeShift = useShiftsStore((state) => state.activeShift)
  const location = useCourierStore((state) => state.location)
  const loadLocation = useCourierStore((state) => state.loadLocation)
  const isOrdersLoading = useOrdersStore((state) => state.isLoading)
  const isShiftLoading = useShiftsStore((state) => state.isLoading)
  const shiftsError = useShiftsStore((state) => state.errorMessage)
  const openShift = useShiftsStore((state) => state.openShift)
  const closeShift = useShiftsStore((state) => state.closeShift)
  const loadShifts = useShiftsStore((state) => state.loadShifts)
  const [searchOrderId, setSearchOrderId] = useState('')
  const { showError } = useSnackbar()

  const lastLocationMs = getDateTimeMs(location?.updated_at)
  const locationAgeMs = lastLocationMs ? PAGE_OPENED_AT_MS - lastLocationMs : null
  const isLocationStale =
    !location || !lastLocationMs || (locationAgeMs ?? 0) > 6 * 60 * 60 * 1000

  const currentOrdersCount = useMemo(() => {
    return orders.filter((order) => !finishedOrderStatuses.has(order.status)).length
  }, [orders])

  const activeDeliveryOrders = useMemo(() => {
    return orders.filter((order) => order.status === 'on_the_way' || order.statusCode === 3)
  }, [orders])
  const nextDelivery = activeDeliveryOrders[0]

  useEffect(() => {
    fetchOrders().catch(() => {
      // Optional data for current orders counter.
    })
  }, [fetchOrders])

  useEffect(() => {
    loadLocation().catch(() => {
      // Optional UI data.
    })
  }, [loadLocation])

  useEffect(() => {
    loadShifts()
      .catch((error) => {
        showError('Не удалось загрузить смены', { error })
      })
  }, [loadShifts, showError])

  const handleOpenOrderById = (): void => {
    const normalizedOrderId = searchOrderId.trim()

    if (!normalizedOrderId) {
      message.warning('Введите ID заказа')
      return
    }

    navigate(`/orders/${normalizedOrderId}`)
  }

  const handleOpenMyDeliveries = (): void => {
    navigate('/orders')
  }

  const handleOpenShift = async (): Promise<void> => {
    try {
      await openShift()
      message.success('Смена открыта')
    } catch (error) {
      showError(useShiftsStore.getState().errorMessage ?? 'Не удалось открыть смену', { error })
    }
  }

  const handleCloseShift = async (): Promise<void> => {
    try {
      await closeShift()
      message.success('Смена закрыта')
    } catch (error) {
      showError(useShiftsStore.getState().errorMessage ?? 'Не удалось закрыть смену', { error })
    }
  }

  return (
    <div className="screen">
      <section className="screen-hero">
        <span className="label">Сегодня</span>
        <h1 className="page-title">{activeShift ? 'Смена идёт' : 'Начните смену'}</h1>
        <p className="screen-copy">
          {activeShift
            ? nextDelivery
              ? `Следующая доставка: ${nextDelivery.customerName}, ${nextDelivery.address}`
              : 'Откройте список заказов и выберите следующий.'
            : 'Откройте смену, чтобы начать принимать и закрывать доставки.'}
        </p>
        <div className="hero-actions">
          {activeShift ? (
            <Button
              block
              type="primary"
              className="touch-action primary-action"
              onClick={() => navigate(nextDelivery ? `/orders/${nextDelivery.id}` : '/orders')}
            >
              {nextDelivery ? 'Открыть доставку' : 'Мои заказы'}
            </Button>
          ) : (
            <Button
              block
              type="primary"
              className="touch-action primary-action"
              loading={isShiftLoading}
              onClick={() => void handleOpenShift()}
            >
              Открыть смену
            </Button>
          )}

          {activeShift ? (
            <Button
              block
              className="touch-action secondary-action"
              loading={isShiftLoading}
              onClick={() => navigate('/shifts/payment-report')}
            >
              Оплата смены
            </Button>
          ) : null}
        </div>
      </section>

      {isLocationStale ? (
        <div className="plate plate--warn" role="status">
          <span className="plate__title">Обновите геолокацию</span>
          <span className="plate__text">
            Последняя точка устарела. Откройте Traccar Client или сохраните геолокацию на экране карты.
          </span>
        </div>
      ) : null}

      {shiftsError ? (
        <div className="plate plate--bad" role="alert">
          <span className="plate__title">Смена не обновилась</span>
          <span className="plate__text">{shiftsError}</span>
        </div>
      ) : null}

      <section className="metric-grid" aria-label="Сводка работы">
        <div className="metric">
          <span className="metric__label">Смена</span>
          <span className="metric__value">{activeShift ? 'Идёт' : 'Нет'}</span>
        </div>
        <div className="metric">
          <span className="metric__label">Старт</span>
          <span className="metric__value num">{formatLocalTime(activeShift?.startedAt, '—')}</span>
        </div>
        <div className="metric">
          <span className="metric__label">Заказы</span>
          <span className="metric__value num">{currentOrdersCount}</span>
        </div>
        <div className="metric">
          <span className="metric__label">В пути</span>
          <span className="metric__value num">{activeDeliveryOrders.length}</span>
        </div>
      </section>

      <section className="flat-section">
        <span className="label">Открыть заказ по номеру</span>
        <Input.Search
          placeholder="№ заказа"
          inputMode="numeric"
          aria-label="Номер заказа"
          value={searchOrderId}
          onChange={(event) => setSearchOrderId(event.target.value)}
          onSearch={handleOpenOrderById}
          enterButton="Открыть"
        />
        <p className="section-text">Если диспетчер назвал номер заказа.</p>
      </section>

      <section className="flat-section">
        <div className="section-head">
          <span className="label">Сейчас в доставке</span>
          {isOrdersLoading ? <Spin size="small" /> : null}
        </div>

        {activeDeliveryOrders.length ? (
          <div className="delivery-list">
            {activeDeliveryOrders.slice(0, 3).map((order) => (
              <button
                key={order.id}
                type="button"
                className="delivery-row delivery-row--clickable delivery-row--id"
                onClick={() => navigate(`/orders/${order.id}`)}
              >
                <span className="delivery-row__time">№ {order.id}</span>
                <span className="delivery-row__main">
                  <span className="delivery-row__title">
                    {order.address}
                  </span>
                  <span className="delivery-row__sub">
                    {order.customerName}
                  </span>
                </span>
                <RightOutlined aria-hidden="true" className="tone-muted" />
              </button>
            ))}
          </div>
        ) : isOrdersLoading ? null : (
          <div className="empty-state">
            <h2 className="empty-state__title">Нет активных доставок</h2>
            <p className="empty-state__text">Откройте список заказов, когда появится следующий.</p>
            <Button className="touch-action secondary-action" onClick={handleOpenMyDeliveries}>
              К заказам
            </Button>
          </div>
        )}
      </section>

      {activeShift ? (
        <Button
          block
          className="touch-action danger-action"
          loading={isShiftLoading}
          onClick={() => void handleCloseShift()}
        >
          Закрыть смену
        </Button>
      ) : null}
    </div>
  )
}
