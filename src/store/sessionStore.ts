import { create } from 'zustand'

/** Состояние SSE-подключения к GET /courier/events. */
export type RealtimeState = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'unavailable'

/** Состояние фонового отслеживания геопозиции (пока приложение открыто). */
export type LocationTrackingState = 'off' | 'active' | 'paused' | 'denied' | 'unsupported'

interface SessionState {
  isOnline: boolean
  lastSyncAt: string | null
  deviceInfo: string
  realtimeState: RealtimeState
  locationTrackingState: LocationTrackingState
  /** Пользователь запретил геолокацию — автоматическая отправка остановлена до ручной отправки на карте. */
  isGeoPermissionDenied: boolean
  lastLocationSentAt: string | null
  setOnline: (isOnline: boolean) => void
  setLastSyncAt: (value: string) => void
  hydrateDeviceInfo: () => void
  setRealtimeState: (value: RealtimeState) => void
  setLocationTrackingState: (value: LocationTrackingState) => void
  setGeoPermissionDenied: (value: boolean) => void
  setLastLocationSentAt: (value: string) => void
}

export const useSessionStore = create<SessionState>((set) => ({
  isOnline: navigator.onLine,
  lastSyncAt: null,
  deviceInfo: 'Unknown device',
  realtimeState: 'idle',
  locationTrackingState: 'off',
  isGeoPermissionDenied: false,
  lastLocationSentAt: null,
  setOnline: (isOnline) => set({ isOnline }),
  setLastSyncAt: (value) => set({ lastSyncAt: value }),
  hydrateDeviceInfo: () => {
    const userAgent = navigator.userAgent
    const platform = navigator.platform
    set({ deviceInfo: `${platform} • ${userAgent}` })
  },
  setRealtimeState: (realtimeState) => set({ realtimeState }),
  setLocationTrackingState: (locationTrackingState) => set({ locationTrackingState }),
  setGeoPermissionDenied: (isGeoPermissionDenied) => set({ isGeoPermissionDenied }),
  setLastLocationSentAt: (lastLocationSentAt) => set({ lastLocationSentAt }),
}))
