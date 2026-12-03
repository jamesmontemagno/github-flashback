/**
 * Commit-message word/emoji stats.
 *
 * Rules (all deterministic, documented here so the UI copy can rely on them):
 * - Only the SUBJECT line (first line) is read. Merge commits ("Merge pull request #1…", "Merge branch …") are skipped.
 * - Words are lower-cased runs of letters/digits (starting with a letter); `-`, `_`, `.`, `/` split words.
 * - Conventional-commit types (`fix`, `feat`, `chore`, `docs`…) are KEPT: they are the most honest "commit vocabulary".
 *   Only their `(scope)` and `!` markers disappear. `fix`, `add`, `update`, `wip` are meant to win.
 * - Dropped: English stopwords, URLs, issue refs (#123), commit hashes, `v1`-style versions, single letters,
 *   and any `:shortcode:`.
 * - Each word counts at most once per commit ("fix fix fix" is one `fix`).
 * - A word must appear at least twice to be listed once the sample has 20+ commits (otherwise once is enough).
 * - Emoji are real Unicode emoji plus common gitmoji `:shortcodes:` (mapped to their emoji); counted per occurrence.
 */
import type { RawCommit } from '../../data/types.ts'
import type { CommitTextStats } from '../types.ts'
import { commitSubject } from './shared.ts'

export const MAX_TOP_WORDS = 12
export const MAX_EMOJI = 8

const STOPWORDS = new Set(
  (
    "a about after all also an and any are as at be because been before but by can could did do does don't doesn't " +
    "didn't for from had has have how i if in into is isn't it its just me more most my no not of off on only or " +
    'our out over per so some than that the their them then there these they this those to too under up us via ' +
    "was wasn't we were what when where which while who why will with without would you your"
  ).split(' '),
)

const GITMOJI: Record<string, string> = {
  sparkles: '✨',
  bug: '🐛',
  fire: '🔥',
  memo: '📝',
  rocket: '🚀',
  tada: '🎉',
  art: '🎨',
  zap: '⚡',
  recycle: '♻️',
  white_check_mark: '✅',
  construction: '🚧',
  lipstick: '💄',
  wrench: '🔧',
  hammer: '🔨',
  bookmark: '🔖',
  lock: '🔒',
  arrow_up: '⬆️',
  arrow_down: '⬇️',
  pencil2: '✏️',
  truck: '🚚',
  package: '📦',
  heavy_plus_sign: '➕',
  heavy_minus_sign: '➖',
  rotating_light: '🚨',
  green_heart: '💚',
  ambulance: '🚑',
  boom: '💥',
  poop: '💩',
  rewind: '⏪',
  bulb: '💡',
  speech_balloon: '💬',
  pushpin: '📌',
  bento: '🍱',
  wastebasket: '🗑️',
  test_tube: '🧪',
  alien: '👽',
  loud_sound: '🔊',
  mute: '🔇',
  page_facing_up: '📄',
  seedling: '🌱',
  mag: '🔍',
  fireworks: '🎆',
  heart: '❤️',
  '+1': '👍',
  pray: '🙏',
  see_no_evil: '🙈',
  coffee: '☕',
  beers: '🍻',
}

const MERGE_SUBJECT = /^merge (?:pull request|branch|remote-tracking branch|tag|commit|changes from|[0-9a-f]{7,40}\b)|^merge .+ into /i
const SHORTCODE = /:([a-z+][a-z0-9_+-]*):/g
const URL_LIKE = /https?:\/\/\S+/g
const CONVENTIONAL_SCOPE = /^([a-z]+)\([^)]*\)(!?):/i
const WORD = /\p{L}[\p{L}\p{N}']*/gu
const HASH_LIKE = /^(?=.*\d)[0-9a-f]{7,40}$/
const VERSION_LIKE = /^v\d+$/
const EMOJI =
  /\p{Extended_Pictographic}[\u{1F3FB}-\u{1F3FF}]?\uFE0F?\u20E3?(?:\u200D\p{Extended_Pictographic}[\u{1F3FB}-\u{1F3FF}]?\uFE0F?)*/gu
// Text-style symbols that Unicode also tags as pictographic; they only count as emoji with an explicit VS16.
const AMBIGUOUS_SYMBOL = /^[\u00A9\u00AE\u203C\u2049\u2122\u2139\u2194-\u21AA\u24C2\u25AA\u25AB\u25B6\u25C0\u25FB-\u25FE\u2934\u2935\u2B05-\u2B07]$/u

export function isMergeCommit(subject: string): boolean {
  return MERGE_SUBJECT.test(subject)
}

/** Lower-cased interesting words in a commit subject (duplicates kept; callers de-duplicate per commit). */
export function extractWords(subject: string): string[] {
  const cleaned = subject
    .replace(URL_LIKE, ' ')
    .replace(SHORTCODE, ' ')
    .replace(CONVENTIONAL_SCOPE, '$1:')
    .replace(/[’‘]/g, "'")
    .replace(EMOJI, ' ')
    .toLowerCase()
  const words: string[] = []
  for (const match of cleaned.matchAll(WORD)) {
    const word = match[0].replace(/'s$/, '').replace(/'+$/, '')
    if (word.length < 2 || STOPWORDS.has(word) || HASH_LIKE.test(word) || VERSION_LIKE.test(word)) continue
    words.push(word)
  }
  return words
}

interface EmojiEntry {
  emoji: string
  count: number
}

function collectEmoji(subject: string, into: Map<string, EmojiEntry>): void {
  const add = (emoji: string) => {
    const key = emoji.replace(/\uFE0F/g, '')
    const entry = into.get(key)
    if (!entry) into.set(key, { emoji, count: 1 })
    else {
      entry.count += 1
      if (emoji.includes('\uFE0F') && !entry.emoji.includes('\uFE0F')) entry.emoji = emoji
    }
  }
  for (const match of subject.matchAll(EMOJI)) {
    const emoji = match[0]
    if (AMBIGUOUS_SYMBOL.test(emoji)) continue
    add(emoji)
  }
  for (const match of subject.matchAll(SHORTCODE)) {
    const emoji = GITMOJI[match[1] as string]
    if (emoji) add(emoji)
  }
}

export function computeCommitText(commits: readonly RawCommit[]): CommitTextStats {
  const wordCounts = new Map<string, number>()
  const emojiCounts = new Map<string, EmojiEntry>()
  let sampleSize = 0

  for (const commit of commits) {
    const subject = commitSubject(commit.message)
    if (subject === '' || isMergeCommit(subject)) continue
    sampleSize++
    for (const word of new Set(extractWords(subject))) wordCounts.set(word, (wordCounts.get(word) ?? 0) + 1)
    collectEmoji(subject, emojiCounts)
  }

  const minCount = sampleSize >= 20 ? 2 : 1
  const topWords = [...wordCounts.entries()]
    .filter(([, count]) => count >= minCount)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'en'))
    .slice(0, MAX_TOP_WORDS)
    .map(([word, count]) => ({ word, count }))

  const emoji = [...emojiCounts.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, MAX_EMOJI)
    .map(({ emoji: e, count }) => ({ emoji: e, count }))

  return { sampleSize, topWords, topWord: topWords[0]?.word ?? null, emoji }
}
