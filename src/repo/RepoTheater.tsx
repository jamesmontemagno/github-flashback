import { useMemo } from 'react'
import { ProjectTheater } from '../video/VideoTheater.tsx'
import { theaterAspect } from '../video/theaterPrefs.ts'
import { buildRepoVideoProject } from './video.ts'
import type { RepoStats } from './types.ts'

export default function RepoTheater({ stats, onClose }: { stats: RepoStats; onClose: () => void }) {
  const project = useMemo(() => buildRepoVideoProject(stats, { kind: 'recap', aspect: theaterAspect() }), [stats])
  return <ProjectTheater project={project} year={stats.year} repo={stats.repo.fullName} onClose={onClose} />
}
