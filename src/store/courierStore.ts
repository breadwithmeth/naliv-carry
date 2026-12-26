import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { safePersistStorage } from '../utils/persistStorage'
import {
  getCities,
  getCourierLocation,
  getCourierProfile,
  getCourierProfileInfo,
  saveCourierLocation,
  updateCourierProfile,
} from '../api/courierApi'
import type {
  City,
  CourierEmployee,
  CourierLocation,
  CourierProfileInfo,
  CourierProfileUpdatePayload,
} from '../types/models'

interface CourierState {
  profile: CourierEmployee | null
  profileInfo: CourierProfileInfo | null
  cities: City[]
  location: CourierLocation | null
  selectedCityId: number | null
  isLoadingProfile: boolean
  isLoadingProfileInfo: boolean
  isSavingProfile: boolean
  isLoadingLocation: boolean
  loadProfile: () => Promise<void>
  loadProfileInfo: () => Promise<void>
  updateProfile: (payload: CourierProfileUpdatePayload) => Promise<void>
  loadCities: () => Promise<void>
  loadLocation: () => Promise<void>
  saveLocation: (lat: number, lon: number) => Promise<void>
  setSelectedCityId: (cityId: number) => void
}

export const useCourierStore = create<CourierState>()(
  persist(
    (set, get) => ({
      profile: null,
      profileInfo: null,
      cities: [],
      location: null,
      selectedCityId: null,
      isLoadingProfile: false,
      isLoadingProfileInfo: false,
      isSavingProfile: false,
      isLoadingLocation: false,
      setSelectedCityId: (cityId: number) => set({ selectedCityId: cityId }),
      loadProfile: async () => {
        set({ isLoadingProfile: true })
        try {
          const data = await getCourierProfile()
          set({ profile: data.employee })
        } finally {
          set({ isLoadingProfile: false })
        }
      },
      loadProfileInfo: async () => {
        set({ isLoadingProfileInfo: true })
        try {
          const profileInfo = await getCourierProfileInfo()
          set({ profileInfo })
        } finally {
          set({ isLoadingProfileInfo: false })
        }
      },
      updateProfile: async (payload) => {
        set({ isSavingProfile: true })
        try {
          const profileInfo = await updateCourierProfile(payload)
          set({ profileInfo })
        } finally {
          set({ isSavingProfile: false })
        }
      },
      loadCities: async () => {
        const data = await getCities()
        const selectedCityId = get().selectedCityId
        const fallbackCityId = data.cities.length ? data.cities[0].city_id : null
        const exists = selectedCityId ? data.cities.some((city) => city.city_id === selectedCityId) : false

        set({
          cities: data.cities,
          selectedCityId: exists ? selectedCityId : fallbackCityId,
        })
      },
      loadLocation: async () => {
        set({ isLoadingLocation: true })
        try {
          const data = await getCourierLocation()
          set({ location: data.location })
        } finally {
          set({ isLoadingLocation: false })
        }
      },
      saveLocation: async (lat: number, lon: number) => {
        const data = await saveCourierLocation({ lat, lon })
        set({ location: data.location })
      },
    }),
    {
      name: 'naliv-carry-courier',
      storage: safePersistStorage,
      partialize: (state) => ({
        selectedCityId: state.selectedCityId,
      }),
    },
  ),
)

/**
 * Город курьера для GET /courier/orders/available?city= и GET /courier/events?city=.
 * Приоритет — город из профиля (/courier/profile), затем выбранный/первый из /courier/cities
 * (selectedCityId — так город передавался в список доступных заказов раньше).
 */
export function selectCourierCityId(state: Pick<CourierState, 'profileInfo' | 'selectedCityId'>): number | null {
  const profileCityId = state.profileInfo?.city?.city_id
  if (typeof profileCityId === 'number' && profileCityId > 0) {
    return profileCityId
  }
  return state.selectedCityId && state.selectedCityId > 0 ? state.selectedCityId : null
}
