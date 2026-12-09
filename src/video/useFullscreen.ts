import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'

export function useFullscreen(target: RefObject<HTMLElement | null>) {
  const [active, setActive] = useState(false)
  const [error, setError] = useState('')
  const trigger = useRef<HTMLElement | null>(null)

  useEffect(() => {
    let wasActive = false
    const changed = () => {
      const isActive = document.fullscreenElement === target.current
      setActive(isActive)
      if (wasActive && !isActive && trigger.current?.isConnected) trigger.current.focus({ preventScroll: true })
      wasActive = isActive
    }
    document.addEventListener('fullscreenchange', changed)
    return () => document.removeEventListener('fullscreenchange', changed)
  }, [target])

  const toggle = useCallback(async () => {
    const element = target.current
    if (!element) return
    setError('')
    if (typeof element.requestFullscreen !== 'function' || !document.fullscreenEnabled) {
      setError('Fullscreen is not available in this browser. You can still watch the video here.')
      return
    }
    try {
      if (document.fullscreenElement === element) {
        await document.exitFullscreen()
      } else {
        trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
        await element.requestFullscreen()
      }
    } catch (reason) {
      setError(`Fullscreen could not be changed. ${reason instanceof Error ? reason.message : 'Try again from the fullscreen button.'}`)
    }
  }, [target])

  return { active, error, toggle }
}
