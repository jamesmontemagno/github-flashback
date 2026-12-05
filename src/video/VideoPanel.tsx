import { useCallback } from 'react'
import type { WrappedStats } from '../stats/types.ts'
import type { VideoAspectId } from '../render/index.ts'
import { mainFlavor, setPrepared, videoKey } from '../share/exportStore.ts'
import { buildVideoProject, type VideoKind } from './timeline/index.ts'
import VideoStudio from './VideoStudio.tsx'

const CUTS = [
  { id: 'main', label: 'Full year', hint: 'Your whole year, with your Copilot export folded in' },
  { id: 'copilot', label: 'AI usage only', hint: 'A short cut with just your Copilot or agent usage' },
] as const

export default function VideoPanel({ stats }: { stats: WrappedStats }) {
  const buildProject = useCallback((aspect: VideoAspectId, kind: VideoKind) => buildVideoProject(stats, { aspect, kind }), [stats])
  return (
    <VideoStudio<VideoKind>
      cuts={stats.localCopilot ? CUTS : [CUTS[0]]}
      buildProject={buildProject}
      label={`Your ${stats.year} GitHub Wrapped video`}
      meta={(kind) => ({ username: stats.username, year: stats.year, ...(kind === 'copilot' ? { variant: 'copilot' } : {}) })}
      onExport={(result, aspect, kind) => {
        setPrepared(videoKey(stats.username, stats.year, aspect, kind === 'copilot' ? 'copilot' : mainFlavor(stats)), {
          blob: result.blob, fileName: result.fileName, aspect, source: 'studio',
        })
      }}
    />
  )
}
