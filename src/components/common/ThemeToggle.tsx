import { useThemeStore, type ThemeMode } from '../../store/themeStore'

const OPTIONS: Array<{ value: ThemeMode; label: string }> = [
  { value: 'dark', label: 'Тёмная' },
  { value: 'light', label: 'Дневная' },
]

export function ThemeToggle() {
  const theme = useThemeStore((state) => state.theme)
  const preference = useThemeStore((state) => state.preference)
  const setPreference = useThemeStore((state) => state.setPreference)

  return (
    <div className="theme-toggle">
      <span className="label" id="theme-toggle-label">
        Тема
      </span>
      <div className="segmented" role="radiogroup" aria-labelledby="theme-toggle-label">
        {OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={theme === option.value}
            className="segmented__option"
            onClick={() => setPreference(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
      <p className="section-text">
        Дневная тема — для яркого солнца: тёмный текст на светлом фоне читается лучше.
        {preference === null ? ' Сейчас тема следует настройкам Telegram или телефона.' : null}
      </p>
      {preference !== null ? (
        <button type="button" className="text-link" onClick={() => setPreference(null)}>
          Как в Telegram или телефоне
        </button>
      ) : null}
    </div>
  )
}
