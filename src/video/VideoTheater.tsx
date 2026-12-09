import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import type { VideoProject } from './types.ts'
import { theaterAspect } from './theaterPrefs.ts'
import type { WrappedStats } from '../stats/types.ts'
import { soundtrackInputFor } from './types.ts'
import { Icon } from '../app/components/icons.tsx'
import { buildVideoProject } from './timeline/index.ts'
import { nextPlayhead, type AudioClock } from './clock.ts'
import TheaterSave from './TheaterSave.tsx'
import './VideoTheater.css'

type Playback = AudioClock & { stop(): void; setMuted(m: boolean): void }

const POSTER_T = 2.2
const LONG_EDGE = 1280
/** Holding the video longer than this pauses it (like a story); shorter presses are taps. */
const HOLD_MS = 220
/** Tapping back within this many seconds of a scene's start goes to the previous scene instead. */
const BACK_GRACE = 1.2

/**
 * The finished report opens on its video, full screen. Playback waits for a click so the soundtrack can play
 * (browsers block autoplay with sound), and every state offers a way through to the stats.
 */
export default function VideoTheater({
  stats,
  onClose,
  viewer,
}: {
  stats: WrappedStats
  onClose: () => void
  /** Set on a public share page: the video belongs to `viewer.name`, and the end screen invites the visitor to make their own. */
  viewer?: { name: string; ctaHref: string }
}) {
  const aspect = useMemo(() => theaterAspect(), [])
  const project = useMemo(() => buildVideoProject(stats, { aspect, kind: 'main' }), [stats, aspect])
  return <ProjectTheater project={project} onClose={onClose} year={stats.year} viewer={viewer}
    saveStats={viewer ? undefined : stats} />
}

export function ProjectTheater({ project, onClose, year, viewer, repo, saveStats }: {
  project: VideoProject
  onClose: () => void
  year: number
  viewer?: { name: string; ctaHref: string }
  repo?: string
  saveStats?: WrappedStats
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const label = repo ? `${repo}'s ${year} Repo Wrapped recap` : viewer ? `${viewer.name}'s ${year} GitHub Wrapped video` : `Your ${year} GitHub Wrapped video`
  const [loadError, setLoadError] = useState(false)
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
      .then((m) => m.renderSoundtrack(soundtrackInputFor(project)))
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
      if (!cancelled) { if (repo) setLoadError(true); else onClose() }
    })
    return () => {
      cancelled = true
    }
  }, [project, draw, loadAudio, onClose, repo])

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

  const audioRunRef = useRef(0)
  const startAudio = useCallback(() => {
    stopAudio()
    const run = ++audioRunRef.current
    void (async () => {
      const buf = await loadAudio()
      if (!buf || !playingRef.current || run !== audioRunRef.current) return
      const mod = await import('./audio/index.ts')
      if (!playingRef.current || run !== audioRunRef.current) return
      stopAudio()
      playbackRef.current = mod.playSoundtrack(buf, { offset: tRef.current, muted: mutedRef.current })
    })()
  }, [loadAudio, stopAudio])

  const play = useCallback(() => {
    if (!ready) return
    if (tRef.current >= project.duration - 0.05) tRef.current = 0
    playingRef.current = true
    lastRef.current = performance.now()
    setPhase('playing')
    startAudio()
  }, [ready, project, startAudio])

  /** Jumps to a time and keeps playing; jumping past the last scene lands on the end screen. */
  const seek = useCallback((t: number) => {
    if (!ready) return
    const next = Math.min(Math.max(0, t), project.duration)
    tRef.current = next
    setTime(next)
    draw(next)
    if (next >= project.duration) {
      playingRef.current = false
      stopAudio()
      setPhase('ended')
      return
    }
    if (playingRef.current) {
      lastRef.current = performance.now()
      startAudio()
    } else {
      play()
    }
  }, [ready, project, draw, stopAudio, startAudio, play])

  const sceneIndexAt = useCallback((t: number) => {
    const i = project.scenes.findIndex((sc) => t < sc.end)
    return i === -1 ? project.scenes.length - 1 : i
  }, [project])

  const nextScene = useCallback(() => {
    const next = project.scenes[sceneIndexAt(tRef.current) + 1]
    seek(next ? next.start : project.duration)
  }, [project, sceneIndexAt, seek])

  const prevScene = useCallback(() => {
    const last = project.scenes.at(-1)
    if (tRef.current >= project.duration && last) return seek(last.start)
    const t = tRef.current
    const i = sceneIndexAt(t)
    const scene = project.scenes[i]
    if (!scene) return seek(0)
    seek(t - scene.start > BACK_GRACE || i === 0 ? scene.start : project.scenes[i - 1].start)
  }, [project, sceneIndexAt, seek])

  const pause = useCallback(() => {
    playingRef.current = false
    stopAudio()
    setPhase('paused')
  }, [stopAudio])

  // Story-style touch: hold to pause (release resumes), tap the left side for back, the right side for next.
  const pressRef = useRef<{ x: number; timer: number; held: boolean } | null>(null)
  const onPointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!ready || phase === 'start' || phase === 'ended' || e.button > 0) return
    const rect = e.currentTarget.getBoundingClientRect()
    const press = { x: (e.clientX - rect.left) / Math.max(1, rect.width), timer: 0, held: false }
    if (phase === 'playing') {
      press.timer = window.setTimeout(() => {
        press.held = true
        pause()
      }, HOLD_MS)
    }
    pressRef.current = press
  }
  const onPointerUp = () => {
    const press = pressRef.current
    pressRef.current = null
    if (!press) return
    window.clearTimeout(press.timer)
    if (press.held) return play()
    if (press.x < 0.3) prevScene()
    else if (press.x > 0.7) nextScene()
    else if (phase === 'playing') pause()
    else play()
  }
  const onPointerCancel = () => {
    const press = pressRef.current
    pressRef.current = null
    if (!press) return
    window.clearTimeout(press.timer)
    if (press.held) play()
  }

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
    } else if (e.key === 'ArrowRight' && phase !== 'start' && phase !== 'ended') {
      e.preventDefault()
      nextScene()
    } else if (e.key === 'ArrowLeft' && phase !== 'start') {
      e.preventDefault()
      prevScene()
    }
  }

  const { width: w, height: h } = project.size
  const pct = project.duration > 0 ? (time / project.duration) * 100 : 0

  return (
    <dialog
      ref={dialogRef}
      className="vt"
      data-testid="video-theater"
      aria-label={label}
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
          {repo ? 'Skip to repo stats' : viewer ? 'Close' : 'Skip to my stats'} <span aria-hidden="true">{viewer ? '×' : '→'}</span>
        </button>
      </div>

      <div className="vt-stage">
        <canvas
          ref={canvasRef}
          className="vt-canvas"
          style={{ aspectRatio: `${w} / ${h}` }}
          role="img"
          aria-label={label}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
          onPointerLeave={onPointerCancel}
          onContextMenu={(e) => e.preventDefault()}
        />
        {!ready && <div className="vt-overlay" role="status">{loadError ? 'The recap could not load. Your repo stats are still available.' : 'Loading your story…'}</div>}
        {ready && phase === 'start' && (
          <div className={`vt-overlay${repo ? ' vt-overlay--repo-start' : ''}`}>
            <button type="button" className="vt-play" onClick={play} autoFocus>
              <span aria-hidden="true">▶</span> {repo ? 'Play recap' : viewer ? `Play ${viewer.name}'s ${year}` : `Play my ${year}`}
            </button>
          </div>
        )}
        {ready && (phase === 'playing' || phase === 'paused') && (
          <p className="vt-hint" aria-hidden="true">Tap the sides to skip · hold to pause</p>
        )}
        {phase === 'ended' && (
          <div className="vt-overlay vt-overlay--end">
            <p className="vt-end-title">{repo ? project.scenes.at(-1)?.title : viewer ? `That was ${viewer.name}'s ${year}.` : `That was your ${year}.`}</p>
            {viewer ? (
              <div className="vt-end-actions">
                <a className="vt-play" href={viewer.ctaHref} autoFocus>
                  Wrap up my year <span aria-hidden="true">→</span>
                </a>
                <button type="button" className="vt-btn" onClick={play}>Replay</button>
                <button type="button" className="vt-btn" onClick={close}>See the highlights</button>
              </div>
            ) : (
              <>
                <div className="vt-end-actions">
                  <button type="button" className="vt-play" onClick={close} autoFocus>
                    {repo ? 'See repo stats' : 'See my stats'} <span aria-hidden="true">↓</span>
                  </button>
                  <button type="button" className="vt-btn" onClick={play}>Replay</button>
                </div>
                {saveStats && <TheaterSave stats={saveStats} project={project} aspect={project.aspect} audio={loadAudio} />}
              </>
            )}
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
        <button type="button" className="vt-btn vt-btn--icon" onClick={prevScene} disabled={!ready || phase === 'start'} aria-label="Previous scene">
          <span aria-hidden="true">‹</span>
        </button>
        <div className="vt-progress" role="progressbar" aria-label="Video progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
          {project.scenes.map((sc) => {
            const fill = Math.min(1, Math.max(0, (time - sc.start) / Math.max(0.001, sc.end - sc.start)))
            return (
              <button
                key={`${sc.id}-${sc.start}`}
                type="button"
                className="vt-seg"
                style={{ flexGrow: sc.end - sc.start }}
                onClick={() => seek(sc.start)}
                disabled={!ready}
                aria-label={`Jump to ${sc.title || sc.id}`}
                title={sc.title || sc.id}
                tabIndex={-1}
              >
                <span style={{ transform: `scaleX(${fill})` }} />
              </button>
            )
          })}
        </div>
        <button type="button" className="vt-btn vt-btn--icon" onClick={nextScene} disabled={!ready || phase === 'start' || phase === 'ended'} aria-label="Next scene">
          <span aria-hidden="true">›</span>
        </button>
      </div>
    </dialog>
  )
}
