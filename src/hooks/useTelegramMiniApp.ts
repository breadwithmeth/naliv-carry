import { useEffect } from 'react'
import { useThemeStore, detectSystemTheme } from '../store/themeStore'
import { palettes, type ThemeMode } from '../theme/tokens'
import { getTelegramWebApp } from '../utils/telegram'

function applyTelegramViewport(webApp: TelegramWebApp): void {
  if (typeof webApp.viewportHeight === 'number' && webApp.viewportHeight > 0) {
    document.documentElement.style.setProperty('--tg-viewport-height', `${webApp.viewportHeight}px`)
  }

  if (typeof webApp.viewportStableHeight === 'number' && webApp.viewportStableHeight > 0) {
    document.documentElement.style.setProperty('--tg-viewport-stable-height', `${webApp.viewportStableHeight}px`)
  }
}

export function useTelegramMiniApp(): void {
  useEffect(() => {
    const webApp = getTelegramWebApp()

    if (!webApp) {
      return
    }

    document.documentElement.dataset.telegramMiniApp = 'true'

    const handleViewportChanged = () => {
      applyTelegramViewport(webApp)
    }

    try {
      webApp.ready?.()
      webApp.expand?.()
      applyTelegramViewport(webApp)

      if (!webApp.isVersionAtLeast || webApp.isVersionAtLeast('7.7')) {
        webApp.disableVerticalSwipes?.()
      }

      webApp.onEvent?.('viewportChanged', handleViewportChanged)
    } catch (error) {
      console.warn('Telegram Mini App initialization failed', error)
    }

    return () => {
      delete document.documentElement.dataset.telegramMiniApp

      try {
        webApp.offEvent?.('viewportChanged', handleViewportChanged)
      } catch {
        // Telegram clients may remove the bridge while the WebView is closing.
      }
    }
  }, [])
}

const NESTED_ROUTE_PATTERNS = [
  /^\/orders\/[^/]+$/,
  /^\/map$/,
  /^\/profile$/,
  /^\/shifts\/payment-report$/,
  /^\/shifts\/documents(\/[^/]+)?$/,
]

/** Show Telegram's in-app back button on nested routes; otherwise the swipe
 * gesture / hardware back closes the whole Mini App and it looks like a crash. */
export function useTelegramBackButton(pathname: string): void {
  useEffect(() => {
    const webApp = getTelegramWebApp()
    const backButton = webApp?.BackButton

    if (!backButton?.show || !backButton?.hide || !backButton?.onClick || !backButton?.offClick) {
      return
    }

    // BackButton появилась в Bot API 6.1; в 6.0 вызовы только сыплют предупреждениями.
    try {
      if (webApp?.isVersionAtLeast && !webApp.isVersionAtLeast('6.1')) {
        return
      }
    } catch {
      return
    }

    const isNestedRoute = NESTED_ROUTE_PATTERNS.some((pattern) => pattern.test(pathname))

    if (!isNestedRoute) {
      try {
        backButton.hide()
      } catch {
        // ignore
      }
      return
    }

    const handleBack = () => {
      window.history.back()
    }

    try {
      backButton.onClick(handleBack)
      backButton.show()
    } catch (error) {
      console.warn('Telegram BackButton show failed', error)
    }

    return () => {
      try {
        backButton.offClick?.(handleBack)
        backButton.hide?.()
      } catch {
        // ignore
      }
    }
  }, [pathname])
}

/** Цвета шапки/фона Telegram и meta theme-color под текущую тему приложения. */
export function applyThemeChrome(mode: ThemeMode): void {
  const color = palettes[mode].bg

  try {
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color)
  } catch {
    // ignore
  }

  const webApp = getTelegramWebApp()
  if (!webApp) {
    return
  }

  const atLeast = (version: string) => {
    try {
      return !webApp.isVersionAtLeast || webApp.isVersionAtLeast(version)
    } catch {
      return false
    }
  }

  // Каждый вызов отдельно: в старых клиентах один неподдержанный метод бросает исключение,
  // и остальные цвета не применялись бы.
  try {
    // Произвольный цвет шапки — с Bot API 6.9; в 6.1–6.8 принимаются только ключи темы.
    if (atLeast('6.9')) {
      webApp.setHeaderColor?.(color)
    } else if (atLeast('6.1')) {
      webApp.setHeaderColor?.('bg_color')
    }
  } catch {
    // ignore
  }
  try {
    if (atLeast('6.1')) {
      webApp.setBackgroundColor?.(color)
    }
  } catch {
    // ignore
  }
  try {
    if (atLeast('7.10')) {
      webApp.setBottomBarColor?.(palettes[mode].surface1)
    }
  } catch {
    // ignore
  }
}

/**
 * Следит за темой Telegram (themeChanged) и системы (prefers-color-scheme).
 * Если курьер выбрал тему сам, store её сохраняет и системные изменения не применяет.
 */
export function useSystemThemeSync(): void {
  const setSystemTheme = useThemeStore((state) => state.setSystemTheme)

  useEffect(() => {
    const sync = () => setSystemTheme(detectSystemTheme())
    sync()

    const webApp = getTelegramWebApp()
    let media: MediaQueryList | null = null

    try {
      webApp?.onEvent?.('themeChanged', sync)
    } catch {
      // ignore
    }

    try {
      media = window.matchMedia?.('(prefers-color-scheme: light)') ?? null
      if (media?.addEventListener) {
        media.addEventListener('change', sync)
      } else {
        media?.addListener?.(sync)
      }
    } catch {
      media = null
    }

    return () => {
      try {
        webApp?.offEvent?.('themeChanged', sync)
      } catch {
        // ignore
      }
      try {
        if (media?.removeEventListener) {
          media.removeEventListener('change', sync)
        } else {
          media?.removeListener?.(sync)
        }
      } catch {
        // ignore
      }
    }
  }, [setSystemTheme])
}
