import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import type { Route } from '../app/router.ts'
import type { ConfettiHandle, ConfettiPreset } from './confetti.ts'
import { konamiCopy, monaAnnouncement, monaLine } from './copy.ts'
import { sayHello } from './hello.ts'
import { useKeySequence, useKonami, useSecretClicks } from './hooks.ts'
import { prefersReducedMotion } from './motion.ts'
import { claimNewYearGreeting, isNewYearsWindow, newYearCopy } from './season.ts'
import { MONA_SEQUENCE } from './sequence.ts'
import { Toast } from './Toast.tsx'
import type { ToastData } from './Toast.tsx'
import './easter.css'

// The cameo (and its pearl-orb drawing code) and the confetti engine only load the first time they are needed.
const MonaCameo = lazy(() => import('./MonaCameo.tsx'))

/** The footer Invertocat in `SiteFooter`; matched by delegation so the footer needs no hook-in. */
const FOOTER_MARK_SELECTOR = '.wr-footer img.wr-invertocat, .wr-footer img[src*="Invertocat"], .wr-footer a[aria-label="GitHub"] svg'

const NEW_YEAR_DELAY_MS = 1200

interface Announcement {
  id: number
  text: string
}

/** Mounted once at the app root: Konami code, Mona cameo and other small surprises. Must never block the UI. */
export function EasterEggs(_props: { route: Route }) {
  const [toast, setToast] = useState<ToastData | null>(null)
  const [cameo, setCameo] = useState<number | null>(null)
  const [announcement, setAnnouncement] = useState<Announcement | null>(null)
  const [confettiOn, setConfettiOn] = useState(false)
  const confetti = useRef<ConfettiHandle | null>(null)
  // Bumped whenever a launch is superseded, dismissed or unmounted, so a late chunk load does nothing.
  const launch = useRef(0)
  const ids = useRef(0)

  const dismiss = useCallback(() => {
    launch.current++
    confetti.current?.stop()
    confetti.current = null
    setConfettiOn(false)
    setToast(null)
    setCameo(null)
    setAnnouncement(null)
  }, [])

  const celebrate = useCallback(
    (copy: { text: string; emoji: string }, preset: ConfettiPreset) => {
      dismiss()
      const id = ++ids.current
      setToast({ id, text: copy.text, emoji: copy.emoji })
      setAnnouncement({ id, text: copy.text })
      if (prefersReducedMotion()) return

      const mine = launch.current
      void import('./confetti.ts')
        .then(({ runConfetti }) => {
          if (launch.current !== mine) return
          const handle = runConfetti({ preset })
          confetti.current = handle
          setConfettiOn(true)
          void handle.done.then(() => {
            if (confetti.current !== handle) return
            confetti.current = null
            setConfettiOn(false)
          })
        })
        .catch(() => {
          // A failed chunk load leaves the toast on its own, which is fine.
        })
    },
    [dismiss],
  )

  const showMona = useCallback(() => {
    dismiss()
    const id = ++ids.current
    setCameo(id)
    setAnnouncement({ id, text: monaAnnouncement })
  }, [dismiss])

  useKonami(() => celebrate(konamiCopy, 'celebrate'))
  useKeySequence(MONA_SEQUENCE, showMona)
  useSecretClicks(FOOTER_MARK_SELECTOR, showMona)

  useEffect(() => {
    sayHello()
  }, [])

  useEffect(() => {
    if (!isNewYearsWindow(new Date())) return
    const timer = window.setTimeout(() => {
      const now = new Date()
      if (claimNewYearGreeting(now)) celebrate(newYearCopy(now), 'gentle')
    }, NEW_YEAR_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [celebrate])

  // Whatever is on screen goes away on Esc, and everything is torn down on unmount.
  const active = toast !== null || cameo !== null || confettiOn
  useEffect(() => {
    if (!active) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismiss()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [active, dismiss])

  useEffect(
    () => () => {
      launch.current++
      confetti.current?.stop()
      confetti.current = null
    },
    [],
  )

  const closeToast = useCallback(() => {
    setToast(null)
    setAnnouncement(null)
  }, [])
  const closeCameo = useCallback(() => {
    setCameo(null)
    setAnnouncement(null)
  }, [])

  return (
    <>
      <div className="wr-sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement ? <span key={announcement.id}>{announcement.text}</span> : null}
      </div>
      {toast ? <Toast key={toast.id} toast={toast} onClose={closeToast} /> : null}
      {cameo !== null ? (
        <Suspense fallback={null}>
          <MonaCameo key={cameo} message={monaLine} onDone={closeCameo} />
        </Suspense>
      ) : null}
    </>
  )
}
