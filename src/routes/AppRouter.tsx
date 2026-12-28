import { Suspense, lazy } from 'react'
import { Navigate, Route, BrowserRouter, HashRouter, Routes, useLocation } from 'react-router-dom'
import { Spin } from 'antd'
import { CourierLayout } from '../components/layout/CourierLayout'
import { useBootstrapSession } from '../hooks/useBootstrapSession'
import { useCourierLocationTracking } from '../hooks/useCourierLocationTracking'
import { useCourierRealtime } from '../hooks/useCourierRealtime'
import { useOnlineStatus } from '../hooks/useOnlineStatus'
import { useSyncQueue } from '../hooks/useSyncQueue'
import { useTelegramBackButton } from '../hooks/useTelegramMiniApp'
import { useAuthStore } from '../store/authStore'
import { ProtectedRoute } from './ProtectedRoute'

const CallHandlerPage = lazy(() => import('../pages/CallHandlerPage').then((m) => ({ default: m.CallHandlerPage })))
const DashboardPage = lazy(() => import('../pages/DashboardPage').then((m) => ({ default: m.DashboardPage })))
const LoginPage = lazy(() => import('../pages/LoginPage').then((m) => ({ default: m.LoginPage })))
const MapPage = lazy(() => import('../pages/MapPage').then((m) => ({ default: m.MapPage })))
const OrderDetailsPage = lazy(() => import('../pages/OrderDetailsPage').then((m) => ({ default: m.OrderDetailsPage })))
const OrdersPage = lazy(() => import('../pages/OrdersPage').then((m) => ({ default: m.OrdersPage })))
const ProfilePage = lazy(() => import('../pages/ProfilePage').then((m) => ({ default: m.ProfilePage })))
const ShiftPaymentStatsPage = lazy(() =>
  import('../pages/ShiftPaymentStatsPage').then((m) => ({ default: m.ShiftPaymentStatsPage })),
)
const ShiftDocumentPage = lazy(() =>
  import('../pages/ShiftDocumentPage').then((m) => ({ default: m.ShiftDocumentPage })),
)
const ShiftDocumentsPage = lazy(() =>
  import('../pages/ShiftDocumentsPage').then((m) => ({ default: m.ShiftDocumentsPage })),
)
const ShiftsPage = lazy(() => import('../pages/ShiftsPage').then((m) => ({ default: m.ShiftsPage })))
const TeamShiftsPage = lazy(() => import('../pages/TeamShiftsPage').then((m) => ({ default: m.TeamShiftsPage })))
const TeamShiftPage = lazy(() => import('../pages/TeamShiftPage').then((m) => ({ default: m.TeamShiftPage })))

function RouteFallback() {
  return (
    <div style={{ minHeight: '50vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <Spin size="large" />
    </div>
  )
}

function TelegramBackButtonSync() {
  const { pathname } = useLocation()
  useTelegramBackButton(pathname)
  return null
}

/**
 * Фоновые сервисы авторизованного курьера: SSE/поллинг заказов и отслеживание геопозиции.
 * Рендерится только при isAuthenticated — выход из аккаунта размонтирует компонент,
 * что закрывает SSE-поток и снимает watchPosition.
 */
function CourierBackgroundServices() {
  useCourierRealtime()
  useCourierLocationTracking()
  return null
}

export function AppRouter() {
  useBootstrapSession()
  useOnlineStatus()
  useSyncQueue()
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)

  const Router = String(import.meta.env.VITE_ROUTER_MODE ?? 'browser') === 'hash' ? HashRouter : BrowserRouter

  return (
    <Router>
      <TelegramBackButtonSync />
      {isAuthenticated ? <CourierBackgroundServices /> : null}
      <Suspense fallback={<RouteFallback />}>
        <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/call/:phoneNumber" element={<CallHandlerPage />} />

        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <CourierLayout>
                <DashboardPage />
              </CourierLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/orders"
          element={
            <ProtectedRoute>
              <CourierLayout>
                <OrdersPage />
              </CourierLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/orders/:orderId"
          element={
            <ProtectedRoute>
              <CourierLayout>
                <OrderDetailsPage />
              </CourierLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/map"
          element={
            <ProtectedRoute>
              <CourierLayout>
                <MapPage />
              </CourierLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/shifts"
          element={
            <ProtectedRoute>
              <CourierLayout>
                <ShiftsPage />
              </CourierLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/shifts/payment-report"
          element={
            <ProtectedRoute>
              <CourierLayout>
                <ShiftPaymentStatsPage />
              </CourierLayout>
            </ProtectedRoute>
          }
        />
        <Route path="/shifts/payment-stats" element={<Navigate to="/shifts/payment-report" replace />} />
        <Route
          path="/shifts/documents"
          element={
            <ProtectedRoute>
              <CourierLayout>
                <ShiftDocumentsPage />
              </CourierLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/shifts/documents/:documentId"
          element={
            <ProtectedRoute>
              <CourierLayout>
                <ShiftDocumentPage />
              </CourierLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/team/shifts"
          element={
            <ProtectedRoute>
              <CourierLayout>
                <TeamShiftsPage />
              </CourierLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/team/shifts/:shiftId"
          element={
            <ProtectedRoute>
              <CourierLayout>
                <TeamShiftPage />
              </CourierLayout>
            </ProtectedRoute>
          }
        />
        <Route
          path="/profile"
          element={
            <ProtectedRoute>
              <CourierLayout>
                <ProfilePage />
              </CourierLayout>
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </Suspense>
    </Router>
  )
}
