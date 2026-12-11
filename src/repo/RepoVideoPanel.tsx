import { useCallback } from 'react'
import { TrackDisclosure } from '../app/components/TrackDisclosure.tsx'
import type { VideoAspectId } from '../render/types.ts'
import VideoStudio from '../video/VideoStudio.tsx'
import type { RepoStats } from './types.ts'
import { buildRepoVideoProject } from './video.ts'
import { creditName, creditNote, rankedCredits, type RepoVideoKind } from './videoPlan.ts'

const CUTS = [
  { id: 'recap', label: 'Repo recap', hint: 'The year in code, ending with contributor thanks' },
  { id: 'thanks', label: 'Contributor thanks', hint: 'A separate thank-you video for the community' },
] as const

export default function RepoVideoPanel({ stats }: { stats: RepoStats }) {
  const buildProject = useCallback((aspect: VideoAspectId, kind: RepoVideoKind) => buildRepoVideoProject(stats, { aspect, kind }), [stats])
  const people = rankedCredits(stats)
  return (
    <>
      <VideoStudio<RepoVideoKind>
        cuts={CUTS}
        buildProject={buildProject}
        label={`${stats.repo.fullName}'s ${stats.year} repository video`}
        meta={(kind) => ({ username: `${stats.repo.owner}-${stats.repo.name}`, year: stats.year, variant: `repo-${kind}` })}
      />
      <p className="wr-muted rp-wall__note">
        {creditNote(stats)}. Up to two pages rank contributors by recorded commits; ties share a rank.
        The finale shows everyone on the list with a photo or initial, plus the total when known. Bubble sizes are just for fun.
        GitHub Copilot is included when it helped; other bots are excluded. The recap is at most 45 seconds and the thank-you cut at most 20.
      </p>
      {people.length > 0 && (
        <TrackDisclosure title={`Read all ${people.length} contributor credits`} icon="users">
          <ol className="rp-video-credits" aria-label="Contributors ranked by recorded commits">
            {people.map((p) => <li key={p.login} value={p.rank}>{creditName(p)}</li>)}
          </ol>
        </TrackDisclosure>
      )}
    </>
  )
}
