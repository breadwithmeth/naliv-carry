import type { DeliveryStatus } from '../../types/models'

type Tone = 'neutral' | 'accent' | 'ok' | 'bad' | 'warn'

const statusConfig: Record<DeliveryStatus, { label: string; tone: Tone }> = {
  pending: { label: 'Ждёт курьера', tone: 'neutral' },
  on_the_way: { label: 'Везёте', tone: 'accent' },
  delivered: { label: 'Выдан', tone: 'ok' },
  failed: { label: 'Проблема', tone: 'bad' },
  canceled_under_21: { label: 'Нет 21 года', tone: 'bad' },
  canceled_client_rejected: { label: 'Отказ клиента', tone: 'bad' },
}

interface Props {
  status: DeliveryStatus
}

export function StatusTag({ status }: Props) {
  const config = statusConfig[status] ?? { label: 'Статус неизвестен', tone: 'neutral' as Tone }
  const toneClass = config.tone === 'neutral' ? '' : ` pill--${config.tone}`
  return <span className={`pill status-tag status-tag--${status}${toneClass}`}>{config.label}</span>
}

interface PillProps {
  tone?: Tone
  children: string
}

export function Pill({ tone = 'neutral', children }: PillProps) {
  return <span className={tone === 'neutral' ? 'pill' : `pill pill--${tone}`}>{children}</span>
}
