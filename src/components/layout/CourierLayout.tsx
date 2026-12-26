import {
  DashboardOutlined,
  EnvironmentOutlined,
  FieldTimeOutlined,
  FileTextOutlined,
  FundProjectionScreenOutlined,
  MenuOutlined,
  OrderedListOutlined,
  UserOutlined,
} from '@ant-design/icons'
import { Button, Drawer, Layout } from 'antd'
import { useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { AppUpdatePrompt } from '../common/AppUpdatePrompt'
import { InstallPrompt } from '../common/InstallPrompt'
import { OfflineBanner } from '../common/OfflineBanner'

const { Header, Content } = Layout

/** Экраны с собственной нижней панелью действий — без нижней навигации. */
const ROUTES_WITHOUT_BOTTOM_NAV = [/^\/orders\/[^/]+$/]

interface Props {
  children: ReactNode
}

export function CourierLayout({ children }: Props) {
  const navigate = useNavigate()
  const location = useLocation()
  const [isMenuOpen, setIsMenuOpen] = useState(false)

  const primaryMenuItems = [
    { key: '/dashboard', label: 'Главная', icon: <DashboardOutlined /> },
    { key: '/orders', label: 'Заказы', icon: <OrderedListOutlined /> },
    { key: '/shifts', label: 'Смена', icon: <FieldTimeOutlined /> },
    { key: '/profile', label: 'Профиль', icon: <UserOutlined /> },
  ]
  const secondaryMenuItems = [
    { key: '/map', label: 'Карта точек', icon: <EnvironmentOutlined /> },
    { key: '/shifts/payment-report', label: 'Отчёт по оплатам', icon: <FundProjectionScreenOutlined /> },
    { key: '/shifts/documents', label: 'Документы смен', icon: <FileTextOutlined /> },
  ]

  const handleNavigate = (path: string): void => {
    navigate(path)
    setIsMenuOpen(false)
  }

  const isActiveItem = (path: string): boolean => {
    return location.pathname === path || location.pathname.startsWith(`${path}/`)
  }

  const isExactItem = (path: string): boolean => location.pathname === path

  const hideBottomNav = ROUTES_WITHOUT_BOTTOM_NAV.some((pattern) => pattern.test(location.pathname))

  return (
    <Layout className={hideBottomNav ? 'app-shell app-shell--no-nav' : 'app-shell'}>
      <Header className="app-header">
        <div className="app-brand">
          <span className="app-title">Naliv</span>
          <span className="app-brand__label">курьер</span>
        </div>
        <Button
          type="text"
          aria-label="Открыть меню"
          className="touch-action app-menu-button"
          icon={<MenuOutlined />}
          onClick={() => setIsMenuOpen(true)}
        />
      </Header>
      <OfflineBanner />
      <Content>
        <div className="page-container">
          <AppUpdatePrompt />
          <InstallPrompt />
          {children}
        </div>
      </Content>

      <Drawer
        title="Разделы"
        placement="right"
        onClose={() => setIsMenuOpen(false)}
        open={isMenuOpen}
        width="min(360px, 92vw)"
      >
        <nav aria-label="Все разделы">
          <div className="nav-drawer__group">
            <div className="nav-drawer__list">
              {primaryMenuItems.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={isActiveItem(item.key) ? 'nav-drawer__item nav-drawer__item--active' : 'nav-drawer__item'}
                  aria-current={isActiveItem(item.key) ? 'page' : undefined}
                  onClick={() => handleNavigate(item.key)}
                >
                  <span className="nav-drawer__icon">{item.icon}</span>
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="nav-drawer__group">
            <span className="label">Дополнительно</span>
            <div className="nav-drawer__list">
              {secondaryMenuItems.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className={isExactItem(item.key) ? 'nav-drawer__item nav-drawer__item--active' : 'nav-drawer__item'}
                  aria-current={isExactItem(item.key) ? 'page' : undefined}
                  onClick={() => handleNavigate(item.key)}
                >
                  <span className="nav-drawer__icon">{item.icon}</span>
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </nav>
      </Drawer>

      {hideBottomNav ? null : (
        <nav className="bottom-nav" aria-label="Основная навигация">
          {primaryMenuItems.map((item) => {
            const isActive = isActiveItem(item.key)
            return (
              <button
                key={item.key}
                type="button"
                className={isActive ? 'bottom-nav__item bottom-nav__item--active' : 'bottom-nav__item'}
                aria-current={isActive ? 'page' : undefined}
                onClick={() => handleNavigate(item.key)}
              >
                <span className="bottom-nav__icon" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="bottom-nav__label">{item.label}</span>
              </button>
            )
          })}
        </nav>
      )}
    </Layout>
  )
}
