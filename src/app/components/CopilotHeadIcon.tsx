import { useEffect, useRef, useState } from 'react'
import { drawCopilotHead } from '../../render/copilotHead.ts'
import { cachedCopilotHead, loadCopilotHead } from '../../render/mascot.ts'
import { themes } from '../../render/themes.ts'
import { useReducedMotion } from '../hooks.ts'
import { CopilotIcon } from './CopilotIcon.tsx'

const FRAME_MS = 1000 / 30
const HEAD_SHARE = 0.94

/**
 * The GitHub Copilot 3D head for DOM UI, drawn with the same face renderer as the cards and videos. It floats and
 * blinks only while on screen, holds still under reduced motion, and falls back to the Copilot octicon if the art
 * cannot load. Decorative.
 */
export function CopilotHeadIcon({ size = 48 }: { size?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const clock = useRef(0)
  const reduced = useReducedMotion()
  const [head, setHead] = useState(cachedCopilotHead)
  const [failed, setFailed] = useState(false)
  const [onScreen, setOnScreen] = useState(() => typeof IntersectionObserver === 'undefined')

  useEffect(() => {
    if (head) return
    let live = true
    void loadCopilotHead().then((image) => {
      if (!live) return
      if (image) setHead(image)
      else setFailed(true)
    })
    return () => {
      live = false
    }
  }, [head])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) setOnScreen(entry.isIntersecting)
    })
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [failed])

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!head || !canvas || !ctx) return
    const dpr = Math.min(window.devicePixelRatio || 1, 3)
    const pixels = Math.max(1, Math.round(size * dpr))
    if (canvas.width !== pixels || canvas.height !== pixels) {
      canvas.width = pixels
      canvas.height = pixels
    }
    const env = { ctx, theme: themes.pearl }
    const paint = () => {
      ctx.clearRect(0, 0, pixels, pixels)
      drawCopilotHead(env, pixels / 2, pixels / 2, pixels * HEAD_SHARE, { image: head, t: clock.current, glow: 0 })
    }
    paint()
    if (!onScreen || reduced) return
    let raf = 0
    let last = 0
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      if (last && now - last < FRAME_MS) return
      if (last) clock.current += Math.min(now - last, 100) / 1000
      last = now
      paint()
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [head, size, onScreen, reduced])

  if (failed) return <CopilotIcon size={Math.round(size * 0.55)} />
  return <canvas ref={canvasRef} className="wr-copilot-head" style={{ width: size, height: size }} aria-hidden="true" />
}
