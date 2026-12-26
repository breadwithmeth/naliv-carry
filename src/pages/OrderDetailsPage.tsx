import { Button, Empty, Input, Spin, message } from 'antd'
import {
  ArrowLeftOutlined,
  PhoneOutlined,
  RightOutlined,
  SendOutlined,
  WhatsAppOutlined,
} from '@ant-design/icons'
import { useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { getApiErrorMessage } from '../api/errors'
import { callClient } from '../api/courierApi'
import { getReleaseReasons } from '../api/ordersApi'
import { BottomSheet } from '../components/common/BottomSheet'
import { StatusTag } from '../components/common/StatusTag'
import { useSnackbar } from '../hooks/useSnackbar'
import { useOrdersStore } from '../store/ordersStore'
import { useShiftsStore } from '../store/shiftsStore'
import type { Order, ReleaseReason, ReleaseReasonCode } from '../types/models'
import { formatLocalDateTime, getDateTimeMs } from '../utils/dateTime'
import { formatDurationSince, formatItemsCount, formatTenge, isCashPayment } from '../utils/format'
import { build2gisNavigationUrl } from '../utils/navigation'
import { isTelegramMiniApp } from '../utils/telegram'

type ProblemAction = 'under_21' | 'client_rejected' | 'release'

const PROBLEM_ACTIONS: Array<{ value: ProblemAction; label: string }> = [
  { value: 'client_rejected', label: 'Клиент отказался от заказа' },
  { value: 'under_21', label: 'Клиенту нет 21 года' },
  { value: 'release', label: 'Не могу доставить — снять с себя' },
]

const STAGES = ['Забрать', 'В пути', 'Вручить'] as const

function getFiniteNumber(value: number | null | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function formatMoney(value: number | null | undefined): string {
  return formatTenge(value, '-')
}

function formatValue(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') {
    return '-'
  }

  return String(value)
}

function getOrderTotalWithServiceFee(order: Order): number | undefined {
  const costSummary = order.costSummary
  const finalTotal = getFiniteNumber(costSummary?.finalTotal)

  if (finalTotal !== undefined) {
    return finalTotal
  }

  const itemsTotal = getFiniteNumber(costSummary?.itemsTotal)

  if (itemsTotal !== undefined) {
    const deliveryPrice = getFiniteNumber(costSummary?.deliveryPrice ?? order.deliveryPrice) ?? 0
    const deliveryServiceFee = getFiniteNumber(costSummary?.deliveryServiceFee) ?? 0
    const serviceFee = getFiniteNumber(costSummary?.serviceFee) ?? 0
    const bonusUsed = getFiniteNumber(costSummary?.bonusUsed ?? order.bonus) ?? 0
    const discount = getFiniteNumber(costSummary?.discount) ?? 0

    return Math.max(itemsTotal + deliveryPrice + deliveryServiceFee + serviceFee - bonusUsed - discount, 0)
  }

  const baseTotal = getFiniteNumber(costSummary?.totalSum ?? order.totalCost)

  if (baseTotal === undefined) {
    return undefined
  }

  return baseTotal + (getFiniteNumber(costSummary?.serviceFee) ?? 0)
}

export function OrderDetailsPage() {
  const { orderId } = useParams()
  const navigate = useNavigate()
  const fetchOrderById = useOrdersStore((state) => state.fetchOrderById)
  const previewOrder = useOrdersStore((state) => state.previewOrder)
  const takeOrder = useOrdersStore((state) => state.takeOrder)
  const deliverOrder = useOrdersStore((state) => state.deliverOrder)
  const confirmDeliveryCode = useOrdersStore((state) => state.confirmDeliveryCode)
  const cancelOrderUnder21 = useOrdersStore((state) => state.cancelOrderUnder21)
  const cancelOrderClientRejected = useOrdersStore((state) => state.cancelOrderClientRejected)
  const releaseOrder = useOrdersStore((state) => state.releaseOrder)
  const selectedOrder = useOrdersStore((state) => state.selectedOrder)
  const [isBusy, setIsBusy] = useState(() => Boolean(orderId))
  const [isTakingOrder, setIsTakingOrder] = useState(false)
  const [isDeliveringOrder, setIsDeliveringOrder] = useState(false)
  const [cancelingAction, setCancelingAction] = useState<'under_21' | 'client_rejected' | null>(null)
  const [isConfirmSheetOpen, setIsConfirmSheetOpen] = useState(false)
  const [isCodeSheetOpen, setIsCodeSheetOpen] = useState(false)
  const [deliveryCode, setDeliveryCode] = useState('')
  const [isConfirmingCode, setIsConfirmingCode] = useState(false)
  const [isProblemSheetOpen, setIsProblemSheetOpen] = useState(false)
  const [problemAction, setProblemAction] = useState<ProblemAction | null>(null)
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({})
  const activeShift = useShiftsStore((state) => state.activeShift)
  const [releaseReasons, setReleaseReasons] = useState<ReleaseReason[]>([])
  const [releaseReason, setReleaseReason] = useState<ReleaseReasonCode | undefined>()
  const [releaseComment, setReleaseComment] = useState('')
  const [isLoadingReleaseReasons, setIsLoadingReleaseReasons] = useState(false)
  const [isReleasingOrder, setIsReleasingOrder] = useState(false)
  const [isCalling, setIsCalling] = useState(false)
  const { showError } = useSnackbar()

  // Заказ из уже загруженного списка показываем до первой отрисовки,
  // подробности (товары, история) догружаются в фоне.
  useLayoutEffect(() => {
    if (orderId && previewOrder(orderId)) {
      setIsBusy(false)
    }
  }, [orderId, previewOrder])

  useEffect(() => {
    if (!orderId) {
      return
    }

    fetchOrderById(orderId)
      .finally(() => setIsBusy(false))
      .catch(() => {
        setIsBusy(false)
      })
  }, [fetchOrderById, orderId])

  const mapUrl = useMemo(() => {
    if (!selectedOrder) {
      return 'https://2gis.kz/'
    }

    const lat = selectedOrder.deliveryAddressCoordinates?.lat ?? selectedOrder.latitude ?? 0
    const lon = selectedOrder.deliveryAddressCoordinates?.lon ?? selectedOrder.longitude ?? 0
    return build2gisNavigationUrl(lat, lon)
  }, [selectedOrder])

  const whatsappUrl = useMemo(() => {
    if (!selectedOrder?.customerPhone) {
      return 'https://wa.me/'
    }

    try {
      const normalizedDigits = String(selectedOrder.customerPhone).replace(/\D/g, '')
      const addressText = String(selectedOrder.address ?? selectedOrder.deliveryAddressName ?? 'вашему адресу')
      const text = encodeURIComponent(`Здравствуйте! Это курьер по адресу: ${addressText}.`)
      return `https://wa.me/${normalizedDigits}?text=${text}`
    } catch {
      return 'https://wa.me/'
    }
  }, [selectedOrder])

  const onTakeOrder = async () => {
    if (!selectedOrder || isTakingOrder) {
      return
    }

    const selectedOrderId = selectedOrder.id
    setIsTakingOrder(true)

    try {
      const result = await takeOrder(selectedOrderId)
      await fetchOrderById(selectedOrderId)
      message.success(result.alreadyDone ? result.message || 'Заказ уже у вас' : 'Заказ взят в доставку')
    } catch (error) {
      showError(getApiErrorMessage(error, 'Не удалось взять заказ в доставку'), { error })
      // 409: заказ забрал другой курьер / отменён — показываем актуальное состояние.
      void fetchOrderById(selectedOrderId)
    } finally {
      setIsTakingOrder(false)
    }
  }

  const onDeliverOrder = async (): Promise<boolean> => {
    if (!selectedOrder || isDeliveringOrder) {
      return false
    }

    const selectedOrderId = selectedOrder.id
    setIsDeliveringOrder(true)

    try {
      const result = await deliverOrder(selectedOrderId)
      await fetchOrderById(selectedOrderId)
      if (result.awaitingCode) {
        setDeliveryCode('')
        setIsCodeSheetOpen(true)
        message.info('Клиенту отправлен код в WhatsApp')
        return true
      }
      message.success(result.alreadyDone ? result.message || 'Заказ уже доставлен' : 'Доставка подтверждена')
      return true
    } catch (error) {
      showError(getApiErrorMessage(error, 'Не удалось подтвердить доставку'), { error })
      return false
    } finally {
      setIsDeliveringOrder(false)
    }
  }

  const onConfirmDeliveryCode = async () => {
    if (!selectedOrder || isConfirmingCode || !/^\d{4}$/.test(deliveryCode)) {
      return
    }

    const selectedOrderId = selectedOrder.id
    setIsConfirmingCode(true)

    try {
      const result = await confirmDeliveryCode(selectedOrderId, deliveryCode)
      await fetchOrderById(selectedOrderId)
      setIsCodeSheetOpen(false)
      setDeliveryCode('')
      message.success(result.alreadyDone ? result.message || 'Заказ уже доставлен' : 'Доставка подтверждена')
    } catch (error) {
      showError(getApiErrorMessage(error, 'Код не подошёл'), { error })
    } finally {
      setIsConfirmingCode(false)
    }
  }

  const onCancelUnder21 = async (): Promise<boolean> => {
    if (!selectedOrder || cancelingAction) {
      return false
    }

    const selectedOrderId = selectedOrder.id
    setCancelingAction('under_21')

    try {
      const responseMessage = await cancelOrderUnder21(selectedOrderId)
      await fetchOrderById(selectedOrderId)
      message.success(responseMessage || 'Заказ отменен')
      return true
    } catch (error) {
      showError(getApiErrorMessage(error, 'Не удалось отменить заказ'), { error })
      return false
    } finally {
      setCancelingAction(null)
    }
  }

  const onCancelClientRejected = async (): Promise<boolean> => {
    if (!selectedOrder || cancelingAction) {
      return false
    }

    const selectedOrderId = selectedOrder.id
    setCancelingAction('client_rejected')

    try {
      const responseMessage = await cancelOrderClientRejected(selectedOrderId)
      await fetchOrderById(selectedOrderId)
      message.success(responseMessage || 'Заказ отменен')
      return true
    } catch (error) {
      showError(getApiErrorMessage(error, 'Не удалось отменить заказ'), { error })
      return false
    } finally {
      setCancelingAction(null)
    }
  }

  const loadReleaseReasons = async () => {
    if (isLoadingReleaseReasons || isReleasingOrder || releaseReasons.length) {
      return
    }

    setIsLoadingReleaseReasons(true)

    try {
      const reasons = await getReleaseReasons()
      setReleaseReasons(reasons)
    } catch (error) {
      setProblemAction(null)
      showError(getApiErrorMessage(error, 'Не удалось загрузить причины снятия заказа'), { error })
    } finally {
      setIsLoadingReleaseReasons(false)
    }
  }

  const closeProblemSheet = () => {
    if (isReleasingOrder || cancelingAction) {
      return
    }

    setIsProblemSheetOpen(false)
    setProblemAction(null)
    setReleaseReason(undefined)
    setReleaseComment('')
  }

  const selectProblemAction = (action: ProblemAction) => {
    setProblemAction(action)
    if (action === 'release') {
      void loadReleaseReasons()
    }
  }

  const submitProblem = async () => {
    if (problemAction === 'under_21') {
      if (await onCancelUnder21()) {
        setIsProblemSheetOpen(false)
        setProblemAction(null)
      }
      return
    }

    if (problemAction === 'client_rejected') {
      if (await onCancelClientRejected()) {
        setIsProblemSheetOpen(false)
        setProblemAction(null)
      }
      return
    }

    if (problemAction === 'release') {
      await onReleaseOrder()
    }
  }

  const confirmDelivery = async () => {
    if (await onDeliverOrder()) {
      setIsConfirmSheetOpen(false)
    }
  }

  const toggleRow = (key: string) => {
    setExpandedRows((current) => ({ ...current, [key]: !current[key] }))
  }

  const onReleaseOrder = async () => {
    if (!selectedOrder || !releaseReason || isReleasingOrder) {
      return
    }

    setIsReleasingOrder(true)

    try {
      const responseMessage = await releaseOrder(selectedOrder.id, {
        reason: releaseReason,
        ...(releaseComment.trim() ? { comment: releaseComment.trim() } : {}),
      })
      message.success(responseMessage || 'Вы сняты с заказа')
      navigate('/orders')
    } catch (error) {
      showError(getApiErrorMessage(error, 'Не удалось снять заказ'), { error })
    } finally {
      setIsReleasingOrder(false)
    }
  }

  if (orderId && isBusy) {
    return (
      <div className="empty-state" aria-busy="true">
        <Spin />
        <p className="empty-state__text">Открываем заказ</p>
      </div>
    )
  }

  if (!selectedOrder || (orderId && selectedOrder.id !== orderId)) {
    return (
      <div className="empty-state">
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={null} />
        <h1 className="empty-state__title">Заказ не найден</h1>
        <p className="empty-state__text">Проверьте номер заказа или вернитесь к списку заказов.</p>
        <Button className="touch-action secondary-action" onClick={() => navigate('/orders')}>
          К заказам
        </Button>
      </div>
    )
  }

  const isAwaitingCode = selectedOrder.statusCode === 31
  const isOrderInDelivery = selectedOrder.statusCode === 3 || isAwaitingCode || selectedOrder.status === 'on_the_way'
  const isOrderDelivered = selectedOrder.statusCode === 4 || selectedOrder.status === 'delivered'
  const isOrderFinished =
    selectedOrder.statusCode === 4 ||
    selectedOrder.statusCode === 5 ||
    selectedOrder.statusCode === 53 ||
    selectedOrder.statusCode === 54 ||
    selectedOrder.status === 'delivered' ||
    selectedOrder.status === 'failed' ||
    selectedOrder.status === 'canceled_under_21' ||
    selectedOrder.status === 'canceled_client_rejected'
  const isCancelDisabled = !isOrderInDelivery || isOrderFinished || Boolean(cancelingAction)
  const addressDetails = selectedOrder.deliveryAddressDetails
  const orderItems = selectedOrder.items ?? []
  const itemsCount = selectedOrder.itemsCount ?? orderItems.length
  const statusHistory = selectedOrder.statusHistory ?? []
  const orderTotalWithServiceFee = getOrderTotalWithServiceFee(selectedOrder)
  const isCash = isCashPayment(selectedOrder.paymentTypeName)
  const comment = selectedOrder.notes || selectedOrder.extra || addressDetails?.comment || ''
  const addressLine = [
    addressDetails?.apartment ? `кв. ${addressDetails.apartment}` : null,
    addressDetails?.entrance ? `подъезд ${addressDetails.entrance}` : null,
    addressDetails?.floor ? `этаж ${addressDetails.floor}` : null,
  ]
    .filter(Boolean)
    .join(' · ')
  // Этап: 0 — забрать в магазине, 1 — в пути к клиенту, 2 — ждём код клиента, 3 — всё сделано; null — отменён.
  const stageIndex: number | null = isOrderDelivered
    ? 3
    : isAwaitingCode
      ? 2
      : isOrderInDelivery
        ? 1
        : isOrderFinished
          ? null
          : 0
  const shiftDuration = activeShift ? formatDurationSince(getDateTimeMs(activeShift.startedAt)) : null
  const showBackLink = !isTelegramMiniApp()
  const hasActionBar = !isOrderFinished

  const handleCallClient = async () => {
    if (!selectedOrder?.customerPhone) {
      return
    }

    setIsCalling(true)
    try {
      const phone = String(selectedOrder.customerPhone ?? '')
      const digits = phone.replace(/\D/g, '')
      await callClient({ clientPhone: digits })
      message.success('Звонок инициирован')
    } catch (error) {
      showError(getApiErrorMessage(error, 'Не удалось инициировать звонок'), { error })
    } finally {
      setIsCalling(false)
    }
  }

  const problemSubmitLabel =
    problemAction === 'release' ? 'Снять с заказа' : problemAction ? 'Отменить заказ' : 'Выберите причину'
  const isProblemSubmitDisabled =
    !problemAction ||
    isCancelDisabled ||
    (problemAction === 'release' && (!releaseReason || isLoadingReleaseReasons))
  const isProblemSubmitting = Boolean(cancelingAction) || isReleasingOrder

  return (
    <div className={hasActionBar ? 'screen screen--with-bar' : 'screen'}>
      <div className="order-topline">
        {showBackLink ? (
          <Button
            type="text"
            className="touch-action ghost-action"
            icon={<ArrowLeftOutlined />}
            onClick={() => navigate('/orders')}
            style={{ paddingInline: 0 }}
          >
            Заказы
          </Button>
        ) : shiftDuration ? (
          <span className="order-topline__shift">На смене · {shiftDuration}</span>
        ) : null}
        <span className="order-topline__id">№ {String(selectedOrder.id ?? '')}</span>
      </div>

      {stageIndex !== null ? (
        <ol className="stage-bar" aria-label={`Этап: ${STAGES[Math.min(stageIndex, 2)].toLowerCase()}`}>
          {STAGES.map((stage, index) => {
            const stepClass =
              index < stageIndex
                ? 'stage-bar__step stage-bar__step--done'
                : index === stageIndex
                  ? 'stage-bar__step stage-bar__step--current'
                  : 'stage-bar__step'
            return (
              <li key={stage} className={stepClass} aria-current={index === stageIndex ? 'step' : undefined}>
                {stage}
              </li>
            )
          })}
        </ol>
      ) : (
        <div className="plate plate--bad">
          <span className="plate__title">Заказ закрыт без вручения</span>
          <span className="plate__text">{String(selectedOrder.statusName || '')}</span>
        </div>
      )}

      <section className="order-hero" aria-labelledby="order-address">
        <span className="label">Куда</span>
        <h1 id="order-address" className="order-hero__address">
          {String(selectedOrder.address || selectedOrder.deliveryAddressName || 'Адрес не указан')}
        </h1>
        {addressLine ? <span className="order-hero__details">{addressLine}</span> : null}
        {selectedOrder.eta ? <span className="order-hero__eta">{String(selectedOrder.eta)}</span> : null}
      </section>

      <div className="action-pair">
        <Button className="secondary-action" href={mapUrl} target="_blank" icon={<SendOutlined />}>
          Маршрут
        </Button>
        <Button
          className="secondary-action"
          onClick={handleCallClient}
          loading={isCalling}
          disabled={!selectedOrder?.customerPhone}
          icon={<PhoneOutlined />}
        >
          Позвонить
        </Button>
      </div>

      {selectedOrder.businessName || selectedOrder.businessAddress ? (
        <section className="flat-section">
          <span className="label">{stageIndex === 0 ? 'Забрать в магазине' : 'Магазин'}</span>
          <p className="body-text">
            {String(selectedOrder.businessName ?? '')}
            {selectedOrder.businessAddress ? (
              <span className="tone-muted"> · {String(selectedOrder.businessAddress)}</span>
            ) : null}
          </p>
        </section>
      ) : null}

      <section className="flat-section">
        <div className="section-head">
          <span className="label">Оплата · {String(selectedOrder.paymentTypeName || 'не указана')}</span>
          <span className="money-l num">{formatTenge(orderTotalWithServiceFee)}</span>
        </div>
        {isCash && !isOrderFinished && orderTotalWithServiceFee !== undefined ? (
          <div className="plate plate--warn num">Получите с клиента {formatTenge(orderTotalWithServiceFee)} наличными</div>
        ) : null}
      </section>

      {comment ? (
        <section className="flat-section">
          <span className="label">Комментарий клиента</span>
          <p className="body-text">{String(comment)}</p>
        </section>
      ) : null}

      <section className="flat-section">
        <span className="label">Клиент</span>
        <p className="body-text">
          {String(selectedOrder.customerName || 'Без имени')}
          {selectedOrder.customerPhone ? (
            <span className="tone-muted num"> · {String(selectedOrder.customerPhone)}</span>
          ) : null}
        </p>
        {selectedOrder.customerPhone ? (
          <Button
            className="touch-action ghost-action"
            href={whatsappUrl}
            target="_blank"
            icon={<WhatsAppOutlined />}
            style={{ alignSelf: 'flex-start', paddingInline: 0 }}
          >
            Написать в WhatsApp
          </Button>
        ) : null}
      </section>

      <div className="row-group">
        <CollapsibleRow
          id="items"
          title={itemsCount ? formatItemsCount(itemsCount) : 'Позиции заказа'}
          isOpen={Boolean(expandedRows.items)}
          onToggle={toggleRow}
        >
          {orderItems.length ? (
            orderItems.map((item, index) => (
              <div className="item-row" key={item.relationId ?? item.itemId ?? index}>
                <span className="item-row__name">{formatValue(item.name)}</span>
                <span className="item-row__sum">{formatMoney(item.totalCost ?? item.price)}</span>
                <span className="item-row__meta">
                  {item.amount ?? 1} {item.unit || 'шт.'}
                </span>
              </div>
            ))
          ) : (
            <p className="section-text">Нет позиций</p>
          )}
        </CollapsibleRow>

        <CollapsibleRow id="cost" title="Стоимость" isOpen={Boolean(expandedRows.cost)} onToggle={toggleRow}>
          <div className="info-list">
            <InfoRow label="Товары" value={formatMoney(selectedOrder.costSummary?.itemsTotal)} />
            <InfoRow
              label="Доставка"
              value={formatMoney(selectedOrder.costSummary?.deliveryPrice ?? selectedOrder.deliveryPrice)}
            />
            <InfoRow label="Сервис доставки" value={formatMoney(selectedOrder.costSummary?.deliveryServiceFee)} />
            <InfoRow label="Сервис" value={formatMoney(selectedOrder.costSummary?.serviceFee)} />
            <InfoRow label="Бонусы" value={formatMoney(selectedOrder.costSummary?.bonusUsed ?? selectedOrder.bonus)} />
            <InfoRow label="Итого" value={formatMoney(orderTotalWithServiceFee)} />
          </div>
        </CollapsibleRow>

        <CollapsibleRow
          id="status"
          title="История статусов"
          isOpen={Boolean(expandedRows.status)}
          onToggle={toggleRow}
        >
          {statusHistory.length ? (
            <div className="info-list">
              {statusHistory.map((item, index) => (
                <InfoRow
                  key={`${item.status}-${item.timestamp ?? index}`}
                  label={formatLocalDateTime(item.timestamp)}
                  value={item.statusName}
                />
              ))}
            </div>
          ) : (
            <p className="section-text">Нет истории статусов</p>
          )}
        </CollapsibleRow>

        <CollapsibleRow
          id="system"
          title="Системные данные"
          isOpen={Boolean(expandedRows.system)}
          onToggle={toggleRow}
        >
          <div className="info-list">
            <InfoRow label="ID" value={String(selectedOrder.id ?? '')} />
            <InfoRow label="UUID" value={String(selectedOrder.orderUuid ?? '')} />
            <InfoRow label="Адрес в системе" value={String(selectedOrder.deliveryAddressName ?? '')} />
            <InfoRow label="Статус" value={String(selectedOrder.statusName ?? selectedOrder.status ?? '')} />
            <InfoRow label="Создан" value={formatLocalDateTime(selectedOrder.createdAt)} />
            <InfoRow label="Позиций" value={String(itemsCount)} />
          </div>
        </CollapsibleRow>
      </div>

      {isOrderFinished ? (
        <div className="order-final">
          <StatusTag status={selectedOrder.status} />
          <span className="section-text">Действия по заказу закрыты</span>
        </div>
      ) : null}

      {hasActionBar ? (
        <div className="action-bar">
          {isAwaitingCode ? (
            <Button
              block
              type="primary"
              className="primary-action"
              onClick={() => setIsCodeSheetOpen(true)}
              disabled={isDeliveringOrder || isConfirmingCode}
            >
              Ввести код клиента
            </Button>
          ) : isOrderInDelivery ? (
            <Button
              block
              type="primary"
              className="primary-action"
              onClick={() => setIsConfirmSheetOpen(true)}
              loading={isDeliveringOrder}
              disabled={isDeliveringOrder || isTakingOrder}
            >
              Вручил заказ
            </Button>
          ) : (
            <Button
              block
              type="primary"
              className="primary-action"
              onClick={() => void onTakeOrder()}
              loading={isTakingOrder}
              disabled={isDeliveringOrder || isTakingOrder}
            >
              Взять в доставку
            </Button>
          )}
          {isOrderInDelivery ? (
            <Button
              block
              type="text"
              className="ghost-action"
              disabled={isCancelDisabled}
              onClick={() => setIsProblemSheetOpen(true)}
            >
              Проблема с заказом
            </Button>
          ) : null}
        </div>
      ) : null}

      <BottomSheet
        open={isConfirmSheetOpen}
        title="Вручили заказ?"
        locked={isDeliveringOrder}
        onClose={() => {
          if (!isDeliveringOrder) {
            setIsConfirmSheetOpen(false)
          }
        }}
      >
        <div className="recon-list">
          <div className="recon-row">
            <span>Оплата</span>
            <span className="recon-row__value">{String(selectedOrder.paymentTypeName || 'не указана')}</span>
          </div>
          <div className="recon-row">
            <span>{isCash ? 'Получено наличными' : 'Сумма заказа'}</span>
            <span className="recon-row__value num">{formatTenge(orderTotalWithServiceFee)}</span>
          </div>
        </div>
        {isCash ? (
          <p className="section-text">Проверьте, что получили всю сумму наличными, прежде чем подтвердить.</p>
        ) : null}
        <div className="sheet__actions">
          <Button
            block
            type="primary"
            className="primary-action"
            loading={isDeliveringOrder}
            onClick={() => void confirmDelivery()}
          >
            Да, вручил
          </Button>
          <Button
            block
            type="text"
            className="ghost-action"
            disabled={isDeliveringOrder}
            onClick={() => setIsConfirmSheetOpen(false)}
          >
            Ещё не вручил
          </Button>
        </div>
      </BottomSheet>

      <BottomSheet
        open={isCodeSheetOpen}
        title="Код от клиента"
        locked={isConfirmingCode}
        onClose={() => {
          if (!isConfirmingCode) {
            setIsCodeSheetOpen(false)
          }
        }}
      >
        <p className="section-text">
          Клиенту пришёл код из 4 цифр в WhatsApp. Попросите назвать его и введите здесь.
        </p>
        <Input
          className="code-input num"
          value={deliveryCode}
          onChange={(event) => setDeliveryCode(event.target.value.replace(/\D/g, '').slice(0, 4))}
          onPressEnter={() => void onConfirmDeliveryCode()}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={4}
          placeholder="0000"
          aria-label="Код от клиента"
          disabled={isConfirmingCode}
          autoFocus
        />
        <div className="sheet__actions">
          <Button
            block
            type="primary"
            className="primary-action"
            loading={isConfirmingCode}
            disabled={deliveryCode.length !== 4}
            onClick={() => void onConfirmDeliveryCode()}
          >
            Подтвердить
          </Button>
          <Button
            block
            type="text"
            className="ghost-action"
            loading={isDeliveringOrder}
            disabled={isConfirmingCode}
            onClick={() => void onDeliverOrder()}
          >
            Отправить код ещё раз
          </Button>
        </div>
      </BottomSheet>

      <BottomSheet
        open={isProblemSheetOpen}
        title="Что случилось?"
        locked={isProblemSubmitting}
        onClose={closeProblemSheet}
      >
        <fieldset className="choice-list">
          <legend className="visually-hidden">Причина</legend>
          {PROBLEM_ACTIONS.map((action) => (
            <label key={action.value} className="choice-row">
              <input
                type="radio"
                name="problem-action"
                value={action.value}
                checked={problemAction === action.value}
                disabled={isProblemSubmitting}
                onChange={() => selectProblemAction(action.value)}
              />
              {action.label}
            </label>
          ))}
        </fieldset>

        {problemAction === 'release' ? (
          isLoadingReleaseReasons ? (
            <div className="empty-state" aria-busy="true" style={{ minHeight: 80, padding: 0 }}>
              <Spin size="small" />
            </div>
          ) : (
            <>
              <fieldset className="choice-list">
                <legend className="label" style={{ paddingBottom: 8 }}>
                  Почему снимаете заказ
                </legend>
                {releaseReasons.map((reason) => (
                  <label key={reason.code} className="choice-row">
                    <input
                      type="radio"
                      name="release-reason"
                      value={reason.code}
                      checked={releaseReason === reason.code}
                      disabled={isReleasingOrder}
                      onChange={() => setReleaseReason(reason.code as ReleaseReasonCode)}
                    />
                    {reason.label}
                  </label>
                ))}
              </fieldset>
              <Input.TextArea
                rows={3}
                aria-label="Комментарий"
                placeholder="Комментарий (необязательно)"
                value={releaseComment}
                disabled={isReleasingOrder}
                onChange={(event) => setReleaseComment(event.target.value)}
              />
              <p className="section-text">После подтверждения заказ исчезнет из ваших заказов.</p>
            </>
          )
        ) : null}

        <div className="sheet__actions">
          <Button
            block
            type="primary"
            className="primary-action"
            loading={isProblemSubmitting}
            disabled={isProblemSubmitDisabled && !isProblemSubmitting}
            onClick={() => void submitProblem()}
          >
            {problemSubmitLabel}
          </Button>
          <Button
            block
            type="text"
            className="ghost-action"
            disabled={isProblemSubmitting}
            onClick={closeProblemSheet}
          >
            Назад к заказу
          </Button>
        </div>
      </BottomSheet>
    </div>
  )
}

interface CollapsibleRowProps {
  id: string
  title: string
  isOpen: boolean
  onToggle: (id: string) => void
  children: ReactNode
}

function CollapsibleRow({ id, title, isOpen, onToggle, children }: CollapsibleRowProps) {
  const panelId = `order-row-${id}`

  return (
    <>
      <button
        type="button"
        className="row-toggle"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={() => onToggle(id)}
      >
        <span className="num">{title}</span>
        <RightOutlined aria-hidden="true" />
      </button>
      {isOpen ? (
        <div id={panelId} className="row-panel">
          {children}
        </div>
      ) : null}
    </>
  )
}

interface InfoRowProps {
  label: string
  value: string | number | null | undefined
}

function InfoRow({ label, value }: InfoRowProps) {
  return (
    <div className="info-row">
      <span className="info-row__label">{label}</span>
      <span className="info-row__value">{formatValue(value)}</span>
    </div>
  )
}
