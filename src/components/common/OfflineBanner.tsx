import { WarningOutlined } from '@ant-design/icons'
import { useEffect, useState } from 'react'
import { useSessionStore } from '../../store/sessionStore'
import { getQueue, OFFLINE_QUEUE_CHANGED_EVENT } from '../../utils/offlineQueue'

function pluralizeActions(count: number): string {
  const mod10 = count % 10
  const mod100 = count % 100

  if (mod10 === 1 && mod100 !== 11) {
    return `${count} действие ждёт отправки`
  }

  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return `${count} действия ждут отправки`
  }

  return `${count} действий ждут отправки`
}

function readQueueSize(): number {
  try {
    return getQueue().length
  } catch {
    return 0
  }
}

export function OfflineBanner() {
  const isOnline = useSessionStore((state) => state.isOnline)
  const [queueSize, setQueueSize] = useState(readQueueSize)

  useEffect(() => {
    if (isOnline) {
      return
    }

    const refresh = () => setQueueSize(readQueueSize())
    refresh()

    window.addEventListener(OFFLINE_QUEUE_CHANGED_EVENT, refresh)
    // Синхронизация очищает очередь без события — перечитываем периодически.
    const intervalId = window.setInterval(refresh, 5_000)

    return () => {
      window.removeEventListener(OFFLINE_QUEUE_CHANGED_EVENT, refresh)
      window.clearInterval(intervalId)
    }
  }, [isOnline])

  if (isOnline) {
    return null
  }

  return (
    <div className="offline-banner" role="status">
      <WarningOutlined aria-hidden="true" />
      <span className="num">
        {queueSize > 0
          ? `Нет сети · ${pluralizeActions(queueSize)}`
          : 'Нет сети · изменения отправятся, когда связь вернётся'}
      </span>
    </div>
  )
}
