import { useEffect, useRef, useState } from 'react'
import type { FocusEvent } from 'react'

export interface ToastData {
  id: number
  text: string
  /** Decorative; never read out. */
  emoji?: string
}

const HOLD_MS = 6500
const RESUME_MS = 3000
const LEAVE_MS = 200

/**
 * A small dismissible toast. The words are announced by the app's live region, so this visual copy is hidden from
 * assistive tech and only the Dismiss button is exposed. Hovering or focusing it pauses the auto-dismiss timer.
 */
export function Toast({ toast, onClose }: { toast: ToastData; onClose: () => void }) {
  const [leaving, setLeaving] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const paused = hovered || focused
  const wasPaused = useRef(false)

  useEffect(() => {
    if (leaving) return
    if (paused) {
      wasPaused.current = true
      return
    }
    const timer = window.setTimeout(() => setLeaving(true), wasPaused.current ? RESUME_MS : HOLD_MS)
    return () => window.clearTimeout(timer)
  }, [leaving, paused])

  useEffect(() => {
    if (!leaving) return
    const timer = window.setTimeout(onClose, LEAVE_MS)
    return () => window.clearTimeout(timer)
  }, [leaving, onClose])

  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false)
  }

  return (
    <div
      className="wr-egg-toast"
      data-leaving={leaving ? 'true' : undefined}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={onBlur}
    >
      <span className="wr-egg-toast__text" aria-hidden="true">
        {toast.text}
        {toast.emoji ? <span className="wr-egg-toast__emoji"> {toast.emoji}</span> : null}
      </span>
      <button type="button" className="wr-egg-toast__close" aria-label="Dismiss message" onClick={() => setLeaving(true)}>
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
          <path d="M3.5 3.5l9 9m0-9l-9 9" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  )
}
