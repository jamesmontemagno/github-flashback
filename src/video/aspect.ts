import type { VideoAspectId } from '../render/types.ts'

/** 16:9 on desktop, 9:16 on phones (narrow screens or touch-only devices). */
export function defaultVideoAspect(): VideoAspectId {
  if (typeof matchMedia !== 'function') return 'landscape'
  const mobile = matchMedia('(max-width: 767px)').matches || matchMedia('(pointer: coarse) and (hover: none)').matches
  return mobile ? 'vertical' : 'landscape'
}
