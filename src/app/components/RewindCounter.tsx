import { rewindDate } from '../rewind.ts'
import { FlashbackMark } from './Logo.tsx'
import '../styles/motion.css'

/**
 * VCR-style counter for loading screens: REW glyph and a date that rewinds from Dec 31 to Jan 1 with the progress.
 * Decorative (the progress bar and step label carry the real status), so it is hidden from assistive tech.
 */
export function RewindCounter({ fraction, year }: { fraction: number; year: number }) {
  return (
    <div className="fb-rewind" aria-hidden="true" data-testid="rewind-counter">
      <span className="fb-rewind__osd">
        <FlashbackMark height={14} /> REW
      </span>
      <span className="fb-rewind__date">{rewindDate(fraction, year).label}</span>
      <span className="fb-rewind__year">{year}</span>
    </div>
  )
}
