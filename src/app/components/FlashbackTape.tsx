import { useId } from 'react'
import { MARK_PATH } from '../../brand/flashbackMark.ts'
import { reportKinds, type ReportKind } from '../reportKinds.ts'
import '../styles/tape.css'

const bands = ['yellow', 'orange', 'magenta', 'violet', 'cyan']

interface TapeProps {
  year: number
  kind: ReportKind
}

/** The landing and social preview use the same sleeve and tape label. */
export function TapeArtwork({ year, kind }: TapeProps) {
  return (
    <div className="fb-sleeve__art" aria-hidden="true">
      <svg className="fb-sleeve__ribbon" viewBox="0 0 600 360" fill="none">
        {bands.map((color, i) => (
          <path key={color} d="M-24 233H60C205 233 225 34 397 34H1300" pathLength="1"
            stroke={`var(--fb-${color})`} strokeWidth="17" transform={`translate(${i * 9} ${i * 19})`} />
        ))}
      </svg>
      <FlashbackTape key={`${kind}-${year}`} year={year} kind={kind} />
    </div>
  )
}

function Reel({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 136)`}>
      <circle r="37" fill="var(--fb-chassis)" stroke="var(--fb-rim)" />
      <circle r="32" fill="var(--fb-cream)" />
      <g className="fb-tape__spool">
        <circle r="26" fill="none" stroke="var(--fb-sepia)" strokeWidth="7" strokeDasharray="1 3.08" />
        <circle r="19" fill="var(--fb-black)" />
        {[0, 60, 120, 180, 240, 300].map((angle) => (
          <path key={angle} d="M-4 -20 H4 L3 -13 H-3Z" transform={`rotate(${angle})`} fill="var(--fb-cream)" />
        ))}
        <circle cy="-26" r="3.4" fill="var(--fb-ink)" />
      </g>
    </g>
  )
}

/** Original cassette sleeve. The real year and report controls remain the accessible source of truth. */
export function FlashbackTape({ year, kind }: TapeProps) {
  const uid = useId()
  return (
    <svg className={`fb-tape fb-kind-scope--${kind}`} viewBox="-4 -4 472 312" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${uid}-case`} x2="0.35" y2="1">
          <stop stopColor="var(--fb-rim)" />
          <stop offset=".08" stopColor="var(--fb-chassis)" />
          <stop offset=".5" stopColor="var(--fb-panel)" />
          <stop offset=".92" stopColor="var(--fb-chassis)" />
          <stop offset="1" stopColor="var(--fb-base)" />
        </linearGradient>
        <pattern id={`${uid}-ribs`} width="4" height="4" patternUnits="userSpaceOnUse">
          <path d="M0 1H4" stroke="var(--fb-black)" strokeOpacity=".45" />
        </pattern>
        <clipPath id={`${uid}-paper`}><rect x="32" y="27" width="400" height="189" rx="12" /></clipPath>
        <g id={`${uid}-screw`}>
          <circle r="8" fill="var(--fb-black)" stroke="var(--fb-rim)" />
          <circle r="5.5" fill="var(--fb-rim)" />
          <path d="M-3.5 0H3.5M0 -3.5V3.5" stroke="var(--fb-black)" strokeWidth="2" />
        </g>
      </defs>

      <rect y="12" width="464" height="290" rx="19" fill="var(--fb-black)" stroke="var(--fb-chassis)" strokeWidth="2" />
      <rect width="464" height="290" rx="18" fill={`url(#${uid}-case)`} stroke="var(--fb-rim)" strokeWidth="2" />
      <rect x="6" y="6" width="452" height="278" rx="14" fill={`url(#${uid}-ribs)`} stroke="var(--fb-black)" />
      <rect x="25" y="20" width="414" height="203" rx="18" fill="var(--fb-black)" stroke="var(--fb-rim)" />
      <g clipPath={`url(#${uid}-paper)`} fill="var(--fb-ink)">
        <rect x="32" y="27" width="400" height="189" fill="var(--fb-cream)" />
        {bands.map((color, i) => (
          <path key={color} d="M263 25H289L224 99H198Z" transform={`translate(${i * 25} 0)`} fill={`var(--fb-${color})`} />
        ))}
        <text className="fb-tape__year" x="62" y="84" transform="skewX(-10)">{year}</text>
        <path d={MARK_PATH} transform="translate(376 48) scale(.65)" />
        <path d="M32 95H432V177H32Z" fill="var(--kind-from)" />
        <path d="M32 155H432V177H32Z" fill="var(--kind-to)" />
        <path d="M32 95H432M32 149H432M32 177H432" stroke="var(--fb-ink)" strokeWidth="3" />
        <text x="49" y="202" className="fb-tape__label">{reportKinds[kind].label.toUpperCase()}</text>
        <path d="M258 190H339M258 196H339M258 202H339" stroke="currentColor" color="var(--fb-ink)" strokeWidth="2" />
        <text x="416" y="202" textAnchor="end" className="fb-tape__label">SIDE A</text>
        <path className="fb-tape__sheen" d="M-150 20H-65L-165 220H-250Z" fill="var(--fb-paper)" opacity=".4" />
      </g>

      <rect x="86" y="89" width="292" height="94" rx="47" fill="var(--fb-black)" stroke="var(--fb-cream)" strokeWidth="3" />
      <rect x="187" y="110" width="90" height="52" rx="5" fill="var(--fb-chassis)" />
      <path d="M187 110H216Q226 136 216 162H187ZM277 110H260Q253 136 260 162H277Z" fill="var(--fb-ink)" />
      <path d="M188 111H276V121H188Z" fill="var(--fb-black)" opacity=".6" />
      <path d="M204 136H260" stroke="var(--fb-cream)" strokeWidth="9" strokeDasharray="2 7" />
      <path d="M232 127V145" stroke="var(--fb-cream)" strokeWidth="2" />
      <Reel x={133} />
      <Reel x={331} />

      <path d="M84 289L99 235Q100 230 107 230H357Q364 230 365 235L380 289Z" fill={`url(#${uid}-case)`} stroke="var(--fb-black)" strokeWidth="3" />
      <path d="M88 287L102 235H362L376 287" fill="none" stroke="var(--fb-rim)" />
      <g stroke="var(--fb-rim)" strokeWidth="2" fill="var(--fb-black)">
        <circle cx="130" cy="268" r="11" /><circle cx="334" cy="268" r="11" />
        <rect x="163" y="253" width="16" height="21" rx="6" /><rect x="285" y="253" width="16" height="21" rx="6" />
      </g>
      <use href={`#${uid}-screw`} transform="translate(18 18) rotate(15)" />
      <use href={`#${uid}-screw`} transform="translate(446 18) rotate(-24)" />
      <use href={`#${uid}-screw`} transform="translate(18 272) rotate(45)" />
      <use href={`#${uid}-screw`} transform="translate(446 272) rotate(11)" />
      <use href={`#${uid}-screw`} transform="translate(232 250) rotate(-16)" />
    </svg>
  )
}
