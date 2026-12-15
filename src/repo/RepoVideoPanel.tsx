import { useCallback } from 'react'
import { TrackDisclosure } from '../app/components/TrackDisclosure.tsx'
import type { VideoAspectId } from '../render/types.ts'
import VideoStudio from '../video/VideoStudio.tsx'
import type { RepoStats } from './types.ts'
import { buildRepoVideoProject } from './video.ts'
import { contributorCredits, creditName, SHUFFLED_CREDITS_NOTE } from './credits.ts'
import { creditNote, type RepoVideoKind } from './videoPlan.ts'

const CUTS = [
  { id: 'recap', label: 'Repo recap', hint: 'The year in instant photos, ending with contributor thanks' },
  { id: 'thanks', label: 'Contributor thanks', hint: 'A photo album for the people who built it' },
] as const

export default function RepoVideoPanel({ stats }: { stats: RepoStats }) {
  const buildProject = useCallback((aspect: VideoAspectId, kind: RepoVideoKind) => buildRepoVideoProject(stats, { aspect, kind }), [stats])
  const people = contributorCredits(stats)
  const ranked = people[0]?.rank !== undefined
  const List = ranked ? 'ol' : 'ul'
  return (
    <>
      <VideoStudio<RepoVideoKind>
        cuts={CUTS}
        buildProject={buildProject}
        label={`${stats.repo.fullName}'s ${stats.year} repository video`}
        meta={(kind) => ({ username: `${stats.repo.owner}-${stats.repo.name}`, year: stats.year, variant: `repo-${kind}` })}
      />
      <p className="wr-muted rp-wall__note">
        {creditNote(stats)}. {ranked ? 'Up to two pages rank contributors by recorded commits; ties share a rank. Portrait sizes don’t reflect rank.'
          : people.length > 0 && SHUFFLED_CREDITS_NOTE}
        {' '}The group shot shows everyone on the list with a photo or initial, plus the total when known.
        GitHub Copilot is included when it helped; other bots are excluded. The recap is at most 45 seconds and the thank-you cut at most 20.
      </p>
      {people.length > 0 && (
        <TrackDisclosure title={`Read all ${people.length} contributor credits`} icon="users">
          <List className="rp-video-credits" aria-label={ranked ? 'Contributors ranked by recorded commits' : 'Contributors in random order'}>
            {people.map((p) => <li key={p.login} value={p.rank}>{creditName(p)}</li>)}
          </List>
        </TrackDisclosure>
      )}
    </>
  )
}
