import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { safePersistStorage } from '../utils/persistStorage'
import type { ThemeMode } from '../theme/tokens'
import { getTelegramWebApp } from '../utils/telegram'

export type { ThemeMode }

interface ThemeState {
  /** Явный выбор курьера; null — следуем Telegram (в Mini App) или системе. */
  preference: ThemeMode | null
  /** Тема Telegram / системы на текущий момент. */
  systemTheme: ThemeMode
  /** Итоговая тема: preference ?? systemTheme. */
  theme: ThemeMode
  setPreference: (mode: ThemeMode | null) => void
  toggleTheme: () => void
  setSystemTheme: (mode: ThemeMode) => void
}

export function detectSystemTheme(): ThemeMode {
  try {
    // Вне Telegram telegram-web-app.js всё равно отдаёт colorScheme 'light',
    // поэтому доверяем ему только внутри Mini App (есть initData).
    const webApp = getTelegramWebApp()
    const scheme = webApp?.initData ? webApp.colorScheme : undefined
    if (scheme === 'light' || scheme === 'dark') {
      return scheme
    }
  } catch {
    // Telegram bridge may be unavailable.
  }

  try {
    if (window.matchMedia?.('(prefers-color-scheme: light)').matches) {
      return 'light'
    }
  } catch {
    // Old WebViews without matchMedia.
  }

  return 'dark'
}

const initialSystemTheme = detectSystemTheme()

export const useThemeStore = create<ThemeState>()(
  persist(
    (set, get) => ({
      preference: null,
      systemTheme: initialSystemTheme,
      theme: initialSystemTheme,
      setPreference: (preference) => {
        set({ preference, theme: preference ?? get().systemTheme })
      },
      toggleTheme: () => {
        const next: ThemeMode = get().theme === 'light' ? 'dark' : 'light'
        set({ preference: next, theme: next })
      },
      setSystemTheme: (systemTheme) => {
        set({ systemTheme, theme: get().preference ?? systemTheme })
      },
    }),
    {
      name: 'naliv-carry-theme',
      storage: safePersistStorage,
      version: 1,
      // v0 хранил { theme: 'dark' } по умолчанию, хотя переключателя в интерфейсе не было —
      // считаем, что курьер тему не выбирал.
      migrate: () => ({ preference: null }) as unknown as ThemeState,
      partialize: (state) => ({ preference: state.preference }),
      merge: (persisted, current) => {
        const preference = (persisted as { preference?: ThemeMode | null } | undefined)?.preference
        const normalized = preference === 'light' || preference === 'dark' ? preference : null
        return { ...current, preference: normalized, theme: normalized ?? current.systemTheme }
      },
    },
  ),
)
