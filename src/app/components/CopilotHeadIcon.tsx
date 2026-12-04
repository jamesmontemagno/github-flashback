import { useEffect, useRef, useState } from 'react'
import { prefersReducedMotion } from '../../easter/motion.ts'
import { drawCopilotHead } from '../../render/copilotHead.ts'
import { loadMascot } from '../../render/mascot.ts'
import { themes } from '../../render/themes.ts'
import { Icon } from './icons.tsx'

const FRAME_MS = 1000 / 30
const HEAD_SHARE = 0.94

/**
 * The approved Copilot 3D head for DOM UI. The sprite is blank-faced, so it is drawn with the same face renderer as the
 * videos and cards (eyes open, blinking unless reduced motion is requested). Decorative; falls back to a sparkle.
 */
export function CopilotHeadIcon({ size = 48 }: { size?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const dpr = Math.min(window.devicePixelRatio || 1, 3)
    const pixels = Math.max(1, Math.round(size * dpr))
    canvas.width = pixels
    canvas.height = pixels
    const env = { ctx, theme: themes.pearl }
    let cancelled = false
    let raf = 0

    void loadMascot('pearl').then((image) => {
      if (cancelled) return
      if (!image) {
        setFailed(true)
        return
      }
      const paint = (t: number) => {
        ctx.clearRect(0, 0, pixels, pixels)
        drawCopilotHead(env, pixels / 2, pixels / 2, pixels * HEAD_SHARE, { image, t, glow: 0 })
      }
      paint(0)
      if (prefersReducedMotion()) return
      let clock = 0
      let last = 0
      const tick = (now: number) => {
        raf = requestAnimationFrame(tick)
        if (last && now - last < FRAME_MS) return
        if (last) clock += Math.min(now - last, 100) / 1000
        last = now
        paint(clock)
      }
      raf = requestAnimationFrame(tick)
    })

    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
    }
  }, [size])

  if (failed) return <Icon name="sparkle" size={Math.round(size * 0.55)} />
  return <canvas ref={canvasRef} className="wr-copilot-head" style={{ width: size, height: size }} aria-hidden="true" />
}
