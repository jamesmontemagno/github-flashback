import { useEffect, useRef, useState } from 'react'
import { drawMascot } from '../render/mascot.ts'
import { themes } from '../render/themes.ts'
import { prefersReducedMotion } from './motion.ts'

const HOLD_MS = 4000
const LEAVE_MS = 450
const FRAME_MS = 1000 / 30
const STILL_FRAME_T = 2.4
const FALLBACK_CSS_SIZE = 128

/**
 * Mona's cameo: the Copilot mark peeks in from the corner, bobs, says hello, and leaves after about four seconds. It is
 * decorative (the same words are announced by the app's live region), so it is hidden from assistive tech and never
 * takes pointer events.
 */
export default function MonaCameo({ message, onDone }: { message: string; onDone: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => setLeaving(true), HOLD_MS)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (!leaving) return
    const timer = window.setTimeout(onDone, LEAVE_MS)
    return () => window.clearTimeout(timer)
  }, [leaving, onDone])

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const env = { ctx, theme: themes.pearl }
    const still = prefersReducedMotion()
    let raf = 0

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const pixels = Math.max(1, Math.round((canvas.clientWidth || FALLBACK_CSS_SIZE) * dpr))
    canvas.width = pixels
    canvas.height = pixels

    const size = pixels * 0.74
    const paint = (t: number) => {
      ctx.clearRect(0, 0, pixels, pixels)
      drawMascot(env, 'pearl', pixels / 2, pixels / 2, size, { t, glow: 0.9 })
    }
    paint(STILL_FRAME_T)
    if (!still) {
      let clock = STILL_FRAME_T
      let last = 0
      const tick = (now: number) => {
        raf = requestAnimationFrame(tick)
        if (last && now - last < FRAME_MS) return
        if (last) clock += Math.min(now - last, 100) / 1000
        last = now
        paint(clock)
      }
      raf = requestAnimationFrame(tick)
    }

    return () => cancelAnimationFrame(raf)
  }, [])

  return (
    <div className="wr-mona" data-leaving={leaving ? 'true' : undefined} aria-hidden="true">
      <p className="wr-mona__bubble">{message}</p>
      <div className="wr-mona__orb">
        <canvas ref={canvasRef} className="wr-mona__canvas" />
      </div>
    </div>
  )
}
