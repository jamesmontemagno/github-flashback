/**
 * Swappable brand configuration. Everything that depends on approved assets or legal copy lives here
 * so Brand & Marketing Design can review/replace in one place.
 */
const BASE = import.meta.env.BASE_URL

export const brandConfig = {
  productName: 'GitHub Unwrapped',
  hashtag: '#GitHubUnwrapped',
  /**
   * Brand & Marketing signed off on the official look, so this is off. Forks that are not GitHub-hosted should
   * flip it back on to show `disclaimer` instead of the plain trademark notice.
   */
  showUnofficialDisclaimer: false,
  disclaimer:
    'GitHub Unwrapped is a community project and is not an official GitHub product yet. GitHub, the Invertocat and Mona Sans are trademarks of GitHub, Inc.',
  /** Always shown in the footer and the Brand section of About. */
  trademarkNotice: 'GitHub, the Invertocat and Mona Sans are trademarks of GitHub, Inc.',
  /** Public URL used in share text; overridden at build time via VITE_SITE_URL. */
  siteUrl: (import.meta.env.VITE_SITE_URL as string | undefined) ?? 'https://jamesmontemagno.github.io/wrapped/',
  assets: {
    invertocatWhite: `${BASE}brand/GitHub_Invertocat_White.svg`,
    invertocatBlack: `${BASE}brand/GitHub_Invertocat_Black.svg`,
    invertocatWhiteClearspace: `${BASE}brand/GitHub_Invertocat_White_Clearspace.svg`,
    lockupWhite: `${BASE}brand/GitHub_Lockup_White.svg`,
    lockupBlack: `${BASE}brand/GitHub_Lockup_Black.svg`,
    /**
     * Mascot art slots. `monaPearl` is the Copilot 3D head GitHub Brand approved for this project (artwork from
     * DanWahlin/agent-buddy `characters/copilot`; the animated face is drawn in render/copilotHead.ts). Renderers
     * MUST still handle null by drawing a graphic fallback.
     */
    monaPearl: `${BASE}brand/copilot-head.png` as string | null,
    monaDefault: null as string | null,
  },
  fonts: {
    sans: { family: 'Mona Sans', url: `${BASE}fonts/MonaSansVF-wdth-wght-opsz.woff2` },
    mono: { family: 'Mona Sans Mono', url: `${BASE}fonts/MonaSansMonoVF-wght.woff2` },
  },
} as const

export type BrandConfig = typeof brandConfig
