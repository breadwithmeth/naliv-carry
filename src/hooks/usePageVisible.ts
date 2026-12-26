import { useEffect, useState } from 'react'

function isDocumentVisible(): boolean {
  return typeof document === 'undefined' || document.visibilityState !== 'hidden'
}

/** true, пока вкладка/мини-приложение видимы (Page Visibility API). */
export function usePageVisible(): boolean {
  const [isVisible, setIsVisible] = useState(isDocumentVisible)

  useEffect(() => {
    const handleChange = () => setIsVisible(isDocumentVisible())
    document.addEventListener('visibilitychange', handleChange)
    return () => document.removeEventListener('visibilitychange', handleChange)
  }, [])

  return isVisible
}
