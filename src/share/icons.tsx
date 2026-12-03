import type { SVGProps } from 'react'
import type { NetworkId } from './intents.ts'

type Props = Omit<SVGProps<SVGSVGElement>, 'viewBox' | 'stroke'> & { size?: number }

function Glyph({ size = 20, children, outline, ...rest }: Props & { outline?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={outline ? 'none' : 'currentColor'}
      stroke={outline ? 'currentColor' : undefined}
      strokeWidth={outline ? 1.9 : undefined}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  )
}

export const XGlyph = (p: Props) => (
  <Glyph {...p}>
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </Glyph>
)

export const LinkedInGlyph = (p: Props) => (
  <Glyph {...p}>
    <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
  </Glyph>
)

export const BlueskyGlyph = (p: Props) => (
  <Glyph {...p}>
    <path d="M12 10.8c-1.087-2.114-4.046-6.053-6.798-7.995C2.566.944 1.561 1.266.902 1.565.139 1.908 0 3.08 0 3.768c0 .69.378 5.65.624 6.479.815 2.736 3.713 3.66 6.383 3.364.136-.02.275-.039.415-.056-.138.022-.276.04-.415.056-3.912.58-7.387 2.005-2.83 7.078 5.013 5.19 6.87-1.113 7.823-4.308.953 3.195 2.05 9.271 7.733 4.308 4.267-4.308 1.172-6.498-2.74-7.078a8.741 8.741 0 0 1-.415-.056c.14.017.279.036.415.056 2.67.297 5.568-.628 6.383-3.364.246-.828.624-5.79.624-6.478 0-.69-.139-1.861-.902-2.206-.659-.298-1.664-.62-4.3 1.24C16.046 4.748 13.087 8.687 12 10.8Z" />
  </Glyph>
)

export const ThreadsGlyph = (p: Props) => (
  <Glyph {...p} outline>
    <path d="M17.6 8.6C16.8 5.9 14.8 4.5 12 4.5c-3.7 0-6 2.7-6 7.5s2.3 7.5 6 7.5c3 0 5.1-1.5 5.1-3.8 0-2.2-2-3.4-4.6-3.4-1.9 0-3 .9-3 2.2 0 1.2 1 2 2.5 2 2.2 0 3.6-1.5 3.6-4.2V11" />
  </Glyph>
)

export const MastodonGlyph = (p: Props) => (
  <Glyph {...p} outline>
    <path d="M5 4.5h14A2 2 0 0 1 21 6.5v7a4.5 4.5 0 0 1-4.5 4.5H12c-1.2 1.4-2.600 2.200-4.500 2.500V18C4.500 17.700 3 16 3 13.500v-7A2 2 0 0 1 5 4.500z" />
    <path d="M7.500 14V9.500a1.500 1.500 0 0 1 3 0V14M10.500 10.500V9.500a1.500 1.500 0 0 1 3 0V14M13.500 10.500V9.500a1.500 1.500 0 0 1 3 0V14" />
  </Glyph>
)

const byId: Record<NetworkId, (p: Props) => React.JSX.Element> = {
  x: XGlyph,
  linkedin: LinkedInGlyph,
  bluesky: BlueskyGlyph,
  threads: ThreadsGlyph,
  mastodon: MastodonGlyph,
}

export function NetworkGlyph({ id, ...rest }: Props & { id: NetworkId }) {
  const Cmp = byId[id]
  return <Cmp {...rest} />
}

