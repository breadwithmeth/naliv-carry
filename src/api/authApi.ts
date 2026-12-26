import axios from 'axios'
import { apiClient } from './client'
import type {
  ApiResponse,
  CourierProfileData,
  TelegramCourier,
  CourierTelegramAccessData,
  CourierTelegramLoginData,
  CourierAccessRequestPayload,
} from '../types/models'
import { setCourierToken } from '../utils/tokenStorage'
import { getTelegramInitData } from '../utils/telegram'

function unwrapApiResponse<T>(response: ApiResponse<T>): T {
  if (!response.success) {
    throw new Error(response.error?.message || response.message || 'Ошибка запроса')
  }

  return response.data
}

export async function getCourierAccessStatus(): Promise<CourierTelegramAccessData> {
  const response = await apiClient.post<ApiResponse<CourierTelegramAccessData>>('/courier/auth/telegram/status', {
    initData: await getTelegramInitData(),
  })

  return unwrapApiResponse(response.data)
}

export async function requestCourierAccess(
  payload: CourierAccessRequestPayload,
): Promise<CourierTelegramAccessData> {
  const initData = await getTelegramInitData()
  const { body, tech_passport_photo: techPassportPhoto, driver_license_photo: driverLicensePhoto } = payload
  const hasPhotos = Boolean(techPassportPhoto || driverLicensePhoto)

  // multipart нужен только когда есть фото; иначе обычный JSON.
  if (!hasPhotos) {
    const response = await apiClient.post<ApiResponse<CourierTelegramAccessData>>(
      '/courier/auth/telegram/request-access',
      {
        initData,
        ...body,
      },
    )

    return unwrapApiResponse(response.data)
  }

  const formData = new FormData()
  formData.append('initData', initData)

  for (const [key, value] of Object.entries(body)) {
    if (value === undefined || value === null) {
      continue
    }
    // Спека гарантирует для multipart только truthy-варианты ("true", "1", "да"),
    // поэтому false не отправляем вовсе: JSON-ветка по-прежнему передаёт его явно.
    if (typeof value === 'boolean' && !value) {
      continue
    }
    formData.append(key, typeof value === 'object' ? JSON.stringify(value) : String(value))
  }

  if (techPassportPhoto) {
    formData.append('tech_passport_photo', techPassportPhoto)
  }
  if (driverLicensePhoto) {
    formData.append('driver_license_photo', driverLicensePhoto)
  }

  // Content-Type не ставим — браузер сам добавит boundary.
  // Загрузка фото на мобильном интернете может длиться дольше общего таймаута.
  const response = await apiClient.post<ApiResponse<CourierTelegramAccessData>>(
    '/courier/auth/telegram/request-access',
    formData,
    { timeout: 60000 },
  )

  return unwrapApiResponse(response.data)
}

export async function loginCourierByTelegram(): Promise<CourierTelegramLoginData> {
  const response = await apiClient.post<ApiResponse<CourierTelegramLoginData>>('/courier/auth/telegram', {
    initData: await getTelegramInitData(),
  })

  const data = unwrapApiResponse(response.data)
  setCourierToken(data.token)
  return data
}

export async function loginCourierByToken(token: string): Promise<CourierTelegramLoginData> {
  const response = await apiClient.post<ApiResponse<CourierTelegramLoginData>>('/courier/auth/token', {
    token,
  })

  const data = unwrapApiResponse(response.data)
  setCourierToken(data.token)
  return data
}

/**
 * Восстановление сессии по сохранённому JWT.
 * Легаси-эндпоинт `/courier/auth/token` принимает hex-токен, а не JWT, и на новых
 * бэкендах отсутствует (404) — тогда валидируем JWT через `/courier/auth/profile`.
 */
export async function loginCourierByStoredToken(token: string): Promise<CourierTelegramLoginData> {
  try {
    return await loginCourierByToken(token)
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 404) {
      // Токен передаём явно: при ручном входе или входе по ссылке его ещё нет в хранилище,
      // и интерсептор подставил бы старый (или никакой).
      const response = await apiClient.get<ApiResponse<CourierProfileData>>('/courier/auth/profile', {
        headers: { Authorization: `Bearer ${token}` },
      })
      const data = unwrapApiResponse(response.data)
      setCourierToken(token)
      const courier: TelegramCourier = {
        courier_id: data.employee.courier_id ?? Number(data.employee.workforce_employee_id ?? 0),
        login: data.employee.login,
        name: data.employee.name ?? data.employee.login,
        access_level: data.employee.access_level,
        telegram_user_id: data.employee.telegram_user_id ?? '',
        telegram_username: data.employee.telegram_username,
      }
      return { token, courier, is_new_link: false }
    }
    throw error
  }
}

const MAGIC_LINK_ERRORS: Record<number, string> = {
  401: 'Ссылка недействительна или срок её действия истёк. Запросите новую ссылку в боте (/login)',
  429: 'Слишком много попыток входа. Повторите позже',
  404: 'Сервис входа по ссылке недоступен',
}

export async function loginCourierByMagicLink(token: string): Promise<CourierTelegramLoginData> {
  let data: CourierTelegramLoginData
  try {
    const response = await apiClient.post<ApiResponse<CourierTelegramLoginData>>('/courier/auth/magic-link', {
      token,
    })
    data = unwrapApiResponse(response.data)
  } catch (error) {
    if (axios.isAxiosError(error) && error.response) {
      const status = error.response.status
      const fallback = error.response.data as ApiResponse<unknown> | undefined
      throw new Error(
        MAGIC_LINK_ERRORS[status] || fallback?.error?.message || fallback?.message || 'Не удалось войти по ссылке',
      )
    }
    throw error
  }

  setCourierToken(data.token)
  return data
}
