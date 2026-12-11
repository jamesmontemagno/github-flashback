import { useId } from 'react'

/** Sleeve stamp. Kept separate from the live meter so the landscape never obscures the data. */
export function ReportSun() {
  const id = useId()
  return (
    <svg className="fb-horizon" viewBox="0 0 200 160" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-sky`} x2="0" y2="1">
          <stop stopColor="var(--sun-top, var(--fb-gold))" />
          <stop offset=".43" stopColor="var(--sun-mid, var(--fb-orange))" />
          <stop offset="1" stopColor="var(--fb-magenta)" />
        </linearGradient>
        <clipPath id={`${id}-disc`}>
          <circle cx="100" cy="76" r="63" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-disc)`}>
        <path
          fill={`url(#${id}-sky)`}
          d="M37 12h126v44H37z M37 58h126v11H37z M37 72h126v10H37z M37 86h126v9H37z M37 100h126v8H37z M37 114h126v6H37z"
        />
        <path fill="var(--fb-plum)" d="M32 78l19 8 14-4 19 20 17 9 28-22 11 5 24-25v70H32Z" />
        <path fill="var(--fb-base)" d="M30 82l13 16 10-4 19 8 27 12 20-8 13-9 11 4 17-14 7 52H30Z" />
      </g>
      <path stroke="var(--fb-violet)" strokeWidth="1.5" d="M14 114h172M22 121h156M32 130h136M47 143h106M71 114l-43 23M129 114l43 23" />
      <path fill="var(--fb-base)" stroke="var(--kind-to)" strokeWidth="2" d="M60 150l37-36h6l37 36" />
      <path stroke="var(--fb-paper)" strokeWidth="3" d="M100 119v4m0 6v7m0 7v11" />
      <path
        fill="var(--fb-black)"
        d="M42 113q-2-21 14-49l3 1q-12 27-11 48zM57 64q-20-5-22 10 8-7 20-8-13 3-11 17 4-8 12-15 5 4 7 15 7-11-3-17 8-3 19 6-5-15-20-9 5-8 15-9-11-5-16 7-4-14-15-13l11 13q-16-10-22 2 14-5 25 1Z"
      />
      <path fill="var(--fb-cyan)" d="M175 33l2 9 8 2-8 2-2 9-2-9-8-2 8-2zM29 15l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" />
      <path fill="var(--fb-paper)" d="M52 28h3v3h-3zm96-13h3v3h-3zm38 57h3v3h-3zM13 87h3v3h-3z" />
    </svg>
  )
}
