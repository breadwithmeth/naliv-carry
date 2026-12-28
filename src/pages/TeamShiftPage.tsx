import { ArrowLeftOutlined, ReloadOutlined } from '@ant-design/icons'
import { AxiosError } from 'axios'
import { Button, Spin } from 'antd'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { SHIFT_SETTLEMENTS_PERMISSION, getTeamShiftReport } from '../api/teamShiftsApi'
import { useCourierPermission } from '../hooks/useCourierPermission'
import type { ShiftDocumentOrder, ShiftDocumentPendingOrder, ShiftDocumentTotals, TeamShiftReport } from '../types/models'
import { formatLocalDateTime } from '../utils/dateTime'
import { formatTenge } from '../utils/format'
import { describeShiftOffset, formatShiftPeriod } from '../utils/shiftDocument'
import { describeSettlementState, formatWorked } from '../utils/teamShifts'

const money = (value: number) => formatTenge(value, '0 ₸')

function mapError(error: unknown): string {
  if (error instanceof AxiosError) {
    if (error.response?.status === 404) return 'Смена не найдена'
    if (error.response?.status === 403) return 'Нет доступа к расчёту по сменам'
    if (error.response?.status === 401) return 'Необходимо снова войти в учетную запись'
  }
  return 'Не удалось загрузить расчёт по смене'
}

function TotalsList({ totals }: { totals: ShiftDocumentTotals }) {
  const offset = describeShiftOffset(totals)
  return (
    <div className="recon-list">
      <div className="recon-row">
        <span>Заказов</span>
        <span className="recon-row__value num">
          {totals.ordersCount}
          {totals.creditedCancellations > 0 ? ` (отмен ${totals.creditedCancellations})` : ''}
        </span>
      </div>
      {totals.autoClosedOrders > 0 ? (
        <div className="recon-row">
          <span>Закрыто автоматически</span>
          <span className="recon-row__value num tone-warn">{totals.autoClosedOrders}</span>
        </div>
      ) : null}
      <div className="recon-row">
        <span>Доставка</span>
        <span className="recon-row__value num">{money(totals.deliveryEarnings)}</span>
      </div>
      <div className="recon-row">
        <span>Чаевые</span>
        <span className="recon-row__value num">{money(totals.tipsAmount)}</span>
      </div>
      <div className="recon-row">
        <span>К выплате</span>
        <span className="recon-row__value num">{money(totals.payoutTotal)}</span>
      </div>
      <div className="recon-row">
        <span>Наличные к сдаче</span>
        <span className="recon-row__value num">{money(totals.cashAmount)}</span>
      </div>
      <div className="recon-row">
        <span>Итог</span>
        <span className={`recon-row__value num ${offset.tone}`.trim()}>{offset.text}</span>
      </div>
    </div>
  )
}

function OrdersList({ orders }: { orders: ShiftDocumentOrder[] }) {
  if (!orders.length) {
    return <p className="section-text">Зачтённых заказов нет.</p>
  }
  return (
    <div className="delivery-list">
      <div className="delivery-list__head">
        <span className="label">Заказ · магазин</span>
        <span className="label">К выплате · наличные</span>
      </div>
      {orders.map((order) => (
        <div key={order.orderId} className="delivery-row delivery-row--id">
          <span className="delivery-row__time">№ {order.orderId}</span>
          <span className="delivery-row__main">
            <span className="delivery-row__title">{order.businessName ?? '—'}</span>
            <span className="delivery-row__sub">
              {[order.paymentType, order.statusName, order.tips > 0 ? `чаевые ${formatTenge(order.tips)}` : null]
                .filter(Boolean)
                .join(' · ')}
            </span>
            {order.autoClosed ? <span className="delivery-row__sub tone-warn">закрыт автоматически, без оплаты</span> : null}
          </span>
          <span className="delivery-row__side">
            <span className="delivery-row__sum">{money(order.payout)}</span>
            {order.cashAmount > 0 ? (
              <span className="delivery-row__fee tone-muted">нал. {formatTenge(order.cashAmount)}</span>
            ) : null}
          </span>
        </div>
      ))}
    </div>
  )
}

function PendingList({ orders }: { orders: ShiftDocumentPendingOrder[] }) {
  return (
    <div className="delivery-list">
      {orders.map((order) => (
        <div key={order.orderId} className="delivery-row delivery-row--id">
          <span className="delivery-row__time">№ {order.orderId}</span>
          <span className="delivery-row__main">
            <span className="delivery-row__title">{order.businessName ?? '—'}</span>
            <span className="delivery-row__sub">{order.statusName ?? 'В пути'}</span>
          </span>
        </div>
      ))}
    </div>
  )
}

/** Расчёт по одной смене любого курьера: документы и то, что ещё не закреплено. */
export function TeamShiftPage() {
  const navigate = useNavigate()
  const { shiftId } = useParams()
  const hasAccess = useCourierPermission(SHIFT_SETTLEMENTS_PERMISSION)
  const [report, setReport] = useState<TeamShiftReport | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const requestIdRef = useRef(0)

  const load = useCallback(async () => {
    if (!shiftId) return
    const requestId = requestIdRef.current + 1
    requestIdRef.current = requestId
    setIsLoading(true)
    try {
      const data = await getTeamShiftReport(shiftId)
      if (requestIdRef.current !== requestId) return
      setReport(data)
      setErrorMessage(null)
    } catch (error) {
      if (requestIdRef.current !== requestId) return
      setErrorMessage(mapError(error))
    } finally {
      if (requestIdRef.current === requestId) setIsLoading(false)
    }
  }, [shiftId])

  useEffect(() => {
    if (hasAccess) void load()
  }, [hasAccess, load])

  if (hasAccess === false) {
    return (
      <div className="screen">
        <div className="empty-state">
          <h2 className="empty-state__title">Нет доступа</h2>
          <p className="empty-state__text">Расчёт по сменам курьеров доступен только по специальному разрешению.</p>
        </div>
      </div>
    )
  }

  const stateInfo = report ? describeSettlementState(report.settlementState, report.preview?.pendingOrders.length ?? 0) : null
  const showExpected = Boolean(report?.preview && report.documents.length)

  return (
    <div className="screen">
      <section className="screen-hero screen-hero--compact">
        <span className="label">Смена № {shiftId}</span>
        <h1 className="page-title">{report ? report.courier.name ?? `Курьер ${report.courier.courierId}` : 'Расчёт по смене'}</h1>
        {report ? (
          <p className="page-sub num">
            {report.isOpen ? `${formatLocalDateTime(report.startedAt, '—')} – сейчас` : formatShiftPeriod(report.startedAt, report.endedAt)} ·{' '}
            {formatWorked(report.durationMinutes)}
            {stateInfo ? (
              <>
                {' · '}
                <span className={stateInfo.tone}>{stateInfo.text}</span>
              </>
            ) : null}
          </p>
        ) : null}
        <div className="action-pair" style={{ marginTop: 8 }}>
          <Button className="touch-action secondary-action" icon={<ReloadOutlined />} loading={isLoading} onClick={() => void load()}>
            Обновить
          </Button>
          <Button className="touch-action secondary-action" icon={<ArrowLeftOutlined />} onClick={() => navigate(-1)}>
            Назад
          </Button>
        </div>
      </section>

      {errorMessage ? (
        <div className="plate plate--bad" role="alert">
          <span className="plate__title">Расчёт не открылся</span>
          <span className="plate__text">{errorMessage}</span>
        </div>
      ) : null}

      {!report && isLoading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 24 }}>
          <Spin />
        </div>
      ) : null}

      {report ? (
        <>
          {report.settlementState === 'legacy' ? (
            <div className="plate">
              <span className="plate__title">Смена до введения документов</span>
              <span className="plate__text">Суммы по ней не закреплялись.</span>
            </div>
          ) : null}

          {report.preview ? (
            <section className="flat-section" aria-busy={isLoading}>
              <div className="section-head">
                <h2 className="section-title">{report.isOpen ? 'Пока смена идёт' : 'Ещё не закреплено'}</h2>
                {isLoading ? <Spin size="small" /> : <span className="label">предварительно</span>}
              </div>
              <p className="section-text">
                Расчёт по заказам, которые ещё не вошли в документ смены. Суммы закрепятся при закрытии смены или после
                завершения заказов.
              </p>
              <TotalsList totals={report.preview.totals} />
              <OrdersList orders={report.preview.orders} />
              {report.preview.pendingOrders.length ? (
                <>
                  <div className="section-head">
                    <span className="label">Не завершены</span>
                    <span className="label num">{report.preview.pendingOrders.length}</span>
                  </div>
                  <PendingList orders={report.preview.pendingOrders} />
                </>
              ) : null}
            </section>
          ) : null}

          {showExpected ? (
            <section className="flat-section">
              <div className="section-head">
                <h2 className="section-title">Всего по смене</h2>
                <span className="label">закреплено + предварительно</span>
              </div>
              <TotalsList totals={report.expectedTotals} />
            </section>
          ) : null}

          {report.documents.map((document) => (
            <section key={document.documentId} className="flat-section">
              <div className="section-head">
                <h2 className="section-title">{document.title}</h2>
                <span className="label num">{formatLocalDateTime(document.createdAt, '—')}</span>
              </div>
              <TotalsList totals={document.totals} />
              <OrdersList orders={document.orders} />
              {document.pendingOrders.length ? (
                <>
                  <div className="section-head">
                    <span className="label">В пути на момент документа</span>
                    <span className="label num">{document.pendingOrders.length}</span>
                  </div>
                  <PendingList orders={document.pendingOrders} />
                </>
              ) : null}
            </section>
          ))}
        </>
      ) : null}
    </div>
  )
}
