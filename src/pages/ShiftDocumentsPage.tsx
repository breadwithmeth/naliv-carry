import { ArrowLeftOutlined, ReloadOutlined, RightOutlined } from '@ant-design/icons'
import { AxiosError } from 'axios'
import { Button, Spin } from 'antd'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { getShiftDocuments } from '../api/courierApi'
import { useSnackbar } from '../hooks/useSnackbar'
import type { ShiftDocumentSummary } from '../types/models'
import { formatLocalDateTime } from '../utils/dateTime'
import { formatTenge, pluralize } from '../utils/format'
import { describeShiftOffset, formatShiftPeriod } from '../utils/shiftDocument'

const PAGE_SIZE = 20

function mapListError(error: unknown): string {
  if (error instanceof AxiosError && error.response?.status === 401) {
    return 'Необходимо снова войти в учетную запись'
  }

  return 'Не удалось загрузить документы смен'
}

export function ShiftDocumentsPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { showError } = useSnackbar()
  const shiftId = useMemo(() => {
    const value = Number(searchParams.get('shiftId'))
    return Number.isInteger(value) && value > 0 ? value : undefined
  }, [searchParams])

  const [documents, setDocuments] = useState<ShiftDocumentSummary[]>([])
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const requestIdRef = useRef(0)

  const loadPage = useCallback(
    async (nextPage: number): Promise<void> => {
      const requestId = requestIdRef.current + 1
      requestIdRef.current = requestId
      setIsLoading(true)

      try {
        const data = await getShiftDocuments({ shiftId, page: nextPage, limit: PAGE_SIZE })
        if (requestIdRef.current !== requestId) {
          return
        }
        setDocuments((current) => (nextPage === 1 ? data.documents : current.concat(data.documents)))
        setPage(data.pagination.page)
        setTotalPages(data.pagination.totalPages)
        setErrorMessage(null)
      } catch (error) {
        if (requestIdRef.current !== requestId) {
          return
        }
        const text = mapListError(error)
        setErrorMessage(text)
        showError(text, { error })
      } finally {
        if (requestIdRef.current === requestId) {
          setIsLoading(false)
        }
      }
    },
    [shiftId, showError],
  )

  useEffect(() => {
    setDocuments([])
    void loadPage(1)
  }, [loadPage])

  return (
    <div className="screen">
      <section className="screen-hero screen-hero--compact">
        <span className="label">Отчёт</span>
        <h1 className="page-title">{shiftId ? `Документы смены № ${shiftId}` : 'Документы смен'}</h1>
        <p className="page-sub">Суммы, закреплённые при закрытии смены: выплата курьеру и наличные к сдаче.</p>
        <div className="action-pair" style={{ marginTop: 8 }}>
          <Button
            className="touch-action secondary-action"
            icon={<ReloadOutlined />}
            loading={isLoading}
            onClick={() => void loadPage(1)}
          >
            Обновить
          </Button>
          <Button className="touch-action secondary-action" icon={<ArrowLeftOutlined />} onClick={() => navigate('/shifts')}>
            Смены
          </Button>
        </div>
        {shiftId ? (
          <Button block className="touch-action secondary-action" onClick={() => navigate('/shifts/documents')}>
            Все документы смен
          </Button>
        ) : null}
      </section>

      {errorMessage ? (
        <div className="plate plate--bad" role="alert">
          <span className="plate__title">Не удалось обновить документы</span>
          <span className="plate__text">{errorMessage}</span>
        </div>
      ) : null}

      <section className="flat-section">
        <div className="section-head">
          <span className="label">Документы</span>
          {isLoading ? <Spin size="small" /> : <span className="label">К выплате · итог</span>}
        </div>

        {documents.length ? (
          <div className="delivery-list">
            {documents.map((item) => {
              const offset = describeShiftOffset(item.totals)
              const details = [
                `${item.totals.ordersCount} ${pluralize(item.totals.ordersCount, 'заказ', 'заказа', 'заказов')}`,
                item.pendingOrdersCount > 0 ? `в пути при закрытии: ${item.pendingOrdersCount}` : null,
                formatShiftPeriod(item.shiftStartedAt, item.shiftEndedAt),
              ]
              return (
                <button
                  key={item.documentId}
                  type="button"
                  className="delivery-row delivery-row--clickable delivery-row--nav"
                  onClick={() => navigate(`/shifts/documents/${item.documentId}`)}
                >
                  <span className="delivery-row__time num">
                    {formatLocalDateTime(item.shiftEndedAt ?? item.createdAt, '—').slice(0, 5)}
                  </span>
                  <span className="delivery-row__main">
                    <span className="delivery-row__title">{item.title}</span>
                    <span className="delivery-row__sub num">{details.filter(Boolean).join(' · ')}</span>
                  </span>
                  <span className="delivery-row__side">
                    <span className="delivery-row__sum">{formatTenge(item.totals.payoutTotal, '0 ₸')}</span>
                    <span className={`delivery-row__fee ${offset.tone || 'tone-muted'}`}>{offset.text}</span>
                  </span>
                  <RightOutlined aria-hidden="true" className="tone-muted" />
                </button>
              )
            })}
          </div>
        ) : isLoading ? null : (
          <div className="empty-state">
            <h2 className="empty-state__title">Документов пока нет</h2>
            <p className="empty-state__text">Документ смены формируется сразу после её закрытия.</p>
          </div>
        )}

        {page < totalPages ? (
          <Button
            block
            className="touch-action secondary-action"
            loading={isLoading}
            onClick={() => void loadPage(page + 1)}
          >
            Показать ещё
          </Button>
        ) : null}
      </section>
    </div>
  )
}
