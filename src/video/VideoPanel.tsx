import { useCallback, useMemo } from 'react'
import type { WrappedStats } from '../stats/types.ts'
import { usageBrand } from '../copilotCli/blend.ts'
import type { VideoAspectId } from '../render/index.ts'
import { mainFlavor, setPrepared, videoKey } from '../share/exportStore.ts'
import { buildVideoProject, type VideoKind } from './timeline/index.ts'
import VideoStudio, { type VideoCut } from './VideoStudio.tsx'

export default function VideoPanel({ stats }: { stats: WrappedStats }) {
  const buildProject = useCallback((aspect: VideoAspectId, kind: VideoKind) => buildVideoProject(stats, { aspect, kind }), [stats])
  const cuts = useMemo((): readonly [VideoCut<VideoKind>, ...VideoCut<VideoKind>[]] => {
    if (!stats.localCopilot) return [{ id: 'main' as const, label: 'Full year', hint: 'Your whole year' }]
    const brand = usageBrand(stats.localCopilot)
    return [
      { id: 'main' as const, label: 'Full year', hint: `Your whole year, with your ${brand} usage folded in` },
      { id: 'copilot' as const, label: 'AI usage only', hint: `A short cut with just your ${brand} usage` },
    ]
  }, [stats.localCopilot])
  return (
    <VideoStudio<VideoKind>
      cuts={cuts}
      buildProject={buildProject}
      label={`Your ${stats.year} GitHub Unwrapped video`}
      meta={(kind) => ({ username: stats.username, year: stats.year, ...(kind === 'copilot' ? { variant: 'copilot' } : {}) })}
      onExport={(result, aspect, kind) => {
        setPrepared(videoKey(stats.username, stats.year, aspect, kind === 'copilot' ? 'copilot' : mainFlavor(stats)), {
          blob: result.blob, fileName: result.fileName, aspect, source: 'studio',
        })
      }}
    />
  )
}
