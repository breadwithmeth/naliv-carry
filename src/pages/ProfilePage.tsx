import { CopyOutlined, EditOutlined, LogoutOutlined, PictureOutlined } from '@ant-design/icons'
import { Button, Form, Input, Select, Space, Spin, message } from 'antd'
import { useEffect, useState, type ReactNode } from 'react'
import { PhotoUploadField } from '../components/common/PhotoUploadField'
import { ThemeToggle } from '../components/common/ThemeToggle'
import { getApiErrorMessage } from '../api/errors'
import { fetchCourierProfilePhoto } from '../api/courierApi'
import { useSnackbar } from '../hooks/useSnackbar'
import { useAuthStore } from '../store/authStore'
import { useCourierStore } from '../store/courierStore'
import { useSessionStore, type LocationTrackingState, type RealtimeState } from '../store/sessionStore'
import { formatLocalTime } from '../utils/dateTime'
import { isTelegramMiniApp } from '../utils/telegram'
import { formatVolumeLiters, isValidVolumeLiters, parseVolumeLiters } from '../utils/volume'
import type { CourierProfileUpdatePayload } from '../types/models'

interface ProfileEditFormValues {
  city_id?: number
  vehicle_plate?: string
  vehicle_volume_liters?: string
}

async function validateVolumeLiters(_: unknown, value: string | undefined): Promise<void> {
  const raw = (value ?? '').trim()
  if (!raw) {
    return
  }

  const parsed = parseVolumeLiters(raw)
  if (parsed === null || !isValidVolumeLiters(parsed)) {
    throw new Error('Объём должен быть числом от 0,1 до 99,9')
  }
}

const TRACKING_LABELS: Record<LocationTrackingState, string> = {
  off: 'Не отправляется (нет смены и доставок)',
  active: 'Отправляется автоматически',
  paused: 'Пауза — приложение свёрнуто',
  denied: 'Доступ запрещён',
  unsupported: 'Не поддерживается устройством',
}

const REALTIME_LABELS: Record<RealtimeState, string> = {
  idle: 'Не подключено',
  connecting: 'Подключение…',
  open: 'В реальном времени',
  reconnecting: 'Переподключение (обновляем раз в 30 с)',
  unavailable: 'Обновляем раз в 30 с',
}

export function ProfilePage() {
  const user = useAuthStore((state) => state.user)
  const logout = useAuthStore((state) => state.logout)
  const profile = useCourierStore((state) => state.profile)
  const loadProfile = useCourierStore((state) => state.loadProfile)
  const profileInfo = useCourierStore((state) => state.profileInfo)
  const isLoadingProfileInfo = useCourierStore((state) => state.isLoadingProfileInfo)
  const isSavingProfile = useCourierStore((state) => state.isSavingProfile)
  const loadProfileInfo = useCourierStore((state) => state.loadProfileInfo)
  const updateProfile = useCourierStore((state) => state.updateProfile)
  const cities = useCourierStore((state) => state.cities)
  const loadCities = useCourierStore((state) => state.loadCities)

  const deviceInfo = useSessionStore((state) => state.deviceInfo)
  const hydrateDeviceInfo = useSessionStore((state) => state.hydrateDeviceInfo)
  const trackingState = useSessionStore((state) => state.locationTrackingState)
  const lastLocationSentAt = useSessionStore((state) => state.lastLocationSentAt)
  const realtimeState = useSessionStore((state) => state.realtimeState)
  const { showError } = useSnackbar()

  const [isEditing, setIsEditing] = useState(false)
  const [editInitialValues, setEditInitialValues] = useState<ProfileEditFormValues | null>(null)
  const [techPassportPhoto, setTechPassportPhoto] = useState<File | null>(null)
  const [driverLicensePhoto, setDriverLicensePhoto] = useState<File | null>(null)

  useEffect(() => {
    hydrateDeviceInfo()
    loadProfile().catch(() => {
      // Profile will still fallback to auth token info.
    })
    loadProfileInfo().catch(() => {
      // Панель транспорта просто не отобразится, если ручка недоступна.
    })
  }, [hydrateDeviceInfo, loadProfile, loadProfileInfo])

  const workforceId =
    profile?.workforce_employee_id ??
    (profile?.employee_id ? String(profile.employee_id) : undefined) ??
    (profile?.courier_id ? String(profile.courier_id) : undefined) ??
    profile?.telegram_user_id ??
    '-'

  const handleCopyWorkforceId = async (): Promise<void> => {
    if (workforceId === '-') {
      return
    }

    try {
      await navigator.clipboard.writeText(workforceId)
      message.success('ID скопирован')
    } catch (error) {
      showError('Не удалось скопировать ID', { error })
    }
  }

  const openEditor = (): void => {
    if (!profileInfo) {
      return
    }

    setEditInitialValues({
      city_id: profileInfo.city?.city_id,
      vehicle_plate: profileInfo.vehicle_plate ?? '',
      vehicle_volume_liters: formatVolumeLiters(profileInfo.vehicle_volume_liters),
    })
    setTechPassportPhoto(null)
    setDriverLicensePhoto(null)
    setIsEditing(true)

    if (!cities.length) {
      loadCities().catch((error) => {
        showError(getApiErrorMessage(error, 'Не удалось загрузить список городов'), { error })
      })
    }
  }

  const closeEditor = (): void => {
    setIsEditing(false)
    setEditInitialValues(null)
    setTechPassportPhoto(null)
    setDriverLicensePhoto(null)
  }

  const handleSaveProfile = async (values: ProfileEditFormValues): Promise<void> => {
    if (!profileInfo) {
      return
    }

    // Частичное обновление: отправляем только то, что реально поменяли.
    const payload: CourierProfileUpdatePayload = {}

    const nextCityId = values.city_id ?? null
    if (nextCityId !== (profileInfo.city?.city_id ?? null)) {
      payload.city_id = nextCityId
    }

    const nextPlate = (values.vehicle_plate ?? '').trim()
    if (nextPlate !== (profileInfo.vehicle_plate ?? '')) {
      payload.vehicle_plate = nextPlate || null
    }

    const nextVolume = parseVolumeLiters(values.vehicle_volume_liters)
    if (nextVolume !== (profileInfo.vehicle_volume_liters ?? null)) {
      payload.vehicle_volume_liters = nextVolume
    }

    if (techPassportPhoto) {
      payload.tech_passport_photo = techPassportPhoto
    }
    if (driverLicensePhoto) {
      payload.driver_license_photo = driverLicensePhoto
    }

    if (!Object.keys(payload).length) {
      closeEditor()
      return
    }

    try {
      await updateProfile(payload)
      message.success('Профиль обновлен')
      closeEditor()
    } catch (error) {
      showError(getApiErrorMessage(error, 'Проверьте данные и попробуйте еще раз.'), {
        title: 'Не удалось сохранить профиль',
        error,
      })
    }
  }

  return (
    <div className="screen">
      <section className="screen-hero screen-hero--compact">
        <span className="label">Профиль</span>
        <h1 className="page-title">{profile?.name ?? user?.name ?? 'Курьер'}</h1>
        <p className="page-sub num">{profile?.login ?? user?.phoneOrEmail ?? 'Данные загружаются'}</p>
      </section>

      <section className="panel">
        <div className="panel__body">
          <div>
            <h2 className="panel__title">Рабочие данные</h2>
            <p className="panel__text">Покажите ID диспетчеру, если он нужен для проверки.</p>
          </div>

          <ProfileField label="ID курьера" value={workforceId}>
            <Button
              className="touch-action profile-field__action secondary-action"
              icon={<CopyOutlined />}
              onClick={() => void handleCopyWorkforceId()}
              disabled={workforceId === '-'}
            >
              Копировать
            </Button>
          </ProfileField>
          <ProfileField label="Доступ" value={profile?.access_level ?? '-'} />
          <ProfileField label="Telegram" value={profile?.telegram_username ? `@${profile.telegram_username}` : '-'} />
          <ProfileField label="Устройство" value={deviceInfo} />
          <ProfileField
            label="Геопозиция"
            value={`${TRACKING_LABELS[trackingState]}${lastLocationSentAt ? ` · отправлена в ${formatLocalTime(lastLocationSentAt)}` : ''}`}
          />
          <ProfileField label="Обновления заказов" value={REALTIME_LABELS[realtimeState]} />
          <p className="panel__text">
            {isTelegramMiniApp()
              ? 'В Telegram геопозиция отправляется только пока мини-приложение открыто. В фоне её передаёт приложение Traccar — не выключайте его во время смены.'
              : 'Геопозиция отправляется автоматически во время смены, пока приложение открыто. В фоне её передаёт приложение Traccar.'}
          </p>
        </div>
      </section>

      {profileInfo ? (
        <section className="panel">
          <div className="panel__body">
            <div>
              <h2 className="panel__title">Транспорт и документы</h2>
              <p className="panel__text">Город и данные машины видит диспетчер при распределении заказов.</p>
            </div>

            <ProfileField label="Город" value={profileInfo.city?.name ?? '—'} />
            <ProfileField label="Госномер" value={profileInfo.vehicle_plate || '—'} />
            <ProfileField
              label="Объём кузова"
              value={
                profileInfo.vehicle_volume_liters !== null && profileInfo.vehicle_volume_liters !== undefined
                  ? `${formatVolumeLiters(profileInfo.vehicle_volume_liters)} л`
                  : '—'
              }
            />
            <div className="profile-field">
              <div className="profile-field__content">
                <span className="profile-field__label">Техпаспорт</span>
              </div>
              <ProfilePhoto url={profileInfo.tech_passport_photo_url} />
            </div>
            <div className="profile-field">
              <div className="profile-field__content">
                <span className="profile-field__label">Водительское удостоверение</span>
              </div>
              <ProfilePhoto url={profileInfo.driver_license_photo_url} />
            </div>
            {profileInfo.is_actual === false && profileInfo.days_inactive !== undefined ? (
              <p className="panel__text">
                Профиль не активен {profileInfo.days_inactive} дн.
                {profileInfo.active_days_threshold !== undefined
                  ? ` — после ${profileInfo.active_days_threshold} дней простоя потребуется подтверждение.`
                  : '.'}
              </p>
            ) : null}

            <Button
              className="touch-action secondary-action"
              icon={<EditOutlined />}
              block
              loading={isLoadingProfileInfo}
              onClick={openEditor}
            >
              Редактировать профиль
            </Button>
          </div>
        </section>
      ) : null}

      {isEditing && profileInfo && editInitialValues ? (
        <section className="panel">
          <div className="panel__body">
            <h2 className="panel__title">Редактирование профиля</h2>

            <Form<ProfileEditFormValues>
              layout="vertical"
              requiredMark={false}
              initialValues={editInitialValues}
              onFinish={(values) => void handleSaveProfile(values)}
            >
              <Form.Item name="city_id" label="Город">
                <Select
                  className="touch-action"
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  placeholder="Не выбран"
                  options={cities.map((city) => ({ value: city.city_id, label: city.name }))}
                />
              </Form.Item>

              <Form.Item name="vehicle_plate" label="Госномер">
                <Input className="touch-action" maxLength={32} placeholder="123ABC02" allowClear />
              </Form.Item>

              <Form.Item
                name="vehicle_volume_liters"
                label="Объём кузова, л"
                rules={[{ validator: validateVolumeLiters }]}
              >
                <Input className="touch-action" inputMode="decimal" placeholder="2,5" />
              </Form.Item>

              <div className="auth-form__section-title">Фото документов</div>
              <PhotoUploadField
                label="Техпаспорт"
                file={techPassportPhoto}
                existingUrl={profileInfo.tech_passport_photo_url}
                onFileChange={setTechPassportPhoto}
                disabled={isSavingProfile}
              />
              <PhotoUploadField
                label="Водительское удостоверение"
                file={driverLicensePhoto}
                existingUrl={profileInfo.driver_license_photo_url}
                onFileChange={setDriverLicensePhoto}
                disabled={isSavingProfile}
              />

              <Space direction="vertical" size={10} style={{ width: '100%', marginTop: 16 }}>
                <Button className="touch-action" type="primary" htmlType="submit" block loading={isSavingProfile}>
                  Сохранить
                </Button>
                <Button
                  className="touch-action secondary-action"
                  block
                  disabled={isSavingProfile}
                  onClick={closeEditor}
                >
                  Отмена
                </Button>
              </Space>
            </Form>
          </div>
        </section>
      ) : null}

      <section className="panel">
        <div className="panel__body">
          <h2 className="panel__title">Оформление</h2>
          <ThemeToggle />
        </div>
      </section>

      <Button
        className="touch-action danger-action"
        icon={<LogoutOutlined />}
        block
        onClick={async () => {
          await logout()
        }}
      >
        Выйти
      </Button>
    </div>
  )
}

function ProfilePhoto({ url }: { url: string | null }) {
  const [src, setSrc] = useState<string | null>(null)
  const [isFailed, setIsFailed] = useState(false)

  useEffect(() => {
    if (!url) {
      setSrc(null)
      setIsFailed(false)
      return
    }

    let isActive = true
    let objectUrl: string | null = null

    fetchCourierProfilePhoto(url)
      .then((loaded) => {
        if (!isActive) {
          URL.revokeObjectURL(loaded)
          return
        }
        objectUrl = loaded
        setSrc(loaded)
      })
      .catch(() => {
        if (isActive) {
          setIsFailed(true)
        }
      })

    return () => {
      isActive = false
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl)
      }
    }
  }, [url])

  return (
    <div className="profile-photo">
      {src ? <img src={src} alt="Фото документа" /> : url && !isFailed ? <Spin size="small" /> : <PictureOutlined />}
    </div>
  )
}

interface ProfileFieldProps {
  label: string
  value: string
  children?: ReactNode
}

function ProfileField({ label, value, children }: ProfileFieldProps) {
  return (
    <div className="profile-field">
      <div className="profile-field__content">
        <span className="profile-field__label">{label}</span>
        <span className="profile-field__value">{value}</span>
      </div>
      {children}
    </div>
  )
}
