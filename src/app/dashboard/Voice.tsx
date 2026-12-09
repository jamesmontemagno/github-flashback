import { Heading } from '@primer/react-brand/esm'
import type { WrappedStats } from '../../stats/types.ts'
import { formatInt, plural } from '../fmt.ts'
import { Icon } from '../components/icons.tsx'
import { CountUp } from '../components/CountUp.tsx'
import { ExternalLink, Face, Quiet, Section } from './common.tsx'

const wordTones = ['green', 'blue', 'purple', 'pink', 'indigo'] as const

function CommitWords({ stats }: { stats: WrappedStats }) {
  const { commitText } = stats
  const words = commitText.topWords.slice(0, 14)
  const max = Math.max(1, ...words.map((w) => w.count))
  const min = Math.min(...words.map((w) => w.count), max)
  const scale = (count: number) => (max === min ? 1 : (count - min) / (max - min))

  return (
    <div className="wr-card wr-words">
      <Heading as="h3" size="6" className="wr-h3">Your commit vocabulary</Heading>
      <p className="wr-muted wr-card__sub">
        {commitText.sampleSize > 0
          ? `The words that showed up most across ${formatInt(commitText.sampleSize)} sampled commit messages.`
          : 'The words you reach for most in commit messages.'}
      </p>
      {words.length === 0 ? (
        <Quiet>No commit messages to read yet. Write a few and your favourite words will show up here.</Quiet>
      ) : (
        <>
          <ul className="wr-cloud" aria-label="Most used commit words">
            {words.map((w, i) => (
              <li
                key={w.word}
                className={`wr-cloud__word tone-${wordTones[i % wordTones.length]}`}
                style={{ fontSize: `${(1 + scale(w.count) * 1.35).toFixed(2)}rem`, ['--i' as string]: i }}
              >
                {w.word}
                <sup aria-hidden="true"><CountUp text={String(w.count)} /></sup>
                <span className="wr-sr-only">, {w.count} times</span>
              </li>
            ))}
          </ul>
          {commitText.topWord && (
            <p className="wr-cloud__foot">
              Your signature word: <strong>“{commitText.topWord}”</strong>
            </p>
          )}
        </>
      )}
      {commitText.emoji.length > 0 && (
        <ul className="wr-emoji" aria-label="Most used commit emoji">
          {commitText.emoji.slice(0, 6).map((e) => (
            <li key={e.emoji} className="wr-emoji__item">
              <span className="wr-emoji__glyph" aria-hidden="true">
                {e.emoji}
              </span>
              <span className="wr-emoji__count">
                <span className="wr-sr-only">{e.emoji} </span><CountUp text={`×${e.count}`} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Collaborators({ stats }: { stats: WrappedStats }) {
  const people = stats.collaborators.slice(0, 6)
  return (
    <div className="wr-card wr-people">
      <Heading as="h3" size="6" className="wr-h3">Your people</Heading>
      <p className="wr-muted wr-card__sub">The folks you reviewed, commented with and built alongside.</p>
      {people.length === 0 ? (
        <Quiet>No collaborators spotted yet. Reviews and shared PRs are how they show up.</Quiet>
      ) : (
        <ul className="wr-peoplelist">
          {people.map((p, i) => (
            <li key={p.login} className="wr-person" style={{ ['--i' as string]: i }}>
              <Face src={p.avatarUrl} label={p.login} size={44} />
              <div className="wr-person__text">
                <ExternalLink href={`https://github.com/${encodeURIComponent(p.login)}`} className="wr-person__name">
                  @{p.login}
                </ExternalLink>
                <span className="wr-hl__sub">
                  <CountUp text={formatInt(p.interactions)} /> {plural(p.interactions, 'interaction')}
                </span>
              </div>
              {i === 0 && (
                <span className="wr-tag wr-tag--accent">
                  <Icon name="heart" size={12} /> Top collaborator
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function VoiceSection({ stats }: { stats: WrappedStats }) {
  return (
    <Section
      id="voice"
      eyebrow="Voice & company"
      title="How you sound, and who you built with"
      lead="Commit messages are tiny diary entries. Here is yours, plus the teammates who made the year better."
    >
      <div className="wr-split wr-split--even">
        <CommitWords stats={stats} />
        <Collaborators stats={stats} />
      </div>
    </Section>
  )
}
