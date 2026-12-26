import { Drawer } from 'antd'
import type { ReactNode } from 'react'

interface Props {
  open: boolean
  title: string
  onClose: () => void
  /** Запрет закрытия свайпом/тапом по фону, пока идёт запрос. */
  locked?: boolean
  children: ReactNode
}

/** Нижний лист: ручка, заголовок антиквой, контент на surface-1. */
export function BottomSheet({ open, title, onClose, locked = false, children }: Props) {
  return (
    <Drawer
      open={open}
      placement="bottom"
      height="auto"
      title={null}
      closable={false}
      keyboard={!locked}
      maskClosable={!locked}
      onClose={onClose}
      rootClassName="sheet"
      destroyOnHidden
      styles={{ mask: { background: 'var(--app-scrim)' } }}
    >
      <div className="sheet__handle" aria-hidden="true" />
      <h2 className="sheet__title">{title}</h2>
      {children}
    </Drawer>
  )
}
