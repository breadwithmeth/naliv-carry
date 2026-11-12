import { PictureOutlined, UploadOutlined } from '@ant-design/icons'
import { Button, message } from 'antd'
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { fetchCourierProfilePhoto } from '../../api/courierApi'

export const PHOTO_ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
export const PHOTO_MAX_SIZE_BYTES = 5 * 1024 * 1024

export function isAcceptedPhotoType(file: File): boolean {
  if (file.type) {
    return PHOTO_ACCEPTED_TYPES.includes(file.type)
  }
  // Некоторые WebView не отдают MIME — проверяем расширение.
  return /\.(jpe?g|png|webp|gif)$/i.test(file.name)
}

interface PhotoUploadFieldProps {
  label: string
  /** Новый выбранный файл (ещё не отправлен на сервер). */
  file: File | null
  /** URL фото на сервере — показываем как текущее (редактирование профиля). */
  existingUrl?: string | null
  /** На сервере фото есть, но URL недоступен (анкета) — показываем подсказку. */
  hasExisting?: boolean
  onFileChange: (file: File | null) => void
  disabled?: boolean
}

export function PhotoUploadField({
  label,
  file,
  existingUrl = null,
  hasExisting = false,
  onFileChange,
  disabled = false,
}: PhotoUploadFieldProps) {
  const [existingSrc, setExistingSrc] = useState<string | null>(null)
  const [isExistingFailed, setExistingFailed] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  // Фото профиля требует Authorization — качаем через fetch и держим object URL.
  useEffect(() => {
    if (!existingUrl) {
      setExistingSrc(null)
      setExistingFailed(false)
      return
    }

    let isActive = true
    let objectUrl: string | null = null

    fetchCourierProfilePhoto(existingUrl)
      .then((loaded) => {
        if (!isActive) {
          URL.revokeObjectURL(loaded)
          return
        }
        objectUrl = loaded
        setExistingSrc(loaded)
      })
      .catch(() => {
        if (isActive) {
          setExistingFailed(true)
        }
      })

    return () => {
      isActive = false
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl)
      }
    }
  }, [existingUrl])

  const previewUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file])

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl)
      }
    }
  }, [previewUrl])

  const src = previewUrl ?? existingSrc

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0] ?? null

    if (picked) {
      if (!isAcceptedPhotoType(picked)) {
        message.error('Фото должно быть JPEG, PNG, WebP или GIF')
      } else if (picked.size > PHOTO_MAX_SIZE_BYTES) {
        message.error('Фото должно быть не больше 5 МБ')
      } else {
        onFileChange(picked)
      }
    }

    // Позволяем выбрать тот же файл повторно после сброса.
    event.target.value = ''
  }

  return (
    <div className="photo-field">
      <span className="photo-field__label">{label}</span>
      <div className="photo-field__row">
        <div className="photo-field__thumb">
          {src ? <img src={src} alt={label} /> : <PictureOutlined />}
        </div>
        <div className="photo-field__controls">
          <input
            ref={inputRef}
            type="file"
            accept={PHOTO_ACCEPTED_TYPES.join(',')}
            className="photo-field__input"
            disabled={disabled}
            onChange={handleFileChange}
          />
          <Button
            size="small"
            icon={<UploadOutlined />}
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
          >
            {file || existingUrl || hasExisting ? 'Заменить' : 'Загрузить'}
          </Button>
          {file ? (
            <Button
              size="small"
              type="text"
              disabled={disabled}
              onClick={() => onFileChange(null)}
            >
              Сбросить
            </Button>
          ) : null}
          <span className="photo-field__hint">
            {file
              ? file.name
              : existingUrl
                ? isExistingFailed
                  ? 'Не удалось загрузить превью'
                  : 'Фото загружено'
                : hasExisting
                  ? 'Фото уже на сервере — новое перезапишет его'
                  : 'Нет фото'}
          </span>
          <span className="photo-field__hint">
            JPEG/PNG/WebP/GIF, до 5 МБ{existingUrl || hasExisting ? ' · удалить нельзя, только заменить' : ''}
          </span>
        </div>
      </div>
    </div>
  )
}
