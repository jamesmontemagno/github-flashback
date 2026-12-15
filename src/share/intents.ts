/**
 * Pure helpers that turn the share text + deep link into each network's composer URL.
 * Nothing here adds data: an intent contains exactly the text and link it is given.
 */

export type NetworkId = 'x' | 'linkedin' | 'bluesky' | 'threads' | 'mastodon'

export interface NetworkInfo {
  id: NetworkId
  label: string
  /** Max length the composer accepts (null = the composer takes no text). */
  limit: number | null
  /** The composer cannot take an image via URL, so we copy it to the clipboard for pasting. */
  imagePaste: boolean
  /** Short description of how the limit is measured. */
  limitNote: string
}

export const networks: Record<NetworkId, NetworkInfo> = {
  x: { id: 'x', label: 'X', limit: 280, imagePaste: true, limitNote: 'Links count as 23 characters' },
  linkedin: { id: 'linkedin', label: 'LinkedIn', limit: null, imagePaste: false, limitNote: 'LinkedIn shares the link only' },
  bluesky: { id: 'bluesky', label: 'Bluesky', limit: 300, imagePaste: true, limitNote: '300 characters' },
  threads: { id: 'threads', label: 'Threads', limit: 500, imagePaste: true, limitNote: '500 characters' },
  mastodon: { id: 'mastodon', label: 'Mastodon', limit: 500, imagePaste: true, limitNote: '500 characters on most servers' },
}

export const networkIds: NetworkId[] = ['x', 'linkedin', 'bluesky', 'threads', 'mastodon']

const X_URL_WEIGHT = 23
const URL_RE = /https?:\/\/[^\s]+/g

const segmenter: Intl.Segmenter | null = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null

export function graphemes(text: string): string[] {
  return segmenter ? Array.from(segmenter.segment(text), (s) => s.segment) : Array.from(text)
}

/** X weights most characters 1 and everything outside the Latin-ish ranges (CJK, emoji) 2. */
function xCharWeight(codePoint: number): number {
  if (codePoint <= 4351 || (codePoint >= 8192 && codePoint <= 8205) || (codePoint >= 8208 && codePoint <= 8223) || (codePoint >= 8242 && codePoint <= 8247)) return 1
  return 2
}

function xWeighted(text: string): number {
  let total = 0
  let last = 0
  const add = (chunk: string) => {
    for (const ch of chunk) total += xCharWeight(ch.codePointAt(0) ?? 0)
  }
  for (const m of text.matchAll(URL_RE)) {
    add(text.slice(last, m.index))
    total += X_URL_WEIGHT
    last = (m.index ?? 0) + m[0].length
  }
  add(text.slice(last))
  return total
}

/** Length as the network's composer counts it. */
export function measure(network: NetworkId, text: string): number {
  if (network === 'x') return xWeighted(text)
  if (network === 'mastodon') {
    let total = 0
    let last = 0
    for (const m of text.matchAll(URL_RE)) {
      total += graphemes(text.slice(last, m.index)).length + X_URL_WEIGHT
      last = (m.index ?? 0) + m[0].length
    }
    return total + graphemes(text.slice(last)).length
  }
  return graphemes(text).length
}

/**
 * Shortens `body` (never touching `tail`, the link) until `body + tail` fits. Cuts at a word boundary so hashtags and
 * URLs are never split, and on grapheme boundaries so emoji are never broken.
 */
function fitBody(network: NetworkId, body: string, tail: string, limit: number): string {
  const join = (b: string) => (tail ? `${b} ${tail}`.trim() : b)
  if (measure(network, join(body)) <= limit) return body
  const parts = graphemes(body)
  let end = parts.length
  while (end > 0 && measure(network, join(`${parts.slice(0, end).join('').trimEnd()}…`)) > limit) end--
  let cut = parts.slice(0, end).join('')
  // Back off to the last whitespace unless the whole remainder is one word.
  const midWord = end < parts.length && !/\s/.test(parts[end] as string) && !/\s$/.test(cut)
  const lastSpace = cut.search(/\s\S*$/)
  if (midWord && lastSpace > 0) cut = cut.slice(0, lastSpace)
  cut = cut.trimEnd()
  return cut ? `${cut}…` : ''
}

export interface IntentInput {
  /** Share text. It normally already ends with the link. */
  text: string
  /** Link to share. */
  url: string
  /** Optional wording to keep immediately before the trailing URL when shortening the post. */
  urlLead?: string
  /** Mastodon only: the user's instance host, already validated. */
  instance?: string
}

export interface NetworkIntent {
  /** Composer URL to open, or null when it cannot be built (Mastodon without a valid instance). */
  href: string | null
  /** The final post text (including the link when the composer takes one in the text). */
  text: string
  length: number
  limit: number | null
  truncated: boolean
}

const q = (key: string, value: string) => `${key}=${encodeURIComponent(value)}`

export function buildNetworkIntent(network: NetworkId, input: IntentInput): NetworkIntent {
  const url = input.url.trim()
  const raw = input.text.trim()
  const info = networks[network]
  const hasUrl = url !== '' && raw.includes(url)
  const full = hasUrl || url === '' ? raw : `${raw} ${url}`.trim()
  // When the link sits at the very end we can pass it separately and shorten only the prose.
  const trailing = url !== '' && full.endsWith(url)
  const body = trailing ? full.slice(0, full.length - url.length).trim() : full
  const lead = trailing ? input.urlLead?.trim() ?? '' : ''
  const tail = trailing ? [lead, url].filter(Boolean).join(' ') : ''
  const limit = info.limit
  const fitted = limit === null ? body : fitBody(network, body, tail, limit)
  const text = tail ? `${fitted} ${tail}`.trim() : fitted
  const base = { text, length: measure(network, text), limit, truncated: fitted !== body }

  switch (network) {
    case 'x':
      return { ...base, href: `https://x.com/intent/post?${[q('text', trailing ? `${fitted} ${lead}`.trim() : text), trailing ? q('url', url) : ''].filter(Boolean).join('&')}` }
    case 'linkedin':
      return { ...base, text: url || raw, length: url.length, href: `https://www.linkedin.com/sharing/share-offsite/?${q('url', url)}` }
    case 'bluesky':
      return { ...base, href: `https://bsky.app/intent/compose?${q('text', text)}` }
    case 'threads':
      return { ...base, href: `https://www.threads.net/intent/post?${q('text', text)}` }
    case 'mastodon': {
      const host = input.instance ? normalizeInstance(input.instance) : null
      return { ...base, href: host ? `https://${host}/share?${q('text', text)}` : null }
    }
  }
}

const LABEL_RE = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/

/** Lower-cased host if `input` is a bare hostname such as "mastodon.social"; otherwise null (no scheme, path, port, spaces). */
export function normalizeInstance(input: string): string | null {
  const host = input.trim().toLowerCase()
  if (!host || host.length > 253) return null
  const labels = host.split('.')
  if (labels.length < 2) return null
  if (!labels.every((l) => LABEL_RE.test(l))) return null
  const tld = labels[labels.length - 1] as string
  if (!/^(?:[a-z]{2,}|xn--[a-z0-9-]+)$/.test(tld)) return null
  return host
}

export const MASTODON_STORAGE_KEY = 'github-wrapped:share:mastodon-instance'
