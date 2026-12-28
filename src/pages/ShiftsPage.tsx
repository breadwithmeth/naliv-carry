import { Button, Spin, message } from 'antd'
import { FileTextOutlined, RightOutlined, TeamOutlined } from '@ant-design/icons'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { SHIFT_SETTLEMENTS_PERMISSION } from '../api/teamShiftsApi'
import { useCloseShiftFlow } from '../hooks/useCloseShiftFlow'
import { useCourierPermission } from '../hooks/useCourierPermission'
import { useSnackbar } from '../hooks/useSnackbar'
import { useShiftsStore } from '../store/shiftsStore'
import type { CourierShift } from '../types/models'
import { formatLocalDateTime, formatLocalTime, getDateTimeMs } from '../utils/dateTime'
import { formatTenge } from '../utils/format'

type ShiftPeriod = 'today' | 'week' | 'month' | 'all'

const PERIODS: Array<{ key: ShiftPeriod; label: string }> = [
  { key: 'today', label: 'Сегодня' },
  { key: 'week', label: 'Неделя' },
  { key: 'month', label: 'Месяц' },
  { key: 'all', label: 'Все' },
]

function getPeriodStartMs(period: ShiftPeriod, now = new Date()): number {
  if (period === 'all') {
    return 0
  }

  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate())

  if (period === 'week') {
    // Неделя с понедельника.
    const weekday = (start.getDay() + 6) % 7
    start.setDate(start.getDate() - weekday)
  }

  if (period === 'month') {
    start.setDate(1)
  }

  return start.getTime()
}

function isShiftInPeriod(shift: CourierShift, periodStartMs: number): boolean {
  if (shift.status === 'ACTIVE') {
    return true
  }

  const startedMs = getDateTimeMs(shift.startedAt) ?? 0
  const endedMs = getDateTimeMs(shift.endedAt) ?? startedMs
  return Math.max(startedMs, endedMs) >= periodStartMs
}

export function ShiftsPage() {
  const navigate = useNavigate()
  const canSeeTeamShifts = useCourierPermission(SHIFT_SETTLEMENTS_PERMISSION) === true
  const shifts = useShiftsStore((state) => state.shifts)
  const activeShift = useShiftsStore((state) => state.activeShift)
  const shiftSummaries = useShiftsStore((state) => state.summaries)
  const isShiftLoading = useShiftsStore((state) => state.isLoading)
  const isCalculating = useShiftsStore((state) => state.isCalculating)
  const shiftsError = useShiftsStore((state) => state.errorMessage)
  const openShift = useShiftsStore((state) => state.openShift)
  const loadShifts = useShiftsStore((state) => state.loadShifts)
  const calculateShiftDeliveries = useShiftsStore((state) => state.calculateShiftDeliveries)
  const { showError } = useSnackbar()
  const { requestCloseShift, isChecking: isCheckingOrders } = useCloseShiftFlow()
  const [period, setPeriod] = useState<ShiftPeriod>('today')

  const periodShifts = useMemo(() => {
    const periodStartMs = getPeriodStartMs(period)
    return shifts.filter((shift) => isShiftInPeriod(shift, periodStartMs))
  }, [period, shifts])

  const totals = useMemo(() => {
    return periodShifts.reduce(
      (accumulator, shift) => {
        const summary = shiftSummaries[shift.id]
        accumulator.deliveries += summary?.deliveries ?? 0
        accumulator.earnings += summary?.earnings ?? 0
        return accumulator
      },
      { deliveries: 0, earnings: 0 },
    )
  }, [periodShifts, shiftSummaries])

  const includesActiveShift = periodShifts.some((shift) => shift.status === 'ACTIVE')
  const averageDelivery = totals.deliveries ? Math.round(totals.earnings / totals.deliveries) : 0

  useEffect(() => {
    loadShifts()
      .then(async () => {
        await calculateShiftDeliveries()
      })
      .catch((error) => {
        showError('Не удалось загрузить смены', { error })
      })
  }, [calculateShiftDeliveries, loadShifts, showError])

  // Бэкенд закрывает смену по лимиту длительности: в этот момент обновляем экран.
  const activeShiftExpiresAt = activeShift?.expiresAt ?? null
  useEffect(() => {
    const expiresMs = getDateTimeMs(activeShiftExpiresAt)
    if (expiresMs === null) {
      return undefined
    }

    const delayMs = Math.max(expiresMs - Date.now(), 0) + 5000
    const timer = window.setTimeout(() => {
      loadShifts()
        .then(() => calculateShiftDeliveries())
        .catch(() => undefined)
    }, delayMs)

    return () => window.clearTimeout(timer)
  }, [activeShiftExpiresAt, calculateShiftDeliveries, loadShifts])

  const handleOpenShift = async (): Promise<void> => {
    try {
      await openShift()
      message.success('Смена открыта')
    } catch (error) {
      showError(useShiftsStore.getState().errorMessage ?? 'Не удалось открыть смену', { error })
    }
  }


  const handleOpenShiftPaymentStats = (shiftId: string): void => {
    const searchParams = new URLSearchParams({ shiftId })

    navigate(`/shifts/payment-report?${searchParams.toString()}`)
  }

  const provisionalClass = includesActiveShift ? 'metric metric--provisional' : 'metric'

  return (
    <div className="screen">
      <section className="screen-hero screen-hero--compact">
        <h1 className="page-title">Смена</h1>
        <p className="page-sub num">
          {activeShift
            ? `${formatLocalDateTime(activeShift.startedAt)} · идёт сейчас${
                activeShift.expiresAt ? ` · закроется в ${formatLocalTime(activeShift.expiresAt)}` : ''
              }`
            : 'Смена закрыта — откройте её перед первой доставкой'}
        </p>
        <div className="hero-actions">
          {activeShift ? (
            <Button
              block
              className="touch-action danger-action"
              loading={isShiftLoading || isCheckingOrders}
              onClick={() => void requestCloseShift()}
            >
              Закрыть смену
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
              onClick={() => handleOpenShiftPaymentStats(activeShift.id)}
            >
              Оплата текущей смены
            </Button>
          ) : null}
          <Button
            block
            className="touch-action secondary-action"
            icon={<FileTextOutlined />}
            onClick={() => navigate('/shifts/documents')}
          >
            Документы смен
          </Button>
          {canSeeTeamShifts ? (
            <Button
              block
              className="touch-action secondary-action"
              icon={<TeamOutlined />}
              onClick={() => navigate('/team/shifts')}
            >
              Расчёт по курьерам
            </Button>
          ) : null}
        </div>
      </section>

      <div className="u-tabs" role="tablist" aria-label="Период">
        {PERIODS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={period === item.key}
            className="u-tab"
            onClick={() => setPeriod(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <section className="metric-grid" aria-label="Итоги за период" aria-busy={isCalculating}>
        <div className={provisionalClass}>
          <span className="metric__label">Заработок</span>
          <span className="metric__value num">{formatTenge(totals.earnings, '0 ₸')}</span>
          {includesActiveShift ? <span className="metric__note">смена ещё идёт</span> : null}
        </div>
        <div className={provisionalClass}>
          <span className="metric__label">Доставлено</span>
          <span className="metric__value num">{totals.deliveries}</span>
          {includesActiveShift ? <span className="metric__note">смена ещё идёт</span> : null}
        </div>
        <div className="metric">
          <span className="metric__label">За доставку</span>
          <span className="metric__value num">{averageDelivery ? formatTenge(averageDelivery) : '—'}</span>
        </div>
        <div className="metric">
          <span className="metric__label">Смен</span>
          <span className="metric__value num">{periodShifts.length}</span>
        </div>
      </section>

      {shiftsError ? (
        <div className="plate plate--bad" role="alert">
          <span className="plate__title">Не удалось обновить смены</span>
          <span className="plate__text">{shiftsError}</span>
        </div>
      ) : null}

      <section className="flat-section">
        <div className="section-head">
          <span className="label">Смены</span>
          {isCalculating ? <Spin size="small" /> : <span className="label">Доставки · заработок</span>}
        </div>

        {periodShifts.length ? (
          <div className="delivery-list">
            {periodShifts.map((shift) => {
              const summary = shiftSummaries[shift.id]
              return (
                <button
                  key={shift.id}
                  type="button"
                  className="delivery-row delivery-row--clickable delivery-row--nav"
                  onClick={() => handleOpenShiftPaymentStats(shift.id)}
                >
                  <span className="delivery-row__time">{formatLocalDateTime(shift.startedAt).slice(0, 5)}</span>
                  <span className="delivery-row__main">
                    <span className="delivery-row__title num">
                      {formatLocalTime(shift.startedAt)}–{shift.endedAt ? formatLocalTime(shift.endedAt) : 'сейчас'}
                    </span>
                    <span className={shift.status === 'ACTIVE' ? 'delivery-row__sub tone-ok' : 'delivery-row__sub'}>
                      {shift.status === 'ACTIVE' ? 'Идёт' : 'Закрыта'}
                    </span>
                  </span>
                  <span className="delivery-row__side">
                    <span className="delivery-row__sum">{summary?.deliveries ?? 0} дост.</span>
                    <span className="delivery-row__fee tone-ok">{formatTenge(summary?.earnings ?? 0)}</span>
                  </span>
                  <RightOutlined aria-hidden="true" className="tone-muted" />
                </button>
              )
            })}
          </div>
        ) : (
          <div className="empty-state">
            <h2 className="empty-state__title">{shifts.length ? 'За этот период смен нет' : 'Смен пока нет'}</h2>
            <p className="empty-state__text">Выберите другой период или откройте смену.</p>
          </div>
        )}
      </section>
    </div>
  )
}
