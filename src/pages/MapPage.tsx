import { Button, Spin, message } from 'antd'
import { SendOutlined } from '@ant-design/icons'
import { useEffect } from 'react'
import { useSnackbar } from '../hooks/useSnackbar'
import { useCourierStore } from '../store/courierStore'
import { useOrdersStore } from '../store/ordersStore'
import { useSessionStore, type LocationTrackingState } from '../store/sessionStore'
import { formatLocalTime, getDateTimeMs } from '../utils/dateTime'
import { isTelegramMiniApp } from '../utils/telegram'
import { build2gisNavigationUrl } from '../utils/navigation'

const PAGE_OPENED_AT_MS = Date.now()

const TRACKING_STATE_LABELS: Record<LocationTrackingState, string> = {
  off: 'Выкл.',
  active: 'Включена',
  paused: 'Пауза',
  denied: 'Запрещена',
  unsupported: 'Недоступна',
}

export function MapPage() {
  const orders = useOrdersStore((state) => (Array.isArray(state.orders) ? state.orders : []))
  const fetchOrders = useOrdersStore((state) => state.fetchOrders)
  const isOrdersLoading = useOrdersStore((state) => state.isLoading)
  const cities = useCourierStore((state) => state.cities)
  const location = useCourierStore((state) => state.location)
  const isLoadingLocation = useCourierStore((state) => state.isLoadingLocation)
  const loadCities = useCourierStore((state) => state.loadCities)
  const loadLocation = useCourierStore((state) => state.loadLocation)
  const saveLocation = useCourierStore((state) => state.saveLocation)
  const trackingState = useSessionStore((state) => state.locationTrackingState)
  const setGeoPermissionDenied = useSessionStore((state) => state.setGeoPermissionDenied)
  const { showError } = useSnackbar()

  const lastLocationMs = getDateTimeMs(location?.updated_at)
  const locationAgeMs = lastLocationMs ? PAGE_OPENED_AT_MS - lastLocationMs : null
  const isLocationStale =
    !location || !lastLocationMs || (locationAgeMs ?? 0) > 6 * 60 * 60 * 1000

  useEffect(() => {
    loadCities().catch(() => {
      // Optional UI data.
    })
    loadLocation().catch(() => {
      // Optional UI data.
    })
    fetchOrders().catch(() => {
      // Optional UI data.
    })
  }, [fetchOrders, loadCities, loadLocation])

  const handleSaveCurrentLocation = () => {
    if (!navigator.geolocation) {
      // This is a browser feature detection, not an actual error object
      showError('Геолокация не поддерживается браузером')
      return
    }

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        // Доступ есть — возобновляем автоматическую отправку, если она была остановлена отказом.
        setGeoPermissionDenied(false)
        try {
          await saveLocation(position.coords.latitude, position.coords.longitude)
          message.success('Геолокация курьера сохранена')
        } catch (error) {
          showError('Не удалось сохранить геолокацию', { error })
        }
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          setGeoPermissionDenied(true)
          showError('Доступ к геолокации запрещён. Разрешите его в настройках браузера или Telegram.', { error })
          return
        }
        showError('Не удалось получить текущие координаты', { error })
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 },
    )
  }

  return (
    <div className="screen">
      <section className="screen-hero screen-hero--compact">
        <h1 className="page-title">Карта</h1>
        <p className="page-sub">Сохраните свою точку или откройте маршрут к доставке.</p>
        <div className="hero-actions">
        <Button
          type="primary"
          block
          className="touch-action primary-action"
          loading={isLoadingLocation}
          onClick={handleSaveCurrentLocation}
        >
          Сохранить мою геолокацию
        </Button>
        </div>
      </section>

      {isLocationStale ? (
        <div className="plate plate--warn" role="status">
          <span className="plate__title">Геолокация устарела</span>
          <span className="plate__text">Обновите точку, чтобы диспетчер видел актуальное положение.</span>
        </div>
      ) : null}

      <div className="plate">
        <span className="plate__title">Автоотправка: {TRACKING_STATE_LABELS[trackingState].toLowerCase()}</span>
        <span className="plate__text tone-muted">
          {isTelegramMiniApp()
            ? 'Во время смены или доставки приложение само отправляет точку, но в Telegram — только пока мини-приложение открыто. В фоне геопозицию передаёт приложение Traccar — держите его включённым.'
            : 'Во время смены или доставки приложение само отправляет точку, пока оно открыто. В фоне геопозицию передаёт приложение Traccar.'}
        </span>
      </div>

      <section className="metric-grid" aria-label="Геолокация">
        <div className="metric">
          <span className="metric__label">Точка</span>
          <span className="metric__value">{location ? 'Есть' : 'Нет'}</span>
        </div>
        <div className="metric">
          <span className="metric__label">Обновлена</span>
          <span className="metric__value num">{formatLocalTime(location?.updated_at, '—')}</span>
        </div>
      </section>

      <iframe
        className="map-frame"
        title="Карта доставки"
        src="https://www.openstreetmap.org/export/embed.html"
      />

      <section className="flat-section">
        <div className="section-head">
          <span className="label">Точки доставки</span>
          {isOrdersLoading ? <Spin size="small" /> : null}
        </div>
        <p className="section-text">
          {cities.length ? `Город: ${cities.map((item) => item.name).join(', ')}` : 'Город не загружен'}
        </p>
        {orders.length ? (
          <div className="delivery-list">
            {orders.map((order) => {
              const lat = order.deliveryAddressCoordinates?.lat ?? order.latitude ?? 0
              const lon = order.deliveryAddressCoordinates?.lon ?? order.longitude ?? 0
              return (
                <div key={order.id} className="delivery-row delivery-row--id">
                  <span className="delivery-row__time">№ {order.id}</span>
                  <span className="delivery-row__main">
                    <span className="delivery-row__title">{order.address}</span>
                    <span className="delivery-row__sub">{order.customerName}</span>
                  </span>
                  <Button
                    className="touch-action secondary-action"
                    icon={<SendOutlined />}
                    href={build2gisNavigationUrl(lat, lon)}
                    target="_blank"
                  >
                    Маршрут
                  </Button>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="empty-state">
            <h2 className="empty-state__title">Нет доставок на карте</h2>
            <p className="empty-state__text">Здесь появятся адреса ваших заказов.</p>
          </div>
        )}
      </section>
    </div>
  )
}
