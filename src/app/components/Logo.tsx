/** Official GitHub marks from brandConfig. Never recoloured, filtered, shadowed or animated. */
import { brandConfig } from '../../brand/brand.config.ts'

export function Lockup({ height = 30 }: { height?: number }) {
  return <img className="wr-lockup" src={brandConfig.assets.lockupWhite} alt="GitHub" height={height} width={Math.round(height * 4.38)} />
}

export function Invertocat({ size = 32, decorative = true }: { size?: number; decorative?: boolean }) {
  return (
    <img
      className="wr-invertocat"
      src={brandConfig.assets.invertocatWhite}
      alt={decorative ? '' : 'GitHub'}
      width={size}
      height={size}
    />
  )
}
