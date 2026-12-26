import { ConfigProvider, App as AntdApp, theme, type ThemeConfig } from 'antd'
import { StyleProvider, legacyLogicalPropertiesTransformer } from '@ant-design/cssinjs'
import { useEffect, useMemo } from 'react'
import { AppErrorBoundary } from './components/common/AppErrorBoundary'
import { applyThemeChrome, useSystemThemeSync, useTelegramMiniApp } from './hooks/useTelegramMiniApp'
import { useBootstrapSession } from './hooks/useBootstrapSession'
import { AppRouter } from './routes/AppRouter'
import { useThemeStore } from './store/themeStore'
import { useAuthStore } from './store/authStore'
import { FONT_UI, palettes, type ThemeMode } from './theme/tokens'

/**
 * antd 5 оборачивает свои стили в :where() (Chrome 88+, iOS 14+) и пишет логические свойства
 * (margin-inline и т. п., Chrome 87+, iOS 14.5+). В старых WebView такие правила отбрасываются,
 * и кнопки, поля и окна остаются без стилей. Совместимый режим включаем только там, где это нужно:
 * на новых устройствах приоритет стилей antd остаётся прежним и наши переопределения работают как раньше.
 */
const supportsWhereSelector = (() => {
  try {
    document.querySelector(':where(html)')
    return true
  } catch {
    return false
  }
})()

const supportsLogicalProperties = (() => {
  try {
    return typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('margin-inline-start', '1px')
  } catch {
    return false
  }
})()

const antdLegacyTransformers = supportsLogicalProperties ? [] : [legacyLogicalPropertiesTransformer]

function buildAntdTheme(mode: ThemeMode): ThemeConfig {
  const c = palettes[mode]

  return {
    algorithm: mode === 'dark' ? theme.darkAlgorithm : theme.defaultAlgorithm,
    token: {
      colorBgBase: c.bg,
      colorTextBase: c.fg,
      colorPrimary: c.accent,
      colorInfo: c.fg2,
      colorLink: c.accentText,
      colorSuccess: c.ok,
      colorWarning: c.warn,
      colorError: c.bad,
      colorSuccessBg: c.okBg,
      colorSuccessBorder: c.okBg,
      colorWarningBg: c.warnBg,
      colorWarningBorder: c.warnBg,
      colorErrorBg: c.badBg,
      colorErrorBorder: c.badBg,
      colorInfoBg: c.surface2,
      colorInfoBorder: c.surface2,
      colorBorder: c.control,
      colorBorderSecondary: c.line,
      colorSplit: c.line,
      colorBgLayout: c.bg,
      colorBgContainer: c.surface1,
      colorBgElevated: c.surface1,
      colorBgMask: c.scrim,
      colorFillAlter: c.surface2,
      colorText: c.fg,
      colorTextSecondary: c.fg2,
      colorTextTertiary: c.fg2,
      colorTextDescription: c.fg2,
      colorTextPlaceholder: c.fg2,
      borderRadius: 8,
      borderRadiusLG: 8,
      borderRadiusSM: 4,
      borderRadiusXS: 4,
      controlHeight: 48,
      controlHeightLG: 56,
      controlHeightSM: 36,
      fontFamily: FONT_UI,
      fontSize: 16,
      lineHeight: 1.4,
      boxShadow: 'none',
      boxShadowSecondary: 'none',
    },
    components: {
      Button: {
        fontWeight: 600,
        primaryColor: c.onAccent,
        primaryShadow: 'none',
        defaultShadow: 'none',
        dangerShadow: 'none',
        defaultBg: 'transparent',
        defaultColor: c.fg,
        defaultBorderColor: c.control,
      },
      Layout: {
        headerBg: c.bg,
        bodyBg: c.bg,
        headerHeight: 52,
        headerPadding: '0 16px',
      },
      Card: {
        colorBgContainer: c.surface1,
      },
      Modal: {
        contentBg: c.surface1,
        headerBg: c.surface1,
        footerBg: c.surface1,
      },
      Drawer: {
        colorBgElevated: c.surface1,
      },
      Input: {
        controlHeight: 48,
      },
      Select: {
        controlHeight: 48,
      },
      Table: {
        headerBg: 'transparent',
        headerColor: c.fg2,
        rowHoverBg: c.surface2,
        borderColor: c.line,
        colorBgContainer: 'transparent',
        rowExpandedBg: c.surface1,
      },
      Message: {
        contentBg: c.surface3,
      },
    },
  }
}

function App() {
  const currentTheme = useThemeStore((state) => state.theme)
  const loginByUrlToken = useAuthStore((state) => state.loginByUrlToken)
  const antdTheme = useMemo(() => buildAntdTheme(currentTheme), [currentTheme])

  useTelegramMiniApp()
  useSystemThemeSync()
  useBootstrapSession()

  useEffect(() => {
    document.documentElement.dataset.theme = currentTheme
    document.documentElement.style.colorScheme = currentTheme
    applyThemeChrome(currentTheme)
  }, [currentTheme])

  // Handle magic-link / legacy token from URL on initial load
  useEffect(() => {
    loginByUrlToken().catch(() => {
      // Error is handled in the store
    })
  }, [loginByUrlToken])

  return (
    <StyleProvider hashPriority={supportsWhereSelector ? 'low' : 'high'} transformers={antdLegacyTransformers}>
      <ConfigProvider theme={antdTheme}>
        <AntdApp>
          <AppErrorBoundary>
            <AppRouter />
          </AppErrorBoundary>
        </AntdApp>
      </ConfigProvider>
    </StyleProvider>
  )
}

export default App
