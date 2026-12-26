import { createJSONStorage } from 'zustand/middleware'
import { safeGetItem, safeRemoveItem, safeSetItem } from './safeStorage'

/**
 * Хранилище для zustand persist, которое никогда не бросает исключений.
 * В Telegram на iOS квота localStorage очень маленькая: обычный
 * localStorage.setItem падает с QuotaExceededError прямо внутри set(),
 * и ошибка всплывает в интерфейс («The quota has been exceeded»).
 */
export const safePersistStorage = createJSONStorage(() => ({
  getItem: (name: string) => safeGetItem(name),
  setItem: (name: string, value: string) => {
    safeSetItem(name, value, { evict: false })
  },
  removeItem: (name: string) => safeRemoveItem(name),
}))
