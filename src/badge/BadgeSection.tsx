import { Heading } from '@primer/react-brand/esm'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Icon } from '../app/components/icons.tsx'
import { ExternalLink, Section } from '../app/dashboard/common.tsx'
import { useReducedMotion } from '../app/hooks.ts'
import { CardOptionChips } from '../cards/CardOptionChips.tsx'
import type { WrappedStats } from '../stats/types.ts'
import type { BadgeArt } from './artwork.ts'
import { copyText, downloadSvg, downloadSvgs, svgByteSize, svgDataUrl } from './browser.ts'
import {
  PROFILE_README_DOCS_URL,
  badgeFilename,
  markdownSnippet,
  pictureSnippet,
  profileRepoUrl,
} from './snippets.ts'
import { collectFacts } from './summary.ts'
import { renderBadge } from './svg.ts'
import type { BadgeLayout, BadgeTheme, RenderedBadge } from './svg.ts'
import './badge.css'

type ReadmeMode = 'dark' | 'light'
type PreviewMode = 'pair' | ReadmeMode
type Design = 'classic' | BadgeArt
type Format = 'picture' | 'markdown'

const LAYOUTS: { value: BadgeLayout; label: string }[] = [
  { value: 'card', label: 'Card' },
  { value: 'wide', label: 'Wide' },
  { value: 'pill', label: 'Pill' },
]
const DESIGNS: { value: Design; label: string }[] = [
  { value: 'classic', label: 'Classic' },
  { value: 'sunset', label: 'Sunset' },
  { value: 'vhs', label: 'VHS tape' },
  { value: 'polaroid', label: 'Polaroid' },
]
const PREVIEWS: { value: PreviewMode; label: string }[] = [
  { value: 'pair', label: 'Light & dark' },
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
]
const FORMATS: { value: Format; label: string }[] = [
  { value: 'picture', label: 'Light + dark' },
  { value: 'markdown', label: 'Markdown' },
]

function CopyIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="9" y="9" width="11" height="11" rx="2.2" />
      <path d="M15 9V6.2A2.2 2.2 0 0 0 12.8 4H6.2A2.2 2.2 0 0 0 4 6.2v6.6A2.2 2.2 0 0 0 6.2 15H9" />
    </svg>
  )
}

const fileIcons = { dark: 'moon', light: 'sun', sunset: 'sun', vhs: 'play', polaroid: 'image' } as const

function Step({ title, children }: { title: string; children: ReactNode }) {
  return (
    <li className="bd-step">
      <Heading as="h3" size="6" className="bd-step__title">{title}</Heading>
      {children}
    </li>
  )
}

/** A stand-in for a profile README page, so the badge is previewed where it will live. */
function ReadmeMock(props: { theme: ReadmeMode; badge: RenderedBadge; alt: string; login: string; layout: BadgeLayout }) {
  const { theme, badge, alt, login, layout } = props
  const src = useMemo(() => svgDataUrl(badge.svg), [badge.svg])
  return (
    <figure className="bd-mock" data-theme={theme}>
      <div className="bd-mock__bar" aria-hidden="true">
        <Icon name="repo" size={16} />
        <span className="bd-mock__path">
          {login} / <strong>{login}</strong>
        </span>
        <span className="bd-mock__file">README.md</span>
      </div>
      <div className="bd-mock__body">
        <p className="bd-mock__hello" aria-hidden="true">
          Hi, I’m @{login} <span>👋</span>
        </p>
        <div className="bd-mock__line bd-mock__line--w80" aria-hidden="true" />
        <div className="bd-mock__line bd-mock__line--w55" aria-hidden="true" />
        <div className="bd-mock__badge">
          <img src={src} alt={alt} width={badge.width} height={badge.height} decoding="async" />
          {layout === 'pill' && (
            <>
              <span className="bd-mock__ghost" aria-hidden="true" />
              <span className="bd-mock__ghost bd-mock__ghost--short" aria-hidden="true" />
            </>
          )}
        </div>
        <div className="bd-mock__line bd-mock__line--w70" aria-hidden="true" />
        <div className="bd-mock__line bd-mock__line--w40" aria-hidden="true" />
      </div>
      <figcaption className="bd-mock__cap">{theme === 'dark' ? 'Dark mode README' : 'Light mode README'}</figcaption>
    </figure>
  )
}

/** README badge chapter: preview, download, copy-paste snippets, and the three steps to publish it. */
export function BadgeSection({ stats }: { stats: WrappedStats }) {
  const [layout, setLayout] = useState<BadgeLayout>('card')
  const [design, setDesign] = useState<Design>('classic')
  const [preview, setPreview] = useState<PreviewMode>('pair')
  const [classicFormat, setClassicFormat] = useState<Format>('picture')
  const [copilot, setCopilot] = useState(true)
  const [animate, setAnimate] = useState(false)
  const [link, setLink] = useState(true)
  const [status, setStatus] = useState('')
  const [copiedSnippet, setCopiedSnippet] = useState('')
  const tick = useRef(0)
  const codeRef = useRef<HTMLPreElement>(null)

  const facts = useMemo(() => collectFacts(stats, copilot), [stats, copilot])
  const canShimmer = layout !== 'pill' && facts.heat?.cells.some((cell) => cell.level > 0)
  const pausePreview = useReducedMotion() && animate && canShimmer
  const hasCopilot = useMemo(() => collectFacts(stats, true).copilot !== null, [stats])
  const badges = useMemo(() => {
    const file = (theme: BadgeTheme) => {
      const options = { theme, layout, copilot }
      const badge = renderBadge(stats, { ...options, animate })
      // An embedded SVG may not inherit the page's motion preference. Keep the download as selected.
      const image = pausePreview ? renderBadge(stats, options) : badge
      return { theme, badge, image, filename: badgeFilename(facts.year, layout, theme), bytes: svgByteSize(badge.svg) }
    }
    if (design === 'classic') return { dark: file('dark'), light: file('light') }
    const artwork = file(design)
    return { dark: artwork, light: artwork }
  }, [stats, layout, design, copilot, animate, pausePreview, facts.year])

  const classic = design === 'classic'
  const files = classic ? [badges.dark, badges.light] : [badges.dark]
  const format = classic ? classicFormat : 'markdown'
  const markdownFile = badges[preview === 'dark' ? 'dark' : 'light']
  const snippet = useMemo(
    () =>
      format === 'picture'
        ? pictureSnippet(stats, { layout, link, copilot })
        : markdownSnippet(stats, markdownFile.theme, { layout, link, copilot }),
    [stats, layout, link, copilot, format, markdownFile.theme],
  )
  const usedFiles = format === 'picture' ? files : [markdownFile]
  const copied = copiedSnippet === snippet

  useEffect(() => {
    if (!copiedSnippet) return
    const id = setTimeout(() => setCopiedSnippet(''), 2200)
    return () => clearTimeout(id)
  }, [copiedSnippet])

  const announce = (message: string) => {
    tick.current += 1
    // A trailing zero-width space makes a repeated message count as a change for screen readers.
    setStatus(tick.current % 2 === 0 ? message : `${message}\u200b`)
  }

  const onCopy = async () => {
    const ok = await copyText(snippet)
    if (ok) {
      setCopiedSnippet(snippet)
      announce(`Copied the ${format === 'picture' ? '<picture>' : 'Markdown'} snippet. Paste it into README.md.`)
      return
    }
    const node = codeRef.current
    const selection = window.getSelection()
    if (node && selection) {
      const range = document.createRange()
      range.selectNodeContents(node)
      selection.removeAllRanges()
      selection.addRange(range)
    }
    announce('Couldn’t copy automatically. The snippet is selected, so press Ctrl+C (or ⌘C).')
  }

  const downloadOne = (file: (typeof files)[number]) => {
    downloadSvg(file.badge.svg, file.filename)
    announce(`Downloading ${file.filename}.`)
  }
  const downloadBoth = () => {
    downloadSvgs(files.map((f) => ({ svg: f.badge.svg, filename: f.filename })))
    announce(`Downloading ${files.map((f) => f.filename).join(' and ')}. If your browser asks, allow multiple downloads.`)
  }

  const repoUrl = profileRepoUrl(stats)
  const shown: ReadmeMode[] = preview === 'pair' ? ['dark', 'light'] : [preview]

  return (
    <Section
      id="badge"
      eyebrow="README badge"
      title="Wear it on your profile"
      lead="A tiny, self-contained SVG for your GitHub profile README."
    >
      <div className="bd">
        <div className="bd-controls" role="group" aria-label="Badge options">
          <CardOptionChips legend="Theme" value={design} options={DESIGNS} onChange={setDesign} />
          <CardOptionChips legend="Layout" value={layout} options={LAYOUTS} onChange={setLayout} />
          <CardOptionChips legend="Preview" value={preview} options={PREVIEWS} onChange={setPreview} />
          <div className="bd-toggles">
            {hasCopilot && (
              <label className="bd-check">
                <input type="checkbox" checked={copilot} onChange={(e) => setCopilot(e.target.checked)} />
                <span>Show my Copilot stat</span>
              </label>
            )}
            {canShimmer && (
              <label className="bd-check">
                <input type="checkbox" checked={animate} onChange={(e) => setAnimate(e.target.checked)} />
                <span>Shimmer</span>
              </label>
            )}
          </div>
        </div>

        {pausePreview && (
          <p className="bd-step__hint" role="status">Reduced motion is on. The preview stays still, but the SVG includes the shimmer.</p>
        )}
        <div className="bd-stage" data-count={shown.length} data-layout={layout}>
          {shown.map((mode) => (
            <ReadmeMock key={mode} theme={mode} badge={badges[mode].image} alt={facts.alt} login={facts.login} layout={layout} />
          ))}
        </div>

        <ol className="bd-steps">
          <Step title="Download">
            <p className="bd-step__text">
              {classic
                ? 'Take both SVGs for a badge that follows the reader’s light or dark theme.'
                : 'One SVG keeps your chosen artwork on both light and dark READMEs.'}
            </p>
            <ul className="bd-files">
              {files.map((file) => (
                <li key={file.theme} className="bd-file">
                  <span className="bd-file__swatch" data-theme={file.theme} aria-hidden="true">
                    <Icon name={fileIcons[file.theme]} size={16} />
                  </span>
                  <code className="bd-file__name">{file.filename}</code>
                  <small className="bd-file__meta">
                    {file.badge.width} × {file.badge.height} · {(file.bytes / 1024).toFixed(1)} KB
                  </small>
                  <button type="button" className="bd-btn bd-btn--small bd-file__btn" onClick={() => downloadOne(file)}>
                    <Icon name="arrow-down" size={16} />
                    <span>
                      Download<span className="wr-sr-only"> {file.theme === 'vhs' ? 'VHS tape' : file.theme} SVG</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {classic && (
              <button type="button" className="bd-btn bd-btn--primary" onClick={downloadBoth}>
                <Icon name="arrow-down" size={18} />
                Download both (dark + light)
              </button>
            )}
          </Step>

          <Step title={`Add to your ${facts.login}/${facts.login} repo`}>
            <p className="bd-step__text">
              That repository’s README is what GitHub shows on your profile. Open it, choose <strong>Add file → Upload files</strong>,
              drop in {classic ? 'the SVG files' : 'the SVG file'}, and commit.
            </p>
            <div className="bd-links">
              <ExternalLink className="bd-btn" href={repoUrl}>
                <Icon name="repo" size={18} />
                Open {facts.login}/{facts.login}
                <Icon name="arrow-up-right" size={16} />
              </ExternalLink>
            </div>
            <p className="bd-step__hint">
              No such repo yet? <ExternalLink href="https://github.com/new">Create it</ExternalLink> as a public repository named exactly{' '}
              <code>{facts.login}</code> with a README.{' '}
              <ExternalLink href={PROFILE_README_DOCS_URL}>GitHub’s guide to profile READMEs</ExternalLink>
            </p>
          </Step>

          <Step title="Paste the snippet into README.md">
            {classic && (
              <CardOptionChips legend="Snippet format" value={format} options={FORMATS} onChange={setClassicFormat} />
            )}
            <pre
              className="bd-code"
              ref={codeRef}
              tabIndex={0}
              role="region"
              aria-label={`${format === 'picture' ? 'HTML picture' : 'Markdown'} snippet`}
            >
              <code>{snippet}</code>
            </pre>
            <div className="bd-tree" role="group" aria-label={`Files in ${facts.login}/${facts.login}`}>
              <p className="bd-tree__root">
                <Icon name="repo" size={16} />
                {facts.login}/{facts.login}
              </p>
              <ul className="bd-tree__list">
                <li className="bd-tree__file bd-tree__file--hot">
                  <span>README.md</span>
                  <em>paste the snippet here</em>
                </li>
                {usedFiles.map((f) => (
                  <li key={f.theme} className="bd-tree__file">
                    <span>{f.filename}</span>
                    <em>from step 1</em>
                  </li>
                ))}
              </ul>
            </div>
            {classic && format === 'markdown' && preview === 'pair' && (
              <p className="bd-step__hint">Markdown points at one file; pick Dark or Light in Preview to choose which.</p>
            )}
            <label className="bd-check">
              <input type="checkbox" checked={link} onChange={(e) => setLink(e.target.checked)} />
              <span>Link the badge to my Flashback page</span>
            </label>
            <button type="button" className="bd-btn bd-btn--primary" onClick={onCopy}>
              {copied ? <Icon name="check" size={18} /> : <CopyIcon />}
              {copied ? 'Copied' : `Copy ${format === 'picture' ? '<picture> snippet' : 'Markdown'}`}
            </button>
          </Step>
        </ol>

        <p className="bd-status" role="status" aria-live="polite">
          {status}
        </p>

        <ul className="bd-notes">
          <li>
            <Icon name="lock" size={16} />
            <span>Made in your browser. Nothing is uploaded and no server ever sees your stats.</span>
          </li>
          <li>
            <Icon name="calendar" size={16} />
            <span>It’s a snapshot: the numbers don’t update on their own. Come back and download again whenever you like.</span>
          </li>
          <li>
            <Icon name="info" size={16} />
            <span>GitHub shows SVGs as plain images, so the badge uses each reader’s system font rather than Geist.</span>
          </li>
          {animate && canShimmer && (
            <li>
              <Icon name="info" size={16} />
              <span>
                Shimmer highlights different active days in the SVG. It’s off by default because some browsers don’t pass
                reduced-motion preferences to README images.
              </span>
            </li>
          )}
          {stats.mode === 'boost' && (
            <li>
              <Icon name="eye" size={16} />
              <span>
                {stats.boost?.includesPrivate === false
                  ? 'Boost is on with private contributions off, so the badge uses public numbers only. It only shows counts and your top language, never repository names.'
                  : 'Boost is on, so some numbers include private activity. The badge only shows counts and your top language, never repository names.'}
              </span>
            </li>
          )}
        </ul>
      </div>
    </Section>
  )
}
