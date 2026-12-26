/**
 * Палитра темы для JS-потребителей (antd ConfigProvider, цвет шапки Telegram, meta theme-color).
 * Значения должны совпадать с CSS-переменными в src/index.css — там единственный источник
 * для стилей страниц; здесь только то, что нельзя передать через var(--…).
 */
export type ThemeMode = 'dark' | 'light'

export interface ThemePalette {
  bg: string
  surface1: string
  surface2: string
  surface3: string
  line: string
  control: string
  fg: string
  fg2: string
  accent: string
  onAccent: string
  accentText: string
  accentBg: string
  warn: string
  warnBg: string
  ok: string
  okBg: string
  bad: string
  badBg: string
  scrim: string
}

export const palettes: Record<ThemeMode, ThemePalette> = {
  dark: {
    bg: '#141314',
    surface1: '#1c1b1c',
    surface2: '#232123',
    surface3: '#2c2a2c',
    line: '#3a3836',
    control: '#6e6a65',
    fg: '#f2efe8',
    fg2: '#a8a6a0',
    accent: '#ff3d00',
    onAccent: '#141314',
    accentText: '#ff6a3d',
    accentBg: '#2e1508',
    warn: '#e8b25c',
    warnBg: '#2b2214',
    ok: '#9cc597',
    okBg: '#18241a',
    bad: '#e88a6c',
    badBg: '#2d1a15',
    scrim: 'rgba(0, 0, 0, 0.62)',
  },
  light: {
    bg: '#f6f4ef',
    surface1: '#ffffff',
    surface2: '#efece5',
    surface3: '#e6e2d9',
    line: '#d9d5cc',
    control: '#8a857c',
    fg: '#1a1918',
    fg2: '#5f5b55',
    accent: '#ff3d00',
    onAccent: '#141314',
    accentText: '#a82c00',
    accentBg: '#ffe3d6',
    warn: '#7a4b00',
    warnBg: '#f6e7c8',
    ok: '#2f6b34',
    okBg: '#e3efdf',
    bad: '#9b3414',
    badBg: '#f7e0d8',
    scrim: 'rgba(26, 25, 24, 0.45)',
  },
}

export const FONT_UI = 'Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
export const FONT_DISPLAY = '"EB Garamond", Georgia, "Times New Roman", serif'
