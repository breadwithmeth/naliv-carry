import { ArrowLeftOutlined, FileTextOutlined, ReloadOutlined } from '@ant-design/icons'
import { AxiosError } from 'axios'
import { Button, Empty, Spin, Table } from 'antd'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { getShiftPaymentReport } from '../api/courierApi'
import { getDeliveredOrders } from '../api/ordersApi'
import { useSnackbar } from '../hooks/useSnackbar'
import type { Order, ShiftPaymentReportData, ShiftPaymentReportShift } from '../types/models'
import { formatLocalDateTime, formatLocalTime } from '../utils/dateTime'
import { formatSignedTenge, formatTenge, getFiniteNumber } from '../utils/format'

function formatMoney(value: number): string {
  return formatTenge(value, '0 ₸')
}

function mapReportError(error: unknown): string {
  if (error instanceof AxiosError) {
    if (error.response?.status === 403) {
      return 'Нет активной смены для отчета'
    }

    if (error.response?.status === 404) {
      return 'Смена не найдена'
    }

    if (error.response?.status === 401) {
      return 'Необходимо снова войти в учетную запись'
    }
  }

  return 'Не удалось загрузить отчет по оплатам'
}

function mapDeliveredError(error: unknown): string {
  if (error instanceof AxiosError) {
    if (error.response?.status === 404) {
      return 'Смена не найдена для указанного shift_id'
    }

    if (error.response?.status === 401) {
      return 'Необходимо снова войти в учетную запись'
    }
  }

  return 'Не удалось загрузить оплаченные заказы смены'
}

export function ShiftPaymentStatsPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const shiftId = searchParams.get('shiftId')?.trim() || undefined
  const [isLoading, setIsLoading] = useState(true)
  const [report, setReport] = useState<ShiftPaymentReportData | null>(null)
  const [deliveredOrders, setDeliveredOrders] = useState<Order[]>([])
  const [deliveredStats, setDeliveredStats] = useState<{
    total_delivered: number
    total_credited_cancellations?: number
    total_earnings: number
    total_tips?: number
    avg_delivery_price: number
  } | null>(null)
  const { showError } = useSnackbar()

  const numericShiftId = useMemo(() => {
    const value = Number(shiftId)
    return Number.isInteger(value) && value > 0 ? value : undefined
  }, [shiftId])

  const loadReport = useCallback(async (): Promise<void> => {
    setIsLoading(true)

    try {
      const data = await getShiftPaymentReport({ shiftId })
      setReport(data)
    } catch (error) {
      setReport(null)
      showError(mapReportError(error), { error })
    } finally {
      setIsLoading(false)
    }
  }, [shiftId, showError])

  const loadDeliveredOrders = useCallback(async (): Promise<void> => {
    if (numericShiftId === undefined) {
      setDeliveredOrders([])
      setDeliveredStats(null)
      return
    }

    try {
      const data = await getDeliveredOrders({ shiftId: numericShiftId, limit: 100 })
      setDeliveredOrders(data.orders)
      setDeliveredStats(data.statistics)
    } catch (error) {
      setDeliveredOrders([])
      setDeliveredStats(null)
      showError(mapDeliveredError(error), { error })
    }
  }, [numericShiftId, showError])

  useEffect(() => {
    void loadReport()
    void loadDeliveredOrders()
  }, [loadReport, loadDeliveredOrders])

  const title = shiftId ? 'Оплата смены' : 'Оплата сейчас'
  const generatedAt = formatLocalDateTime(report?.generatedAt)
  const totalDeliveryEarnings = useMemo(() => {
    return (
      report?.shifts.reduce((sum, shiftReport) => {
        return sum + shiftReport.orders.reduce((ordersSum, order) => ordersSum + order.deliveryCost, 0)
      }, 0) ?? 0
    )
  }, [report?.shifts])

  const deliveredShiftReport = report?.shifts.find((item) => String(item.shift.id) === String(numericShiftId))
  const isDeliveredShiftOpen = deliveredShiftReport ? !deliveredShiftReport.shift.isClosed : false

  return (
    <div className="screen">
      <section className="screen-hero screen-hero--compact">
        <span className="label">Отчёт</span>
        <h1 className="page-title">{title}</h1>
        <p className="page-sub num">
          {shiftId ? `Смена № ${shiftId}` : 'Текущая активная смена'} · сформировано {generatedAt}
        </p>
        <div className="action-pair" style={{ marginTop: 8 }}>
          <Button
            className="touch-action secondary-action"
            icon={<ReloadOutlined />}
            loading={isLoading}
            onClick={() => {
              void loadReport()
              void loadDeliveredOrders()
            }}
          >
            Обновить
          </Button>
          <Button className="touch-action secondary-action" icon={<ArrowLeftOutlined />} onClick={() => navigate('/shifts')}>
            Смены
          </Button>
        </div>
        {numericShiftId !== undefined && deliveredShiftReport?.shift.isClosed ? (
          <Button
            block
            className="touch-action secondary-action"
            icon={<FileTextOutlined />}
            onClick={() => navigate(`/shifts/documents?shiftId=${numericShiftId}`)}
          >
            Документы смены
          </Button>
        ) : null}
      </section>

      <section className="metric-grid" aria-label="Итоги оплат" aria-busy={isLoading}>
        <div className="metric">
          <span className="metric__label">Заказов</span>
          <span className="metric__value num">{report?.summary.totalOrders ?? 0}</span>
        </div>
        <div className="metric">
          <span className="metric__label">Сумма</span>
          <span className="metric__value num">{formatMoney(report?.summary.totalAmount ?? 0)}</span>
        </div>
        <div className="metric">
          <span className="metric__label">Заработок</span>
          <span className="metric__value num">{formatMoney(totalDeliveryEarnings)}</span>
        </div>
        <div className="metric">
          <span className="metric__label">Смен</span>
          <span className="metric__value num">{report?.summary.totalShifts ?? 0}</span>
        </div>
      </section>

      {report?.shifts.map((shiftReport) => (
        <ShiftPaymentReportCard key={shiftReport.shift.id} shiftReport={shiftReport} isLoading={isLoading} />
      ))}

      {numericShiftId !== undefined ? (
        <section className="flat-section">
          <div className="section-head">
            <h2 className="section-title num">Доставки смены № {numericShiftId}</h2>
            {isLoading ? <Spin size="small" /> : null}
          </div>

          <div className="metric-grid">
            <div className={isDeliveredShiftOpen ? 'metric metric--provisional' : 'metric'}>
              <span className="metric__label">Доставлено</span>
              <span className="metric__value num">{deliveredStats?.total_delivered ?? 0}</span>
              {isDeliveredShiftOpen ? <span className="metric__note">смена ещё идёт</span> : null}
            </div>
            <div className={isDeliveredShiftOpen ? 'metric metric--provisional' : 'metric'}>
              <span className="metric__label">Отмены в зачёт</span>
              <span className="metric__value num">{deliveredStats?.total_credited_cancellations ?? 0}</span>
              {isDeliveredShiftOpen ? <span className="metric__note">смена ещё идёт</span> : null}
            </div>
            <div className={isDeliveredShiftOpen ? 'metric metric--provisional' : 'metric'}>
              <span className="metric__label">Заработок</span>
              <span className="metric__value num">{formatMoney(deliveredStats?.total_earnings ?? 0)}</span>
              {isDeliveredShiftOpen ? <span className="metric__note">смена ещё идёт</span> : null}
            </div>
            <div className={isDeliveredShiftOpen ? 'metric metric--provisional' : 'metric'}>
              <span className="metric__label">Чаевые</span>
              <span className="metric__value num">{formatMoney(deliveredStats?.total_tips ?? 0)}</span>
              {isDeliveredShiftOpen ? <span className="metric__note">смена ещё идёт</span> : null}
            </div>
            <div className="metric">
              <span className="metric__label">За доставку</span>
              <span className="metric__value num">{formatMoney(deliveredStats?.avg_delivery_price ?? 0)}</span>
            </div>
          </div>

          {deliveredOrders.length ? (
            <div className="delivery-list" style={{ marginTop: 8 }}>
              <div className="delivery-list__head">
                <span className="label">Доставки</span>
                <span className="label">Сумма · за доставку</span>
              </div>
              {deliveredOrders.map((order) => {
                const fee = getFiniteNumber(order.deliveryPrice) ?? 0
                const tips = getFiniteNumber(order.courierTips) ?? 0
                const statusName = order.statusName && order.statusName !== 'Доставлен' ? order.statusName : null
                return (
                  <div key={order.id} className="delivery-row">
                    <span className="delivery-row__time">{formatLocalTime(order.createdAt, '—')}</span>
                    <span className="delivery-row__main">
                      <span className="delivery-row__title">{order.address || order.customerName || `№ ${order.id}`}</span>
                      <span className="delivery-row__sub num">
                        {[`№ ${order.id}`, order.paymentTypeName, statusName, tips > 0 ? `чаевые ${formatTenge(tips)}` : null]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                    <span className="delivery-row__side">
                      <span className="delivery-row__sum">{formatTenge(order.totalCost)}</span>
                      <span className={fee < 0 ? 'delivery-row__fee tone-bad' : 'delivery-row__fee tone-ok'}>
                        {formatSignedTenge(fee)}
                      </span>
                    </span>
                  </div>
                )
              })}
            </div>
          ) : isLoading ? null : (
            <div className="empty-state">
              <h3 className="empty-state__title">Оплаченных заказов нет</h3>
              <p className="empty-state__text">За эту смену пока нет оплаченных доставок.</p>
            </div>
          )}
        </section>
      ) : null}

      {!isLoading && !report?.shifts.length ? (
        <div className="empty-state">
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={null} />
          <h2 className="empty-state__title">Нет данных по сменам</h2>
          <p className="empty-state__text">Отчёт появится после первой оплаченной доставки.</p>
        </div>
      ) : null}
    </div>
  )
}

interface ShiftPaymentReportCardProps {
  shiftReport: ShiftPaymentReportShift
  isLoading: boolean
}

type PaymentTypeReportRow = ShiftPaymentReportShift['paymentTypes'][number] & {
  amountWithDeliveryTotal: number
  amountWithoutDeliveryTotal: number
  deliveryCostTotal: number
  deliveryServiceFeeTotal: number
  ordersAmountTotal: number
}

function ShiftPaymentReportCard({ shiftReport, isLoading }: ShiftPaymentReportCardProps) {
  const ordersByPaymentType = useMemo(() => {
    const grouped = new Map<string, ShiftPaymentReportShift['orders']>()

    for (const order of shiftReport.orders) {
      const key = order.paymentTypeName?.trim() || 'APP'
      grouped.set(key, [...(grouped.get(key) ?? []), order])
    }

    return grouped
  }, [shiftReport.orders])

  const paymentTypeRows = useMemo<PaymentTypeReportRow[]>(() => {
    return shiftReport.paymentTypes.map((paymentType) => {
      const paymentTypeName = paymentType.paymentTypeName?.trim() || 'APP'
      const orders = ordersByPaymentType.get(paymentTypeName) ?? []

      return {
        ...paymentType,
        ordersAmountTotal: orders.reduce((sum, order) => sum + order.amountTotal, 0),
        amountWithDeliveryTotal: orders.reduce((sum, order) => sum + order.amountTotal, 0),
        amountWithoutDeliveryTotal: orders.reduce(
          (sum, order) => sum + Math.max(order.amountTotal - order.deliveryCost, 0),
          0,
        ),
        deliveryCostTotal: orders.reduce((sum, order) => sum + order.deliveryCost, 0),
        deliveryServiceFeeTotal: orders.reduce((sum, order) => sum + order.deliveryServiceFee, 0),
      }
    })
  }, [ordersByPaymentType, shiftReport.paymentTypes])

  const period = `${formatLocalDateTime(shiftReport.period.startDate)} - ${formatLocalDateTime(
    shiftReport.period.endDate,
  )}`
  const shiftDeliveryEarnings = useMemo(() => {
    return shiftReport.orders.reduce((sum, order) => sum + order.deliveryCost, 0)
  }, [shiftReport.orders])

  const isOpen = !shiftReport.shift.isClosed
  const metricClass = isOpen ? 'metric metric--provisional' : 'metric'

  return (
    <section className="flat-section">
      <div className="section-head">
        <h2 className="section-title num">Смена № {shiftReport.shift.id}</h2>
        <span className={isOpen ? 'pill pill--ok' : 'pill'}>{isOpen ? 'Идёт' : 'Закрыта'}</span>
      </div>
      <p className="section-text num">Период: {period}</p>

      <div className="metric-grid" aria-busy={isLoading}>
        <div className={metricClass}>
          <span className="metric__label">Заказов</span>
          <span className="metric__value num">{shiftReport.totals.ordersCount}</span>
          {isOpen ? <span className="metric__note">смена ещё идёт</span> : null}
        </div>
        <div className={metricClass}>
          <span className="metric__label">Сумма</span>
          <span className="metric__value num">{formatMoney(shiftReport.totals.totalAmount)}</span>
          {isOpen ? <span className="metric__note">смена ещё идёт</span> : null}
        </div>
        <div className={`${metricClass} metric--wide`}>
          <span className="metric__label">Заработок с доставки</span>
          <span className="metric__value num">{formatMoney(shiftDeliveryEarnings)}</span>
        </div>
      </div>

      <span className="label">По типам оплаты</span>
        <Table
          className="table-scroll"
          size="small"
          pagination={false}
          loading={isLoading}
          scroll={{ x: true }}
          dataSource={paymentTypeRows}
          rowKey={(record) => `${record.paymentTypeId}-${record.paymentTypeName ?? 'APP'}`}
          locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Нет типов оплаты" /> }}
          expandable={{
            expandedRowRender: (record) => {
              const paymentTypeName = record.paymentTypeName?.trim() || 'APP'
              const orders = ordersByPaymentType.get(paymentTypeName) ?? []

              return (
                <Table
                  className="table-scroll"
                  size="small"
                  pagination={false}
                  scroll={{ x: true }}
                  dataSource={orders}
                  rowKey={(order) => String(order.orderId)}
                  locale={{ emptyText: 'Нет заказов для этого типа оплаты' }}
                  columns={[
                    {
                      title: 'Заказ',
                      dataIndex: 'orderId',
                      key: 'orderId',
                      render: (value: number) => `#${value}`,
                    },
                    {
                      title: 'Статус',
                      dataIndex: 'isCanceled',
                      key: 'isCanceled',
                      render: (value: boolean) => (value ? 'Отменен' : 'Не отменен'),
                    },
                    {
                      title: 'Сумма',
                      dataIndex: 'amountTotal',
                      key: 'amountTotal',
                      render: (value: number) => formatMoney(value),
                    },
                    {
                      title: 'Доставка',
                      dataIndex: 'deliveryCost',
                      key: 'deliveryCost',
                      render: (value: number) => formatMoney(value),
                    },
                    {
                      title: 'Сервис доставки',
                      dataIndex: 'deliveryServiceFee',
                      key: 'deliveryServiceFee',
                      render: (value: number) => formatMoney(value),
                    },
                  ]}
                />
              )
            },
            rowExpandable: (record) => {
              const paymentTypeName = record.paymentTypeName?.trim() || 'APP'
              return (ordersByPaymentType.get(paymentTypeName) ?? []).length > 0
            },
          }}
          columns={[
            {
              title: 'Тип оплаты',
              dataIndex: 'paymentTypeName',
              key: 'paymentTypeName',
              render: (value: string | null) => value?.trim() || 'APP',
            },
            {
              title: 'Не отменено',
              dataIndex: 'notCanceled',
              key: 'notCanceled',
              width: 120,
            },
            {
              title: 'Отменено',
              dataIndex: 'canceled',
              key: 'canceled',
              width: 120,
            },
            {
              title: 'Сумма не отменено',
              dataIndex: 'notCanceledAmount',
              key: 'notCanceledAmount',
              render: (value: number) => formatMoney(value),
            },
            {
              title: 'Сумма отменено',
              dataIndex: 'canceledAmount',
              key: 'canceledAmount',
              render: (value: number) => formatMoney(value),
            },
            {
              title: 'Сумма с доставкой',
              dataIndex: 'amountWithDeliveryTotal',
              key: 'amountWithDeliveryTotal',
              render: (value: number, record) => formatMoney(value || record.totalAmount || record.ordersAmountTotal),
            },
            {
              title: 'Сумма без доставки',
              dataIndex: 'amountWithoutDeliveryTotal',
              key: 'amountWithoutDeliveryTotal',
              render: (value: number) => formatMoney(value),
            },
            {
              title: 'Заработок',
              dataIndex: 'deliveryCostTotal',
              key: 'deliveryCostTotal',
              render: (value: number) => formatMoney(value),
            },
            {
              title: 'Сервисный сбор',
              dataIndex: 'deliveryServiceFeeTotal',
              key: 'deliveryServiceFeeTotal',
              render: (value: number) => formatMoney(value),
            },
          ]}
        />
    </section>
  )
}
