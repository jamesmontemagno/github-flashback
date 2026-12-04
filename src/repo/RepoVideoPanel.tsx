import { useCallback } from 'react'
import type { VideoAspectId } from '../render/types.ts'
import VideoStudio from '../video/VideoStudio.tsx'
import type { RepoStats } from './types.ts'
import { buildRepoVideoProject } from './video.ts'
import { creditName, creditNote, creditPeople, type RepoVideoKind } from './videoPlan.ts'

const CUTS = [
  { id: 'recap', label: 'Repo recap', hint: 'The year in code, ending with contributor thanks' },
  { id: 'thanks', label: 'Contributor thanks', hint: 'A separate thank-you video for the community' },
] as const

export default function RepoVideoPanel({ stats }: { stats: RepoStats }) {
  const buildProject = useCallback((aspect: VideoAspectId, kind: RepoVideoKind) => buildRepoVideoProject(stats, { aspect, kind }), [stats])
  const people = creditPeople(stats)
  return (
    <>
      <VideoStudio<RepoVideoKind>
        cuts={CUTS}
        buildProject={buildProject}
        label={`${stats.repo.fullName}'s ${stats.year} repository video`}
        meta={(kind) => ({ username: `${stats.repo.owner}-${stats.repo.name}`, year: stats.year, variant: `repo-${kind}` })}
      />
      <p className="wr-muted rp-wall__note">{creditNote(stats)}. Every available profile is credited alphabetically, not ranked. GitHub Copilot is credited when it helped; other bot accounts are excluded. Longer lists make longer videos.</p>
      {people.length > 0 && (
        <details className="rp-chart__data">
          <summary>Read all {people.length} contributor credits</summary>
          <p className="wr-muted">{people.map(creditName).join(', ')}</p>
        </details>
      )}
    </>
  )
}
