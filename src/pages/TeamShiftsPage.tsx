import { ArrowLeftOutlined, CloseOutlined, ReloadOutlined, RightOutlined } from '@ant-design/icons'
import { AxiosError } from 'axios'
import { Button, Spin } from 'antd'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { SHIFT_SETTLEMENTS_PERMISSION, getTeamShifts, getTeamShiftsSummary } from '../api/teamShiftsApi'
import { useCourierPermission } from '../hooks/useCourierPermission'
import type { TeamShiftRow, TeamShiftsSummaryData } from '../types/models'
import { formatLocalDateTime, formatLocalTime } from '../utils/dateTime'
import { formatTenge, pluralize } from '../utils/format'
import { describeShiftOffset } from '../utils/shiftDocument'
import {
  TEAM_PERIODS,
  type TeamPeriodKey,
  describeSettlementState,
  formatWorked,
  teamPeriodRange,
} from '../utils/teamShifts'

type View = 'couriers' | 'shifts'

const PAGE_SIZE = 30

function mapError(error: unknown): string {
  if (error instanceof AxiosError) {
    if (error.response?.status === 403) return 'Нет доступа к расчёту по сменам'
    if (error.response?.status === 401) return 'Необходимо снова войти в учетную запись'
  }
  return 'Не удалось загрузить расчёт по сменам'
}

function isPeriodKey(value: string | null): value is TeamPeriodKey {
  return TEAM_PERIODS.some((item) => item.key === value)
}

/** Расчёт по сменам всех курьеров: сводка по курьерам и список смен. Только с правом shift_settlements. */
export function TeamShiftsPage() {
  const navigate = useNavigate()
  const hasAccess = useCourierPermission(SHIFT_SETTLEMENTS_PERMISSION)
  const [searchParams, setSearchParams] = useSearchParams()

  const periodParam = searchParams.get('period')
  const period: TeamPeriodKey = isPeriodKey(periodParam) ? periodParam : 'today'
  const view: View = searchParams.get('view') === 'shifts' ? 'shifts' : 'couriers'
  const courierIdParam = Number(searchParams.get('courier'))
  const courierId = Number.isInteger(courierIdParam) && courierIdParam > 0 ? courierIdParam : null

  const updateParams = useCallback(
    (patch: Record<string, string | null>) => {
      const next = new URLSearchParams(searchParams)
      for (const [key, value] of Object.entries(patch)) {
        if (value === null) next.delete(key)
        else next.set(key, value)
      }
      setSearchParams(next, { replace: true })
    },
    [searchParams, setSearchParams],
  )

  const range = useMemo(() => teamPeriodRange(period), [period])

  const [summary, setSummary] = useState<TeamShiftsSummaryData | null>(null)
  const [shifts, setShifts] = useState<TeamShiftRow[]>([])
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [isLoading, setIsLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const requestIdRef = useRef(0)

  const load = useCallback(
    async (nextPage: number) => {
      const requestId = requestIdRef.current + 1
      requestIdRef.current = requestId
      setIsLoading(true)
      try {
        const [summaryData, shiftsData] = await Promise.all([
          nextPage === 1 ? getTeamShiftsSummary(range) : Promise.resolve(null),
          getTeamShifts({ ...range, courierId, page: nextPage, limit: PAGE_SIZE }),
        ])
        if (requestIdRef.current !== requestId) return
        if (summaryData) setSummary(summaryData)
        setShifts((current) => (nextPage === 1 ? shiftsData.shifts : current.concat(shiftsData.shifts)))
        setPage(shiftsData.page)
        setTotalPages(shiftsData.totalPages)
        setErrorMessage(null)
      } catch (error) {
        if (requestIdRef.current !== requestId) return
        setErrorMessage(mapError(error))
      } finally {
        if (requestIdRef.current === requestId) setIsLoading(false)
      }
    },
    [courierId, range],
  )

  useEffect(() => {
    if (hasAccess) {
      void load(1)
    }
  }, [hasAccess, load])

  const selectedCourier = useMemo(
    () => (courierId ? summary?.couriers.find((row) => row.courier.courierId === courierId) ?? null : null),
    [courierId, summary],
  )

  if (hasAccess === false) {
    return (
      <div className="screen">
        <div className="empty-state">
          <h2 className="empty-state__title">Нет доступа</h2>
          <p className="empty-state__text">Расчёт по сменам курьеров доступен только по специальному разрешению.</p>
          <Button className="touch-action secondary-action" onClick={() => navigate('/shifts')}>
            К сменам
          </Button>
        </div>
      </div>
    )
  }

  const totals = summary?.totals
  const offset = totals ? describeShiftOffset(totals) : null

  return (
    <div className="screen">
      <section className="screen-hero screen-hero--compact">
        <span className="label">Расчёт</span>
        <h1 className="page-title">Смены курьеров</h1>
        <p className="page-sub">
          Суммы закреплены документами смен. По идущим сменам — в карточке смены, предварительно.
        </p>
        <div className="action-pair" style={{ marginTop: 8 }}>
          <Button
            className="touch-action secondary-action"
            icon={<ReloadOutlined />}
            loading={isLoading}
            onClick={() => void load(1)}
          >
            Обновить
          </Button>
          <Button className="touch-action secondary-action" icon={<ArrowLeftOutlined />} onClick={() => navigate('/shifts')}>
            Мои смены
          </Button>
        </div>
      </section>

      <div className="u-tabs" role="tablist" aria-label="Период">
        {TEAM_PERIODS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={period === item.key}
            className="u-tab"
            onClick={() => updateParams({ period: item.key })}
          >
            {item.label}
          </button>
        ))}
      </div>

      {errorMessage ? (
        <div className="plate plate--bad" role="alert">
          <span className="plate__title">Не удалось обновить</span>
          <span className="plate__text">{errorMessage}</span>
        </div>
      ) : null}

      <section className="metric-grid" aria-label="Итоги за период" aria-busy={isLoading}>
        <div className="metric">
          <span className="metric__label">К выплате</span>
          <span className="metric__value num">{formatTenge(totals?.payoutTotal ?? 0, '0 ₸')}</span>
        </div>
        <div className="metric">
          <span className="metric__label">Наличные</span>
          <span className="metric__value num">{formatTenge(totals?.cashAmount ?? 0, '0 ₸')}</span>
        </div>
        <div className="metric">
          <span className="metric__label">Смен</span>
          <span className="metric__value num">{totals?.shiftsCount ?? 0}</span>
        </div>
        <div className="metric">
          <span className="metric__label">Курьеров</span>
          <span className="metric__value num">{summary?.couriers.length ?? 0}</span>
        </div>
        {offset && (totals?.courierToDeposit || totals?.companyToPay) ? (
          <div className="metric metric--wide">
            <span className="metric__label">Итог по наличным</span>
            <span className={`metric__value num ${offset.tone}`.trim()}>{offset.text}</span>
          </div>
        ) : null}
      </section>

      <div className="u-tabs" role="tablist" aria-label="Вид">
        <button
          type="button"
          role="tab"
          aria-selected={view === 'couriers'}
          className="u-tab"
          onClick={() => updateParams({ view: null })}
        >
          Курьеры
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === 'shifts'}
          className="u-tab"
          onClick={() => updateParams({ view: 'shifts' })}
        >
          Смены
        </button>
      </div>

      {view === 'couriers' ? (
        <section className="flat-section">
          <div className="section-head">
            <span className="label">Курьеры</span>
            {isLoading ? <Spin size="small" /> : <span className="label">К выплате · итог</span>}
          </div>
          {summary?.couriers.length ? (
            <div className="delivery-list">
              {summary.couriers.map((row) => {
                const rowOffset = describeShiftOffset(row.totals)
                const details = [
                  `${row.shiftsCount} ${pluralize(row.shiftsCount, 'смена', 'смены', 'смен')}`,
                  formatWorked(row.workedMinutes),
                  `${row.totals.ordersCount} ${pluralize(row.totals.ordersCount, 'заказ', 'заказа', 'заказов')}`,
                  row.openShifts > 0 ? 'смена идёт' : null,
                  row.bonuses > 0 ? `бонусы ${formatTenge(row.bonuses)}` : null,
                  row.deductions > 0 ? `удержания ${formatTenge(row.deductions)}` : null,
                ]
                return (
                  <button
                    key={row.courier.courierId}
                    type="button"
                    className="delivery-row delivery-row--clickable delivery-row--nav"
                    onClick={() => updateParams({ view: 'shifts', courier: String(row.courier.courierId) })}
                  >
                    <span className="delivery-row__main">
                      <span className="delivery-row__title">{row.courier.name ?? `Курьер ${row.courier.courierId}`}</span>
                      <span className="delivery-row__sub num">{details.filter(Boolean).join(' · ')}</span>
                    </span>
                    <span className="delivery-row__side">
                      <span className="delivery-row__sum">{formatTenge(row.totals.payoutTotal, '0 ₸')}</span>
                      <span className={`delivery-row__fee ${rowOffset.tone || 'tone-muted'}`}>{rowOffset.text}</span>
                    </span>
                    <RightOutlined aria-hidden="true" className="tone-muted" />
                  </button>
                )
              })}
            </div>
          ) : isLoading ? null : (
            <div className="empty-state">
              <h2 className="empty-state__title">Смен за период нет</h2>
              <p className="empty-state__text">Выберите другой период.</p>
            </div>
          )}
        </section>
      ) : (
        <section className="flat-section">
          <div className="section-head">
            <span className="label">Смены</span>
            {isLoading ? <Spin size="small" /> : <span className="label">К выплате · состояние</span>}
          </div>
          {courierId ? (
            <Button
              block
              className="touch-action secondary-action"
              icon={<CloseOutlined />}
              onClick={() => updateParams({ courier: null })}
            >
              {selectedCourier?.courier.name ?? `Курьер ${courierId}`} — показать всех
            </Button>
          ) : null}
          {shifts.length ? (
            <div className="delivery-list">
              {shifts.map((shift) => {
                const stateInfo = describeSettlementState(shift.settlementState, shift.pendingOrdersCount)
                return (
                  <button
                    key={shift.shiftId}
                    type="button"
                    className="delivery-row delivery-row--clickable delivery-row--nav"
                    onClick={() => navigate(`/team/shifts/${shift.shiftId}`)}
                  >
                    <span className="delivery-row__time num">{formatLocalDateTime(shift.startedAt, '—').slice(0, 5)}</span>
                    <span className="delivery-row__main">
                      <span className="delivery-row__title">{shift.courier.name ?? `Курьер ${shift.courier.courierId}`}</span>
                      <span className="delivery-row__sub num">
                        {formatLocalTime(shift.startedAt, '—')}–{shift.endedAt ? formatLocalTime(shift.endedAt, '—') : 'сейчас'} ·{' '}
                        {formatWorked(shift.durationMinutes)}
                      </span>
                    </span>
                    <span className="delivery-row__side">
                      <span className="delivery-row__sum">
                        {shift.totals ? formatTenge(shift.totals.payoutTotal, '0 ₸') : '—'}
                      </span>
                      <span className={`delivery-row__fee ${stateInfo.tone || 'tone-muted'}`}>{stateInfo.text}</span>
                    </span>
                    <RightOutlined aria-hidden="true" className="tone-muted" />
                  </button>
                )
              })}
            </div>
          ) : isLoading ? null : (
            <div className="empty-state">
              <h2 className="empty-state__title">Смен нет</h2>
              <p className="empty-state__text">За выбранный период смен не найдено.</p>
            </div>
          )}
          {page < totalPages ? (
            <Button block className="touch-action secondary-action" loading={isLoading} onClick={() => void load(page + 1)}>
              Показать ещё
            </Button>
          ) : null}
        </section>
      )}
    </div>
  )
}
