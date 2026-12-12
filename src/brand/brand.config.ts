/**
 * Swappable brand configuration. GitHub Flashback is an independent, unofficial project: everything that names the
 * product, its author, or its legal copy lives here so it can be changed in one place.
 */
import { publicSite, siteName } from './site.ts'

const BASE = import.meta.env.BASE_URL
const REPOSITORY = 'jamesmontemagno/github-flashback'

export const brandConfig = {
  productName: siteName,
  /** The name without the "GitHub" prefix, for tight spaces (card wordmark, nav). */
  shortName: 'Flashback',
  hashtag: '#GitHubFlashback',
  /** Prefix for every downloaded file: `github-flashback-<user>-2026.zip`. */
  fileSlug: 'github-flashback',
  tagline: 'Rewind your year on GitHub.',
  author: { name: 'James Montemagno', url: 'https://github.com/jamesmontemagno' },
  company: 'Refractored LLC',
  copyrightYear: 2026,
  builtWith: { name: 'GitHub Copilot', url: 'https://github.com/features/copilot' },
  /** Where the source lives. Shown as a "View on GitHub" link, never as the product's own logo. */
  repoUrl: `https://github.com/${REPOSITORY}`,
  rawRepoUrl: `https://raw.githubusercontent.com/${REPOSITORY}/main`,
  /** Always shown on the site and in About: this project is independent of GitHub, Inc. */
  unofficialNotice:
    'GitHub Flashback is an independent, unofficial community project. It is not affiliated with, endorsed by, or sponsored by GitHub, Inc.',
  privateActivityNotice: 'Organization policies or GitHub Enterprise settings may limit which private contributions appear.',
  /** Always shown in the footer and the Brand section of About. */
  trademarkNotice:
    'GitHub, the Invertocat, Octocat, and GitHub Copilot are trademarks of GitHub, Inc., used here only to refer to GitHub.',
  ...publicSite(import.meta.env.VITE_SITE_URL),
  assets: {
    /** The original Flashback rewind mark (the only logo this product owns). */
    mark: `${BASE}brand/flashback-mark.svg`,
    /**
     * GitHub's unmodified Invertocat. It is used only on the "Sign in with GitHub" and "View on GitHub" controls, to
     * point at GitHub, never as this product's logo.
     */
    invertocatWhite: `${BASE}brand/GitHub_Invertocat_White.svg`,
    invertocatBlack: `${BASE}brand/GitHub_Invertocat_Black.svg`,
    /**
     * The GitHub Copilot 3D head (character artwork from DanWahlin/agent-buddy `characters/copilot`). The sprite is
     * blank-faced; render/copilotHead.ts draws the blinking eyes. Renderers fall back to the Copilot octicon
     * (`brand/copilotMark.ts`) when it is null or fails to load.
     */
    copilotHead: `${BASE}brand/copilot-head.png` as string | null,
    /** Mona mascot art slot. Renderers MUST handle null by drawing a graphic fallback. */
    monaDefault: null as string | null,
  },
  fonts: {
    sans: { family: 'Geist', url: `${BASE}fonts/Geist-Variable.woff2` },
    mono: { family: 'Geist Mono', url: `${BASE}fonts/GeistMono-Variable.woff2` },
  },
} as const

export type BrandConfig = typeof brandConfig
