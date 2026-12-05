import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import type { WrappedStats } from '../stats/types.ts'
import { Icon } from '../app/components/icons.tsx'
import { buildVideoProject } from './timeline/index.ts'
import { nextPlayhead, type AudioClock } from './clock.ts'
import TheaterSave from './TheaterSave.tsx'
import './VideoTheater.css'

type Playback = AudioClock & { stop(): void; setMuted(m: boolean): void }

const POSTER_T = 2.2
const LONG_EDGE = 1280

/**
 * The finished report opens on its video, full screen. Playback waits for a click so the soundtrack can play
 * (browsers block autoplay with sound), and every state offers a way through to the stats.
 */
export default function VideoTheater({ stats, onClose }: { stats: WrappedStats; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const aspect = useMemo(() => (window.innerWidth >= window.innerHeight ? 'landscape' : 'vertical'), [])
  const project = useMemo(() => buildVideoProject(stats, { aspect, kind: 'main' }), [stats, aspect])
  const [ready, setReady] = useState(false)
  const [phase, setPhase] = useState<'start' | 'playing' | 'paused' | 'ended'>('start')
  const [time, setTime] = useState(0)
  const [muted, setMuted] = useState(false)
  const tRef = useRef(0)
  const playingRef = useRef(false)
  const mutedRef = useRef(false)
  const lastRef = useRef(0)
  const audioRef = useRef<Promise<AudioBuffer | null> | null>(null)
  const playbackRef = useRef<Playback | null>(null)

  const draw = useCallback((t: number) => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    ctx.setTransform(canvas.width / project.size.width, 0, 0, canvas.height / project.size.height, 0, 0)
    project.renderFrame(ctx, Math.min(Math.max(0, t), project.duration))
  }, [project])

  const stopAudio = useCallback(() => {
    playbackRef.current?.stop()
    playbackRef.current = null
  }, [])

  const loadAudio = useCallback(() => {
    audioRef.current ??= import('./audio/index.ts')
      .then((m) => m.renderSoundtrack({ duration: project.duration, cues: project.cues, scenes: project.scenes, seed: project.seed }))
      .catch(() => null)
    return audioRef.current
  }, [project])

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal()
      else dialog.setAttribute('open', '')
    }
    const { overflow } = document.documentElement.style
    document.documentElement.style.overflow = 'hidden'
    return () => {
      document.documentElement.style.overflow = overflow
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    const canvas = canvasRef.current
    if (canvas) {
      const k = Math.min(1, LONG_EDGE / Math.max(project.size.width, project.size.height))
      canvas.width = Math.round(project.size.width * k)
      canvas.height = Math.round(project.size.height * k)
    }
    project.preload().then(() => {
      if (cancelled) return
      setReady(true)
      draw(POSTER_T)
      void loadAudio()
    }, () => {
      if (!cancelled) onClose()
    })
    return () => {
      cancelled = true
    }
  }, [project, draw, loadAudio, onClose])

  useEffect(() => () => stopAudio(), [stopAudio])

  useEffect(() => {
    if (!ready) return
    let raf = 0
    const loop = (now: number) => {
      if (playingRef.current) {
        tRef.current = nextPlayhead(tRef.current, (now - lastRef.current) / 1000, playbackRef.current)
        if (tRef.current >= project.duration) {
          tRef.current = project.duration
          playingRef.current = false
          stopAudio()
          setPhase('ended')
        }
        setTime(tRef.current)
        draw(tRef.current)
      }
      lastRef.current = now
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [ready, project, draw, stopAudio])

  const play = useCallback(() => {
    if (!ready) return
    if (tRef.current >= project.duration - 0.05) tRef.current = 0
    playingRef.current = true
    lastRef.current = performance.now()
    setPhase('playing')
    void (async () => {
      const buf = await loadAudio()
      if (!buf || !playingRef.current) return
      const mod = await import('./audio/index.ts')
      if (!playingRef.current) return
      stopAudio()
      playbackRef.current = mod.playSoundtrack(buf, { offset: tRef.current, muted: mutedRef.current })
    })()
  }, [ready, project, loadAudio, stopAudio])

  const pause = useCallback(() => {
    playingRef.current = false
    stopAudio()
    setPhase('paused')
  }, [stopAudio])

  const close = useCallback(() => {
    playingRef.current = false
    stopAudio()
    onClose()
  }, [stopAudio, onClose])

  const toggleMute = () => {
    mutedRef.current = !mutedRef.current
    setMuted(mutedRef.current)
    playbackRef.current?.setMuted(mutedRef.current)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === ' ' && (e.target as HTMLElement).tagName !== 'BUTTON') {
      e.preventDefault()
      if (phase === 'playing') pause()
      else play()
    } else if (e.key.toLowerCase() === 'm') {
      toggleMute()
    }
  }

  const { width: w, height: h } = project.size
  const pct = project.duration > 0 ? (time / project.duration) * 100 : 0

  return (
    <dialog
      ref={dialogRef}
      className="vt"
      data-testid="video-theater"
      aria-label={`Your ${stats.year} GitHub Wrapped video`}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onKeyDown={onKeyDown}
    >
      <div className="vt-top">
        <p className="vt-badge">
          <Icon name="lock" size={16} />
          <span><strong>No AI used to create this video.</strong> Rendered locally in your browser.</span>
        </p>
        <button type="button" className="vt-skip" onClick={close}>
          Skip to my stats <span aria-hidden="true">→</span>
        </button>
      </div>

      <div className="vt-stage">
        <canvas
          ref={canvasRef}
          className="vt-canvas"
          style={{ aspectRatio: `${w} / ${h}` }}
          role="img"
          aria-label={`Your ${stats.year} GitHub Wrapped video`}
          onClick={() => (phase === 'playing' ? pause() : phase !== 'ended' && play())}
        />
        {!ready && <div className="vt-overlay" role="status">Loading your story…</div>}
        {ready && phase === 'start' && (
          <div className="vt-overlay">
            <button type="button" className="vt-play" onClick={play} autoFocus>
              <span aria-hidden="true">▶</span> Play my {stats.year}
            </button>
          </div>
        )}
        {phase === 'ended' && (
          <div className="vt-overlay vt-overlay--end">
            <p className="vt-end-title">That was your {stats.year}.</p>
            <div className="vt-end-actions">
              <button type="button" className="vt-play" onClick={close} autoFocus>
                See my stats <span aria-hidden="true">↓</span>
              </button>
              <button type="button" className="vt-btn" onClick={play}>Replay</button>
            </div>
            <TheaterSave stats={stats} project={project} aspect={aspect} audio={loadAudio} />
          </div>
        )}
      </div>

      <div className="vt-controls">
        <button type="button" className="vt-btn" onClick={phase === 'playing' ? pause : play} disabled={!ready}>
          {phase === 'playing' ? 'Pause' : phase === 'ended' ? 'Replay' : 'Play'}
        </button>
        <button type="button" className="vt-btn" onClick={toggleMute} aria-pressed={muted}>
          {muted ? 'Unmute' : 'Mute'}
        </button>
        <div className="vt-progress" role="progressbar" aria-label="Video progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
          <span style={{ width: `${pct}%` }} />
        </div>
      </div>
    </dialog>
  )
}
