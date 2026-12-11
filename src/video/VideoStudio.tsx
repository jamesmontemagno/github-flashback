import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import type { VideoAspectId } from '../render/index.ts'
import { Icon } from '../app/components/icons.tsx'
import { onRadioGroupKeyDown, radioTabIndex } from '../app/radioGroup.ts'
import type { ExportMeta, ExportProgress, ExportResult, ExportSupport, VideoProject } from './types.ts'
import { soundtrackInputFor } from './types.ts'
import { nextPlayhead, type AudioClock } from './clock.ts'
import { defaultVideoAspect } from './aspect.ts'
import { useFullscreen } from './useFullscreen.ts'
import './VideoPanel.css'

type Playback = AudioClock & { stop(): void; setMuted(m: boolean): void }
type Mode = 'video' | 'slides'

const ASPECTS: { id: VideoAspectId; label: string; hint: string }[] = [
  { id: 'vertical', label: '9:16', hint: 'Stories & Reels' },
  { id: 'square', label: '1:1', hint: 'Square feed' },
  { id: 'landscape', label: '16:9', hint: 'Widescreen' },
]

export interface VideoCut<K extends string> {
  id: K
  label: string
  hint: string
}

interface VideoStudioProps<K extends string> {
  cuts: readonly [VideoCut<K>, ...VideoCut<K>[]]
  buildProject: (aspect: VideoAspectId, kind: K) => VideoProject
  meta: (kind: K) => ExportMeta
  label: string
  onExport?: (result: ExportResult, aspect: VideoAspectId, kind: K) => void
}

const POSTER_T = 2.2
const PEAK = 0.8

function fmt(t: number): string {
  const s = Math.max(0, Math.floor(t))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    if (typeof matchMedia !== 'function') return
    const mq = matchMedia('(prefers-reduced-motion: reduce)')
    const on = () => setReduced(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return reduced
}

export default function VideoStudio<K extends string>({ cuts, buildProject, meta, label, onExport }: VideoStudioProps<K>) {
  const reduced = usePrefersReducedMotion()
  const [aspect, setAspect] = useState<VideoAspectId>(defaultVideoAspect)
  const [wantedKind, setWantedKind] = useState<K>(cuts[0].id)
  const kind = cuts.some((c) => c.id === wantedKind) ? wantedKind : cuts[0].id
  const project = useMemo<VideoProject>(() => buildProject(aspect, kind), [buildProject, aspect, kind])
  const [readyProject, setReadyProject] = useState<VideoProject | null>(null)
  const ready = readyProject === project
  const [loadError, setLoadError] = useState<string | null>(null)
  const [mode, setMode] = useState<Mode>(reduced ? 'slides' : 'video')
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [muted, setMuted] = useState(false)
  const [audioState, setAudioState] = useState<'idle' | 'loading' | 'ready' | 'unavailable'>('idle')
  const [slide, setSlide] = useState(0)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const playerRef = useRef<HTMLDivElement>(null)
  const fullscreen = useFullscreen(playerRef)
  const frameRef = useRef(POSTER_T)
  const resizePreviewRef = useRef<(() => void) | null>(null)
  const tRef = useRef(0)
  const playingRef = useRef(false)
  const lastRef = useRef(0)
  const audioBufferRef = useRef<AudioBuffer | null>(null)
  const audioKeyRef = useRef('')
  const audioJobRef = useRef<{ key: string; promise: Promise<AudioBuffer | null> } | null>(null)
  const rootRef = useRef<HTMLElement>(null)
  const playbackRef = useRef<Playback | null>(null)
  const mutedRef = useRef(false)

  const draw = useCallback(
    (t: number) => {
      frameRef.current = t
      const canvas = canvasRef.current
      const ctx = canvas?.getContext('2d')
      if (!canvas || !ctx) return
      ctx.setTransform(canvas.width / project.size.width, 0, 0, canvas.height / project.size.height, 0, 0)
      project.renderFrame(ctx, Math.min(Math.max(0, t), project.duration))
    },
    [project],
  )

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!ready || !canvas) return
    const resize = () => {
      const box = canvas.getBoundingClientRect()
      if (!box.width || !box.height) return
      const density = window.devicePixelRatio || 1
      // Match the contained image's physical pixels, up to the source video's full resolution.
      const scale = Math.min(1, box.width * density / project.size.width, box.height * density / project.size.height)
      const width = Math.max(1, Math.round(project.size.width * scale))
      const height = Math.max(1, Math.round(project.size.height * scale))
      if (canvas.width === width && canvas.height === height) return
      canvas.width = width
      canvas.height = height
      draw(frameRef.current)
    }
    resize()
    resizePreviewRef.current = resize
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize)
    observer?.observe(canvas)
    window.addEventListener('resize', resize)
    return () => {
      resizePreviewRef.current = null
      observer?.disconnect()
      window.removeEventListener('resize', resize)
    }
  }, [ready, project, draw])

  const stopAudio = useCallback(() => {
    playbackRef.current?.stop()
    playbackRef.current = null
  }, [])

  useEffect(() => {
    let cancelled = false
    setReadyProject(null)
    setLoadError(null)
    setPlaying(false)
    playingRef.current = false
    stopAudio()
    tRef.current = 0
    setTime(0)
    setSlide(0)
    const done = () => {
      if (cancelled) return
      setReadyProject(project)
      draw(POSTER_T)
    }
    project.preload().then(done, (error: unknown) => {
      if (!cancelled) setLoadError(`The video could not load. ${error instanceof Error ? error.message : 'Reload the page to try again.'}`)
    })
    return () => {
      cancelled = true
    }
  }, [project, draw, stopAudio])

  useEffect(() => () => stopAudio(), [stopAudio])

  // The wall-clock lives here, outside the pure renderFrame.
  useEffect(() => {
    if (!ready) return
    let raf = 0
    let density = window.devicePixelRatio
    const loop = (now: number) => {
      // Moving between screens can change density without a resize event, even while paused.
      if (density !== window.devicePixelRatio) {
        density = window.devicePixelRatio
        resizePreviewRef.current?.()
      }
      if (playingRef.current) {
        tRef.current = nextPlayhead(tRef.current, (now - lastRef.current) / 1000, playbackRef.current)
        if (tRef.current >= project.duration) {
          tRef.current = project.duration
          playingRef.current = false
          setPlaying(false)
          stopAudio()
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

  const ensureAudio = useCallback(async (): Promise<AudioBuffer | null> => {
    const key = `${project.musicStyle}:${project.seed}:${project.duration}:${project.cues.length}`
    if (audioBufferRef.current && audioKeyRef.current === key) return audioBufferRef.current
    if (audioJobRef.current?.key === key) return audioJobRef.current.promise
    setAudioState('loading')
    const promise = (async (): Promise<AudioBuffer | null> => {
      try {
        const mod = await import('./audio/index.ts')
        const buf = await mod.renderSoundtrack(soundtrackInputFor(project))
        audioBufferRef.current = buf
        audioKeyRef.current = key
        setAudioState('ready')
        return buf
      } catch {
        setAudioState('unavailable')
        return null
      } finally {
        audioJobRef.current = null
      }
    })()
    audioJobRef.current = { key, promise }
    return promise
  }, [project])

  // Render the soundtrack while the panel is idle on screen, so the heavy mastering never lands on the Play press.
  useEffect(() => {
    const el = rootRef.current
    if (!ready || !el || typeof IntersectionObserver === 'undefined') return
    let handle = 0
    let done = false
    const schedule = () => {
      const run = () => {
        done = true
        void ensureAudio().then(() => {
          // Warm the audio backend so the first user-gesture playSoundtrack() is cheap.
          try {
            const warm = new AudioContext({ sampleRate: 48000 })
            void warm.close()
          } catch {
            // audio unavailable
          }
        })
      }
      handle = typeof requestIdleCallback === 'function' ? requestIdleCallback(run, { timeout: 3000 }) : window.setTimeout(run, 800)
    }
    const io = new IntersectionObserver((entries) => {
      if (!done && !handle && entries.some((e) => e.isIntersecting)) schedule()
    })
    io.observe(el)
    return () => {
      io.disconnect()
      if (handle && !done) {
        if (typeof cancelIdleCallback === 'function') cancelIdleCallback(handle)
        clearTimeout(handle)
      }
    }
  }, [ready, ensureAudio])

  const startAudioAt = useCallback(
    async (t: number) => {
      const buf = await ensureAudio()
      if (!buf || !playingRef.current) return
      try {
        const mod = await import('./audio/index.ts')
        stopAudio()
        playbackRef.current = mod.playSoundtrack(buf, { offset: tRef.current || t, muted: mutedRef.current })
      } catch {
        setAudioState('unavailable')
      }
    },
    [ensureAudio, stopAudio],
  )

  const seek = useCallback(
    (t: number) => {
      const next = Math.min(Math.max(0, t), project.duration)
      tRef.current = next
      setTime(next)
      draw(next)
      if (playingRef.current) {
        // Drop the old soundtrack now: it would otherwise keep pulling the playhead back to where it was.
        stopAudio()
        void startAudioAt(next)
      }
    },
    [project, draw, startAudioAt, stopAudio],
  )

  const play = useCallback(() => {
    if (!ready) return
    if (tRef.current >= project.duration - 0.05) {
      tRef.current = 0
      setTime(0)
    }
    playingRef.current = true
    lastRef.current = performance.now()
    setPlaying(true)
    void startAudioAt(tRef.current)
  }, [ready, project, startAudioAt])

  const pause = useCallback(() => {
    playingRef.current = false
    setPlaying(false)
    stopAudio()
  }, [stopAudio])

  const toggle = useCallback(() => (playingRef.current ? pause() : play()), [pause, play])

  const restart = useCallback(() => {
    tRef.current = 0
    setTime(0)
    playingRef.current = false
    setPlaying(false)
    stopAudio()
    draw(POSTER_T)
  }, [draw, stopAudio])

  const toggleMute = useCallback(() => {
    const m = !mutedRef.current
    mutedRef.current = m
    setMuted(m)
    playbackRef.current?.setMuted(m)
  }, [])

  const goSlide = useCallback(
    (i: number) => {
      const n = Math.min(Math.max(0, i), project.scenes.length - 1)
      const sc = project.scenes[n]
      setSlide(n)
      if (sc) seek(sc.start + (sc.end - sc.start) * PEAK)
    },
    [project, seek],
  )

  const switchMode = (m: Mode) => {
    pause()
    setMode(m)
    if (m === 'slides') goSlide(0)
  }

  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    const target = e.target as HTMLElement
    if (target.closest('button, input, select, textarea, [role="tablist"], [contenteditable="true"]')) return
    if (e.key === ' ' && mode === 'video') {
      e.preventDefault()
      toggle()
    } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && target === e.currentTarget) {
      e.preventDefault()
      const dir = e.key === 'ArrowLeft' ? -1 : 1
      if (mode === 'slides') goSlide(slide + dir)
      else seek(tRef.current + dir * 2)
    } else if (e.key.toLowerCase() === 'm' && target === e.currentTarget) {
      toggleMute()
    }
  }

  const onModeKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'))
    const current = tabs.indexOf(event.target as HTMLButtonElement)
    if (current < 0 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (current + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
    tabs[next]?.focus()
    tabs[next]?.click()
  }

  const found = project.scenes.findIndex((s) => time >= s.start && time < s.end)
  const sceneIdx = found < 0 ? project.scenes.length - 1 : found
  const scene = project.scenes[sceneIdx]

  const [support, setSupport] = useState<ExportSupport | null>(null)
  const [progress, setProgress] = useState<ExportProgress | null>(null)
  const [exporting, setExporting] = useState(false)
  const [result, setResult] = useState<{ url: string; res: ExportResult } | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const [resultProject, setResultProject] = useState(project)
  if (resultProject !== project) {
    setResultProject(project)
    setResult(null)
    setExportError(null)
  }

  useEffect(() => () => abortRef.current?.abort(), [project])

  useEffect(() => {
    let alive = true
    import('./export/index.ts')
      .then((m) => m.detectExportSupport())
      .then((s) => alive && setSupport(s))
      .catch(() => alive && setSupport({ mp4: false, webm: false, preferred: null, reason: 'We could not check video export support. Reload this page to try again.' }))
    return () => {
      alive = false
    }
  }, [])

  useEffect(
    () => () => {
      if (result) URL.revokeObjectURL(result.url)
    },
    [result],
  )

  const canExport = !!support && (support.mp4 || support.webm)
  const formatLabel = support?.preferred === 'webm' ? 'WebM' : 'MP4'

  const startExport = async () => {
    pause()
    setExportError(null)
    setResult(null)
    const ac = new AbortController()
    abortRef.current = ac
    setExporting(true)
    setProgress({ phase: 'preparing', fraction: 0 })
    try {
      const w0 = project.size.width
      const [exp, audio] = await Promise.all([import('./export/index.ts'), ensureAudio()])
      await project.preload()
      if (ac.signal.aborted) return
      const res = await exp.exportVideo({ project, audio, meta: meta(kind), videoBitrate: w0 >= 1920 ? 6_000_000 : 4_500_000, onProgress: setProgress, signal: ac.signal })
      if (ac.signal.aborted) return
      setResult({ url: URL.createObjectURL(res.blob), res })
      onExport?.(res, aspect, kind)
    } catch (err) {
      if (!ac.signal.aborted) setExportError(err instanceof Error ? err.message : 'Export failed')
    } finally {
      setExporting(false)
      abortRef.current = null
    }
  }

  const phaseLabel: Record<ExportProgress['phase'], string> = {
    preparing: 'Preparing…',
    rendering: 'Rendering frames…',
    encoding: 'Encoding…',
    muxing: 'Packaging…',
    done: 'Done',
  }
  const { width: w, height: h } = project.size
  const pct = progress ? Math.round(progress.fraction * 100) : 0

  return (
    <section ref={rootRef} className="vp" data-testid="video-panel" aria-label="Flashback video" onKeyDown={onKey}>
      <p className="vp-local-badge">
        <Icon name="lock" size={18} />
        <span><strong>No AI used to create this video.</strong> Rendered locally in your browser.</span>
      </p>
      <div className="vp-head">
        <div className="vp-field">
          <span className="vp-field__label" aria-hidden="true">Format</span>
          <div className="vp-aspects" role="radiogroup" aria-label="Video format" onKeyDown={onRadioGroupKeyDown}>
            {ASPECTS.map((a) => (
              <button key={a.id} type="button" role="radio" aria-checked={aspect === a.id} tabIndex={radioTabIndex(aspect === a.id)} className="vp-chip" data-active={aspect === a.id} title={a.hint} onClick={() => setAspect(a.id)} disabled={exporting}>
                {a.label}
              </button>
            ))}
          </div>
        </div>
        {cuts.length > 1 && (
          <div className="vp-field">
            <span className="vp-field__label" aria-hidden="true">Cut</span>
            <div className="vp-aspects" role="radiogroup" aria-label="Video cut" data-testid="video-kind" onKeyDown={onRadioGroupKeyDown}>
              {cuts.map((k) => (
                <button
                  key={k.id}
                  type="button"
                  role="radio"
                  aria-checked={kind === k.id}
                  tabIndex={radioTabIndex(kind === k.id)}
                  className="vp-chip"
                  data-active={kind === k.id}
                  title={k.hint}
                  disabled={exporting}
                  onClick={() => setWantedKind(k.id)}
                >
                  {k.label}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="vp-field">
          <span className="vp-field__label" aria-hidden="true">Playback</span>
          <div className="vp-modes" role="tablist" aria-label="Playback style" onKeyDown={onModeKeyDown}>
            <button id="vp-mode-video" type="button" role="tab" className="vp-chip" data-active={mode === 'video'} aria-selected={mode === 'video'} aria-controls="vp-mode-panel" tabIndex={mode === 'video' ? 0 : -1} onClick={() => switchMode('video')}>
              Video
            </button>
            <button id="vp-mode-slides" type="button" role="tab" className="vp-chip" data-active={mode === 'slides'} aria-selected={mode === 'slides'} aria-controls="vp-mode-panel" tabIndex={mode === 'slides' ? 0 : -1} onClick={() => switchMode('slides')}>
              Slides
            </button>
          </div>
        </div>
      </div>

      <div ref={playerRef} id="vp-mode-panel" className="vp-mode-panel" role="tabpanel" aria-labelledby={mode === 'video' ? 'vp-mode-video' : 'vp-mode-slides'} tabIndex={0}>
        <div className="vp-stage" data-aspect={aspect} style={{ aspectRatio: `${w} / ${h}` }}>
          <canvas
            ref={canvasRef}
            className="vp-canvas"
            role="img"
            aria-label={`${label}, scene ${scene?.alt ?? scene?.title ?? ''}`}
            data-testid="video-canvas"
            onClick={() => mode === 'video' && toggle()}
          />
          {!ready && <div className="vp-loading" role={loadError ? 'alert' : 'status'}>{loadError ?? 'Loading your story…'}</div>}
          {ready && mode === 'video' && !playing && time === 0 && (
            <button type="button" className="vp-bigplay" aria-label="Play video" onClick={play}>
              <Icon name="play" size={32} fill="currentColor" />
            </button>
          )}
        </div>

        <div className="vp-controls">
        {mode === 'video' ? (
          <>
            <button type="button" className="vp-btn vp-primary" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'} disabled={!ready}>
              {playing ? 'Pause' : time >= project.duration - 0.05 ? 'Replay' : 'Play'}
            </button>
            <button type="button" className="vp-btn" onClick={restart} aria-label="Restart" disabled={!ready}>
              Restart
            </button>
            <button type="button" className="vp-btn" onClick={toggleMute} aria-pressed={muted} aria-label={muted ? 'Unmute' : 'Mute'}>
              {muted ? 'Unmute' : 'Mute'}
            </button>
            <span className="vp-time">
              {fmt(time)} / {fmt(project.duration)}
            </span>
            {audioState === 'loading' && <span className="vp-note" role="status">audio loading…</span>}
            {audioState === 'unavailable' && <span className="vp-note" role="status">audio unavailable</span>}
          </>
        ) : (
          <>
            <button type="button" className="vp-btn" onClick={() => goSlide(slide - 1)} disabled={slide === 0} aria-label="Previous slide">
              Previous
            </button>
            <button type="button" className="vp-btn vp-primary" onClick={() => goSlide(slide + 1)} disabled={slide >= project.scenes.length - 1} aria-label="Next slide">
              Next
            </button>
            <span className="vp-time">
              {slide + 1} / {project.scenes.length} · {project.scenes[slide]?.title}
            </span>
          </>
        )}
        <button type="button" className="vp-btn vp-fullscreen" onClick={() => void fullscreen.toggle()} aria-label={fullscreen.active ? 'Exit fullscreen' : 'Enter fullscreen'} title={fullscreen.active ? 'Exit fullscreen' : 'Enter fullscreen'}>
          <Icon name={fullscreen.active ? 'minimize' : 'maximize'} />
        </button>
        </div>

        {mode === 'video' && (
          <div className="vp-scrub">
            <input
              type="range"
              className="vp-range"
              min={0}
              max={project.duration}
              step={0.05}
              value={time}
              aria-label="Seek"
              aria-valuetext={`${fmt(time)} of ${fmt(project.duration)} · ${scene?.title ?? ''}`}
              onChange={(e) => seek(Number(e.target.value))}
              disabled={!ready}
            />
            <div className="vp-markers" aria-hidden="true">
              {project.scenes.map((s, i) => (
                <span key={s.id} className="vp-marker" data-current={i === sceneIdx} data-played={i < sceneIdx}
                  style={{ flexGrow: s.end - s.start }} />
              ))}
            </div>
          </div>
        )}
        {fullscreen.error && <p className="vp-error" role="alert">{fullscreen.error}</p>}
      </div>

      <div className="vp-export">
        <div className="vp-export-row">
          <button type="button" className="vp-btn vp-primary" onClick={() => void startExport()} disabled={!canExport || exporting || !ready} aria-label={`Download ${formatLabel}`}>
            Download {formatLabel}
          </button>
          {exporting && (
            <button type="button" className="vp-btn" onClick={() => abortRef.current?.abort()} aria-label="Cancel export">
              Cancel
            </button>
          )}
          <span className="vp-note">
            {w}×{h} · {Math.round(project.duration)}s{support?.preferred === 'webm' ? ' · WebM in this browser' : ''}
          </span>
        </div>
        {support && !canExport && (
          <p className="vp-kind" role="status">
            {support.reason ?? 'Video export is not available in this browser.'} You can still grab your image cards.
          </p>
        )}
        {exporting && progress && (
          <div className="vp-progress-row">
            <span className="vp-progress-label">
              {phaseLabel[progress.phase]} {pct}%
            </span>
            <div className="vp-progress" role="progressbar" aria-label="Export progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
              <div className="vp-progress-bar" style={{ transform: `scaleX(${pct / 100})` }} />
            </div>
          </div>
        )}
        {exportError && (
          <p className="vp-error" role="alert">
            {exportError}
          </p>
        )}
        {result && (
          <div className="vp-result">
            <video className="vp-video" src={result.url} controls playsInline aria-label="Your exported video" />
            <a className="vp-btn vp-primary" href={result.url} download={result.res.fileName}>
              Save {result.res.fileName}
            </a>
          </div>
        )}
      </div>
    </section>
  )
}
