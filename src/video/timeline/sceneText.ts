import { boostModel, yearsModel } from '../../cards/mediaModel.ts'
import { localHighlights, usageBrand } from '../../copilotCli/blend.ts'
import { chronotype, peakSlot, weekendShare } from '../../copilotCli/derive.ts'
import { activeSurfaces, modelsModel } from '../../copilotCli/mediaModel.ts'
import { chronotypeLine, copilotLine, commentedThreadsLabel } from '../../stats/copy.ts'
import { formatDurationHours, formatLongDate, formatNumber, formatPercent, hourLabel, monthName, weekdayName } from '../../stats/format.ts'
import type { VideoAspectId } from '../../render/types.ts'
import type { WrappedStats } from '../../stats/types.ts'
import type { SceneId, VideoKind } from './cues.ts'

/** Text and values visible in each finished scene, excluding decorative chart axes. */
export function sceneText(stats: WrappedStats, id: SceneId, kind: VideoKind, aspect: VideoAspectId): string[] {
  const t = stats.totals
  const usage = stats.localCopilot
  switch (id) {
    case 'intro':
      return [`@${stats.username}`, `Your ${stats.year} on GitHub`, stats.isPartialYear ? `through ${formatLongDate(stats.through)}` : '']
    case 'totals':
      return [`Your ${stats.year} in contributions`, `${t.contributions.value} contributions`, `${t.commits.value} commits`, `${t.pullRequests.value} pull requests`, `${t.issuesOpened.value} issues opened`, `${t.reviews.value} reviews`, `${t.commentedThreads.value} ${commentedThreadsLabel()}`, `${stats.calendar.activeDays} active days`, [t.commits, t.pullRequests, t.issuesOpened, t.reviews, t.commentedThreads].some((s) => s.provenance === 'sampled' || s.provenance === 'estimated') ? 'estimated from sampled activity' : '']
    case 'busiest': {
      const cal = stats.calendar
      return [cal.busiestDay ? `Busiest day ${cal.busiestDay.count} contributions on ${formatLongDate(cal.busiestDay.date)}` : 'A quiet year. Every great story has a slow chapter', cal.busiestMonth ? `Busiest month ${monthName(cal.busiestMonth.month)}` : '', cal.busiestWeekday ? `Busiest day ${weekdayName(cal.busiestWeekday.weekday, false)}` : '']
    }
    case 'rhythm':
      return ['Your rhythm', stats.timing.chronotype.replaceAll('-', ' '), chronotypeLine(stats), `${formatPercent(stats.calendar.weekendShare, 0)} of your work happened on weekends`, stats.timing.sampleSize > 0 ? `based on ${formatNumber(stats.timing.sampleSize)} timestamped contributions` : '']
    case 'languages':
      return ['Your number one language', stats.languages[0]?.name ?? '', ...stats.languages.slice(0, 5).map((l) => `${l.name} ${formatPercent(l.share, 0)}`)]
    case 'repos': {
      const oss = stats.prs.ossPullRequests.value
      return ['Where you shipped', ...stats.topRepos.slice(0, aspect === 'square' ? 3 : 4).map((r) => `${r.fullName} ${r.language ?? ''} ${r.activity} contributions`), oss > 0 ? `${oss} open source PRs ${stats.prs.ossRepos.value} repos` : 'Your repos your rules', ...(stats.collaborators.length ? ['Top collaborators', ...stats.collaborators.slice(0, aspect === 'landscape' ? 4 : 5).map((p) => p.login)] : [])]
    }
    case 'streak': {
      const streak = stats.calendar.longestStreak
      const quiet = stats.calendar.quietestStretch
      return ['Longest streak', `${streak.days} days in a row`, streak.start && streak.end ? `${formatLongDate(streak.start)} ${formatLongDate(streak.end)}` : '', stats.yearOverYear?.deltaPct != null ? `${formatPercent(Math.abs(stats.yearOverYear.deltaPct), 0)} vs ${stats.yearOverYear.previousYear}` : '', quiet.days > 0 && streak.days > 0 ? `Quietest stretch ${quiet.days} days. Even streaks need rest.` : '']
    }
    case 'years': {
      const m = yearsModel(stats)
      return m ? ['Your years on GitHub', `${m.count} years on GitHub`, `since ${m.firstYear} ${m.lifetime} contributions`, 'Contributions per year', `Biggest year ${m.peak.year} ${m.peak.total}`, m.delta ? `${stats.year} ${formatPercent(Math.abs(m.delta.pct), 0)} vs ${m.delta.previousYear}` : m.selected >= 0 && stats.year !== m.peak.year ? `${stats.year} ${m.entries[m.selected]?.total}` : ''] : []
    }
    case 'prs': {
      const p = stats.prs
      const facts = [
        p.fastestMerge && `Fastest merge ${formatDurationHours(p.fastestMerge.hours)} ${p.fastestMerge.repo} ${p.fastestMerge.number}`,
        p.longestLived && `Longest-lived PR ${formatDurationHours(p.longestLived.hours)} ${p.longestLived.repo} ${p.longestLived.number}`,
        p.hottestThread && `Hottest thread ${p.hottestThread.comments} comments ${p.hottestThread.repo}`,
        t.mergeRate.value != null && `Merge rate ${formatPercent(t.mergeRate.value, 0)} ${t.pullRequestsMerged.value} merged`,
        stats.commitText.topWord ? `Favourite commit word ${stats.commitText.topWord}` : stats.commitText.emoji[0] && `Favourite commit emoji ${stats.commitText.emoji[0].emoji} ${stats.commitText.emoji[0].count} commits`,
      ].filter((fact): fact is string => typeof fact === 'string').slice(0, 4)
      return ['Pull request facts', ...facts, p.fastestMerge ? 'Merge times are measured from PR open to merge' : '']
    }
    case 'boost': {
      const b = boostModel(stats)
      if (!b) return []
      return ['The exact numbers Boost', b.privateContributions !== null ? `Private contributions ${b.privateContributions}` : '', b.lines ? `Lines of code ${b.lines.added ?? ''} added ${b.lines.deleted ?? ''} removed` : '', b.pr ? `Biggest pull request ${b.pr.title} ${b.pr.repo} ${b.pr.additions} ${b.pr.deletions} ${b.pr.changedFiles} files` : '', b.reviews ? `Reviews ${b.reviews.total} total ${b.reviews.approved ?? ''} approved ${b.reviews.changesRequested ?? ''} changes requested ${b.reviews.commented ?? ''} commented` : '', b.reactions !== null ? `${b.reactions} reactions received` : '', b.discussions ? `${b.discussions.answered || b.discussions.started} discussions ${b.discussions.answered ? 'answered' : 'started'}` : '']
    }
    case 'copilot': {
      const cp = stats.copilot
      const high = usage ? localHighlights(usage) : null
      return ['Your year with Copilot', cp.archetype.title, cp.archetype.tagline || copilotLine(stats), ...(high ? [`${high.prompts} prompts ${high.sessions} sessions`, `${high.tokens} tokens ${high.modelCalls} model calls`, cp.codingAgentPrs.value > 0 ? `${cp.codingAgentPrs.value} agent PRs ${cp.codingAgentPrsMerged.value} merged` : `${high.activeDays} active days with ${usageBrand(usage)}`, high.topModel ? `${high.topModel.label} top model ${high.topModel.requests} calls` : '', `From your own ${usageBrand(usage)} usage. It never left this device.`] : [`${cp.codingAgentPrs.value} agent PRs ${cp.codingAgentPrsMerged.value} merged`, `${cp.reviewedByCopilot.value} PRs reviewed by Copilot`, `${cp.coAuthoredCommits.value} co-authored commits detected`, cp.premium ? `${cp.premium.totalRequests} premium requests` : '', 'Co-authored commits are detected from commit trailers'])]
    }
    case 'copilotOpen':
      return usage ? [`@${stats.username}`, `Your ${stats.year} with ${usageBrand(usage)}`, `${localHighlights(usage).prompts} prompts ${localHighlights(usage).tokens} tokens`] : []
    case 'copilotSurfaces': {
      const surfaces = usage ? activeSurfaces(usage) : []
      return surfaces.length ? ['Your home base', surfaces[0].label, `${surfaces[0].prompts} prompts ${surfaces[0].sessions} sessions`, ...surfaces.map((s) => `${s.label} ${formatPercent(s.share, 0)}`), `${surfaces.reduce((sum, s) => sum + s.tokens, 0)} tokens across ${surfaces.length} surfaces`] : []
    }
    case 'copilotModels': {
      const m = usage ? modelsModel(usage, 5) : null
      return m ? ['Your go-to model', m.top.label, `${formatPercent(m.top.share, 0)} of ${m.calls} model calls`, `${m.count} models in your rotation`, ...m.rows.map((r) => `${r.label} ${r.calls}`), `${m.tokens} tokens moved through your models`] : []
    }
    case 'copilotRhythm': {
      if (!usage) return []
      const tone = chronotype(usage.hours)
      const peak = peakSlot(usage.hours)
      const title = tone.kind === 'night-owl' ? 'Night owl' : tone.kind === 'early-bird' ? 'Early bird' : tone.kind === 'daytime' ? 'Daytime coder' : 'Still finding your rhythm'
      const line = tone.kind === 'night-owl' ? `${Math.round(tone.share * 100)}% of your prompts landed after 10 PM.` : tone.kind === 'early-bird' ? `${Math.round(tone.share * 100)}% of your prompts came before 9 AM.` : 'Most of your prompts land in the middle of the day.'
      return [`Your ${usageBrand(usage)} rhythm`, title, line, `${formatPercent(weekendShare(usage.hours), 0)} of your prompts landed on weekends`, peak ? `Sweet spot ${weekdayName(peak.weekday)}s around ${hourLabel(peak.hour)}` : '']
    }
    case 'archetype':
      return ['You are', stats.archetype.title, stats.archetype.tagline, ...stats.archetype.evidence.slice(0, 3)]
    case 'outro':
      return ['GitHub Flashback', `@${stats.username}`, 'Get yours', ...(kind === 'copilot' && usage ? [`${localHighlights(usage).prompts} prompts`, `${localHighlights(usage).tokens} tokens`, 'models used', `${localHighlights(usage).activeDays} active days`] : [`${t.contributions.value} contributions`, `${t.commits.value} commits`, `${stats.calendar.longestStreak.days} best streak`, `${stats.languages[0]?.name ?? ''} top language`])]
  }
}
