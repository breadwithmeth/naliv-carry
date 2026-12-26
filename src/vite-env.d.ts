/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface TelegramWebApp {
  initData?: string
  isExpanded?: boolean
  viewportHeight?: number
  viewportStableHeight?: number
  ready: () => void
  expand: () => void
  disableVerticalSwipes?: () => void
  isVersionAtLeast?: (version: string) => boolean
  colorScheme?: 'light' | 'dark'
  onEvent?: (eventType: 'viewportChanged' | 'themeChanged', callback: () => void) => void
  offEvent?: (eventType: 'viewportChanged' | 'themeChanged', callback: () => void) => void
  setHeaderColor?: (color: string) => void
  setBackgroundColor?: (color: string) => void
  setBottomBarColor?: (color: string) => void
  openLink?: (url: string) => void
  BackButton?: {
    isVisible?: boolean
    show?: () => void
    hide?: () => void
    onClick?: (callback: () => void) => void
    offClick?: (callback: () => void) => void
  }
}

interface Window {
  Telegram?: {
    WebApp?: TelegramWebApp
  }
}
