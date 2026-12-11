import { useEffect, useState } from 'react'
import './PreparingAudio.css'

export function PreparingAudio() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), 200)
    return () => window.clearTimeout(timer)
  }, [])

  return (
    <div className="vp-audio-wait" role="status">
      {visible && (
        <div className="vp-audio-wait__card">
          <span className="vp-audio-wait__spinner" aria-hidden="true" />
          Preparing audio…
        </div>
      )}
    </div>
  )
}
