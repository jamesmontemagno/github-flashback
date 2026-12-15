import { useMemo } from 'react'
import { ProjectTheater } from '../video/VideoTheater.tsx'
import { theaterAspect } from '../video/theaterPrefs.ts'
import { repoShareText } from './copy.ts'
import { buildRepoVideoProject } from './video.ts'
import type { RepoStats } from './types.ts'

export default function RepoTheater({ stats, onClose }: { stats: RepoStats; onClose: () => void }) {
  const project = useMemo(() => buildRepoVideoProject(stats, { kind: 'recap', aspect: theaterAspect() }), [stats])
  const exportMeta = useMemo(() => ({ username: `${stats.repo.owner}-${stats.repo.name}`, year: stats.year, variant: 'repo-recap' }), [stats])
  return <ProjectTheater project={project} year={stats.year} repo={stats.repo.fullName} exportMeta={exportMeta}
    shareText={repoShareText(stats)} onClose={onClose} />
}
