import { ArrowLeftOutlined, ReloadOutlined, RightOutlined } from '@ant-design/icons'
import { AxiosError } from 'axios'
import { Button, Spin } from 'antd'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { getShiftDocument } from '../api/courierApi'
import { useSnackbar } from '../hooks/useSnackbar'
import type { ShiftDocument } from '../types/models'
import { formatLocalDateTime } from '../utils/dateTime'
import { formatTenge } from '../utils/format'
import { describeShiftOffset, formatShiftPeriod } from '../utils/shiftDocument'

function formatMoney(value: number): string {
  return formatTenge(value, '0 ₸')
}

function mapDocumentError(error: unknown): string {
  if (error instanceof AxiosError) {
    if (error.response?.status === 404) {
      return 'Документ не найден'
    }

    if (error.response?.status === 401) {
      return 'Необходимо снова войти в учетную запись'
    }
  }

  return 'Не удалось загрузить документ смены'
}

function getInitialDocument(state: unknown, documentId: string | undefined): ShiftDocument | null {
  const document = (state as { document?: ShiftDocument } | null)?.document
  return document && String(document.documentId) === documentId ? document : null
}

export function ShiftDocumentPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { documentId } = useParams<{ documentId: string }>()
  const { showError } = useSnackbar()
  const [loadedDocument, setLoadedDocument] = useState<ShiftDocument | null>(() =>
    getInitialDocument(location.state, documentId),
  )
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const requestIdRef = useRef(0)

  const loadDocument = useCallback(async (): Promise<void> => {
    const requestId = requestIdRef.current + 1
    requestIdRef.current = requestId

    if (!documentId) {
      setIsLoading(false)
      setErrorMessage('Документ не найден')
      return
    }

    setIsLoading(true)
    try {
      const data = await getShiftDocument(documentId)
      if (requestIdRef.current === requestId) {
        setLoadedDocument(data)
        setErrorMessage(null)
      }
    } catch (error) {
      if (requestIdRef.current === requestId) {
        const text = mapDocumentError(error)
        setErrorMessage(text)
        showError(text, { error })
      }
    } finally {
      if (requestIdRef.current === requestId) {
        setIsLoading(false)
      }
    }
  }, [documentId, showError])

  useEffect(() => {
    void loadDocument()
  }, [loadDocument])

  // Переход на связанный документ переиспользует компонент: прежний документ не показываем.
  const document =
    loadedDocument && String(loadedDocument.documentId) === documentId
      ? loadedDocument
      : getInitialDocument(location.state, documentId)

  const totals = document?.totals
  const offset = totals ? describeShiftOffset(totals) : null

  return (
    <div className="screen">
      <section className="screen-hero screen-hero--compact">
        <span className="label">{document?.isSupplement ? 'Дополнительный документ' : 'Документ смены'}</span>
        <h1 className="page-title">{document?.title ?? (documentId ? `Документ смены № ${documentId}` : 'Документ смены')}</h1>
        {document ? (
          <p className="page-sub num">
            {[
              document.courierName,
              document.shiftId !== null ? `Смена № ${document.shiftId}` : null,
              formatShiftPeriod(document.shiftStartedAt, document.shiftEndedAt),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        ) : null}
        {document?.createdAt ? (
          <p className="page-sub num">Сформирован {formatLocalDateTime(document.createdAt)}</p>
        ) : null}
        <div className="action-pair" style={{ marginTop: 8 }}>
          <Button
            className="touch-action secondary-action"
            icon={<ReloadOutlined />}
            loading={isLoading}
            onClick={() => void loadDocument()}
          >
            Обновить
          </Button>
          <Button
            className="touch-action secondary-action"
            icon={<ArrowLeftOutlined />}
            onClick={() =>
              navigate(document?.shiftId ? `/shifts/documents?shiftId=${document.shiftId}` : '/shifts/documents')
            }
          >
            Документы
          </Button>
        </div>
      </section>

      {errorMessage && !document ? (
        <div className="plate plate--bad" role="alert">
          <span className="plate__title">Документ не открылся</span>
          <span className="plate__text">{errorMessage}</span>
        </div>
      ) : null}

      {!document && isLoading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 24 }}>
          <Spin />
        </div>
      ) : null}

      {document && totals && offset ? (
        <>
          <section className="flat-section" aria-busy={isLoading}>
            <div className="section-head">
              <h2 className="section-title">Итоги</h2>
              {isLoading ? <Spin size="small" /> : null}
            </div>
            <div className="recon-list">
              <div className="recon-row">
                <span>Заказов</span>
                <span className="recon-row__value num">{totals.ordersCount}</span>
              </div>
              <div className="recon-row">
                <span>Доставлено</span>
                <span className="recon-row__value num">{totals.deliveredOrders}</span>
              </div>
              <div className="recon-row">
                <span>Зачётные отмены</span>
                <span className="recon-row__value num">{totals.creditedCancellations}</span>
              </div>
              {totals.autoClosedOrders > 0 ? (
                <div className="recon-row">
                  <span>Закрыто автоматически</span>
                  <span className="recon-row__value num tone-warn">{totals.autoClosedOrders}</span>
                </div>
              ) : null}
              <div className="recon-row">
                <span>Доставка</span>
                <span className="recon-row__value num">{formatMoney(totals.deliveryEarnings)}</span>
              </div>
              <div className="recon-row">
                <span>Чаевые</span>
                <span className="recon-row__value num">{formatMoney(totals.tipsAmount)}</span>
              </div>
              <div className="recon-row">
                <span>К выплате</span>
                <span className="recon-row__value num">{formatMoney(totals.payoutTotal)}</span>
              </div>
              <div className="recon-row">
                <span>Наличные к сдаче</span>
                <span className="recon-row__value num">{formatMoney(totals.cashAmount)}</span>
              </div>
              <div className="recon-row">
                <span>Итог</span>
                <span className={`recon-row__value num ${offset.tone}`.trim()}>{offset.text}</span>
              </div>
            </div>
            {totals.autoClosedOrders > 0 ? (
              <p className="section-text">
                Заказы, не отмеченные доставленными за 12 часов, закрыты автоматически: доставка и чаевые по ним не
                начисляются, наличные остаются к сдаче.
              </p>
            ) : null}
          </section>

          <section className="flat-section">
            <div className="section-head">
              <h2 className="section-title">Заказы</h2>
              <span className="label num">{document.orders.length}</span>
            </div>
            {document.orders.length ? (
              <div className="delivery-list">
                <div className="delivery-list__head">
                  <span className="label">Заказ · магазин</span>
                  <span className="label">К выплате · наличные</span>
                </div>
                {document.orders.map((order) => (
                  <div key={order.orderId} className="delivery-row delivery-row--id">
                    <span className="delivery-row__time">№ {order.orderId}</span>
                    <span className="delivery-row__main">
                      <span className="delivery-row__title">{order.businessName ?? '—'}</span>
                      <span className="delivery-row__sub">
                        {[order.paymentType, order.statusName, order.tips > 0 ? `чаевые ${formatTenge(order.tips)}` : null]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                      {order.autoClosed ? (
                        <span className="delivery-row__sub tone-warn">закрыт автоматически, без оплаты</span>
                      ) : null}
                    </span>
                    <span className="delivery-row__side">
                      <span className="delivery-row__sum">{formatMoney(order.payout)}</span>
                      {order.cashAmount > 0 ? (
                        <span className="delivery-row__fee tone-muted">нал. {formatTenge(order.cashAmount)}</span>
                      ) : null}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <h3 className="empty-state__title">Зачтённых заказов нет</h3>
                <p className="empty-state__text">В этот документ не вошло ни одного заказа.</p>
              </div>
            )}
          </section>

          {document.pendingOrders.length ? (
            <section className="flat-section">
              <div className="section-head">
                <h2 className="section-title">В пути на момент закрытия</h2>
                <span className="label num">{document.pendingOrders.length}</span>
              </div>
              <p className="section-text">
                Эти заказы не вошли в документ. После их завершения они попадут в дополнительный документ смены.
              </p>
              <div className="delivery-list">
                {document.pendingOrders.map((order) => (
                  <button
                    key={order.orderId}
                    type="button"
                    className="delivery-row delivery-row--clickable delivery-row--id"
                    onClick={() => navigate(`/orders/${order.orderId}`)}
                  >
                    <span className="delivery-row__time">№ {order.orderId}</span>
                    <span className="delivery-row__main">
                      <span className="delivery-row__title">{order.businessName ?? '—'}</span>
                      <span className="delivery-row__sub">{order.statusName ?? 'В пути'}</span>
                    </span>
                    <RightOutlined aria-hidden="true" className="tone-muted" />
                  </button>
                ))}
              </div>
            </section>
          ) : null}

          {document.relatedDocuments.length ? (
            <section className="flat-section">
              <div className="section-head">
                <h2 className="section-title">Другие документы смены</h2>
              </div>
              <div className="delivery-list">
                {document.relatedDocuments.map((related) => (
                  <button
                    key={related.documentId}
                    type="button"
                    className="delivery-row delivery-row--clickable delivery-row--id"
                    onClick={() => navigate(`/shifts/documents/${related.documentId}`)}
                  >
                    <span className="delivery-row__time num">{formatLocalDateTime(related.createdAt, '—').slice(0, 5)}</span>
                    <span className="delivery-row__main">
                      <span className="delivery-row__title">{related.title}</span>
                      <span className="delivery-row__sub num">
                        Сформирован {formatLocalDateTime(related.createdAt, '—')}
                      </span>
                    </span>
                    <RightOutlined aria-hidden="true" className="tone-muted" />
                  </button>
                ))}
              </div>
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  )
}
