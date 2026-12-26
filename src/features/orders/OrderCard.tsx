import { Button } from 'antd'
import { PhoneOutlined, SendOutlined } from '@ant-design/icons'
import { Link } from 'react-router-dom'
import { Pill, StatusTag } from '../../components/common/StatusTag'
import type { Order } from '../../types/models'
import { formatItemsCount, formatTenge, getFiniteNumber } from '../../utils/format'
import { build2gisNavigationUrl } from '../../utils/navigation'
import { buildPhoneCallUrl } from '../../utils/phone'

/** Статус 2 — «Готов к выдаче»: магазин собрал заказ, можно ехать забирать. */
const READY_STATUS_CODE = 2

interface Props {
  order: Order
  /** available — общий список города с кнопкой «Взять»; mine — заказы курьера. */
  variant?: 'available' | 'mine'
  onTakeOrder?: (orderId: string) => void
  isTaking?: boolean
  takeDisabled?: boolean
}

export function OrderCard({ order, variant = 'mine', onTakeOrder, isTaking = false, takeDisabled = false }: Props) {
  const lat = order.deliveryAddressCoordinates?.lat ?? order.latitude ?? 0
  const lon = order.deliveryAddressCoordinates?.lon ?? order.longitude ?? 0
  const callUrl = buildPhoneCallUrl(order.customerPhone)
  const fee = getFiniteNumber(order.deliveryPrice)
  const isReady = order.statusCode === READY_STATUS_CODE
  const isActiveMine = variant === 'mine' && (order.status === 'pending' || order.status === 'on_the_way')
  const title = order.businessName || order.customerName || `Заказ № ${order.id}`

  const metaParts =
    variant === 'available'
      ? [
          `№ ${order.id}`,
          order.businessAddress ? `магазин: ${order.businessAddress}` : null,
          order.itemsCount ? formatItemsCount(order.itemsCount) : null,
          order.paymentTypeName || null,
        ]
      : [`№ ${order.id}`, order.businessName ? order.customerName : null, order.paymentTypeName || null]
  const meta = metaParts.filter(Boolean).join(' · ')

  return (
    <article className="order-row">
      <Link to={`/orders/${order.id}`} className="order-row__main">
        <span className="order-row__top">
          <span className="order-row__store">{title}</span>
          {variant === 'available' ? (
            <Pill tone={isReady ? 'ok' : 'neutral'}>{isReady ? 'Готов' : order.statusName || 'Сборка'}</Pill>
          ) : (
            <StatusTag status={order.status} />
          )}
        </span>
        <span className="order-row__to">→ {order.address || order.deliveryAddressName || 'адрес не указан'}</span>
        {meta ? <span className="order-row__meta">{meta}</span> : null}
      </Link>

      <div className="order-row__side">
        {fee !== undefined ? (
          <span className="order-row__fee num">
            {formatTenge(fee)}
            <span className="order-row__fee-label">за доставку</span>
          </span>
        ) : null}
        {variant === 'available' && onTakeOrder ? (
          <Button
            className={isReady ? 'order-row__take' : 'order-row__take secondary-action'}
            type={isReady ? 'primary' : 'default'}
            loading={isTaking}
            disabled={takeDisabled && !isTaking}
            onClick={() => onTakeOrder(order.id)}
          >
            Взять
          </Button>
        ) : null}
      </div>

      {isActiveMine ? (
        <div className="order-row__actions">
          <Button
            className="touch-action secondary-action"
            href={build2gisNavigationUrl(lat, lon)}
            target="_blank"
            icon={<SendOutlined />}
          >
            Маршрут
          </Button>
          <Button
            className="touch-action secondary-action"
            href={callUrl}
            disabled={!callUrl}
            icon={<PhoneOutlined />}
          >
            Позвонить
          </Button>
        </div>
      ) : null}
    </article>
  )
}
