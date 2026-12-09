import { useState, type ReactNode } from 'react'
import { Button, FAQ, Heading, Text } from '@primer/react-brand/esm'
import type { IconName } from '../components/icons.tsx'
import { brandConfig } from '../../brand/brand.config.ts'
import { dataSources } from '../../data/sources.ts'
import { isSignInEnabled } from '../../auth/config.ts'
import { clearCachedData } from '../clearCache.ts'
import { PublicLinksManager } from '../../share/PublicLinksManager.tsx'
import '../styles/about.css'

function ClearCacheButton() {
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle')
  const [found, setFound] = useState(false)
  return (
    <div className="wr-clearcache">
      <div>
        <Heading as="h3" size="6" className="wr-privacy__title">Clear my cached data</Heading>
        <p className="wr-muted">
          Removes the results Unwrapped saved in this browser. Clearing this cache does not remove a published public link; unpublish those under
          Your public links.
        </p>
        <p className="wr-muted" role="status">
          {state === 'done' && (found ? 'Done. Your cached data is gone.' : 'Nothing was cached in this browser.')}
        </p>
      </div>
      <Button
        type="button"
        variant="secondary"
        disabled={state === 'busy'}
        onClick={() => {
          setState('busy')
          void clearCachedData().then((cleared) => {
            setFound(cleared)
            setState('done')
          })
        }}
      >
        Clear cached data
      </Button>
    </div>
  )
}

function Block({
  id,
  title,
  lead,
  children,
}: {
  id: string
  title: string
  lead?: string
  children: React.ReactNode
}) {
  return (
    <FAQ.Item id={id} name={id}>
      <FAQ.Question as="h3">{title}</FAQ.Question>
      <FAQ.Answer>
        {lead && <Text as="p" size="200" variant="muted">{lead}</Text>}
        {children}
      </FAQ.Answer>
    </FAQ.Item>
  )
}

const legend: {
  tone: 'exact' | 'soft' | 'muted'
  icon: IconName
  chip: string
  title: string
  text: string
}[] = [
  {
    tone: 'exact',
    icon: 'check',
    chip: 'Exact',
    title: 'Straight from GitHub',
    text: 'A real total that GitHub or its exact contribution calendar reports. If you check it yourself, it matches. The default calendar is an estimate until you choose the exact one.',
  },
  {
    tone: 'soft',
    icon: 'info',
    chip: '≈ estimated',
    title: 'Worked out from a sample',
    text: 'GitHub only lets us read the first 1,000 search results, so timing, word clouds and top repositories come from a sample of up to 300 items.',
  },
  {
    tone: 'soft',
    icon: 'info',
    chip: 'detected',
    title: 'A signal we spotted',
    text: 'Things GitHub does not count for us, like a Copilot co-author trailer. If the trace is there we find it; if it is not, we cannot.',
  },
  {
    tone: 'muted',
    icon: 'x',
    chip: 'n/a',
    title: 'Not available right now',
    text: 'GitHub throttled us or the data is private. We show a dash instead of guessing.',
  },
]

const privacy: { icon: IconName; title: string; text: string }[] = [
  {
    icon: 'lock',
    title: 'Stats stay in your browser',
    text: 'Stats are fetched and computed inside your browser tab. This build has no sign-in or public share API configured, so public snapshots cannot be uploaded.',
  },
  {
    icon: 'eye',
    title: 'Aggregate totals, not analytics',
    text: 'No cookies, analytics scripts or ad pixels. When sign-in is configured, the site keeps four anonymous totals: authenticated fresh Unwrapped reports, completed Comparisons, Repository Unwrapped reports and newly published public profiles. The counter requests contain only the counter type; the broker briefly verifies your GitHub token but stores no login, lookup target or individual event. Totals are stored in Azure Table Storage and may be missed if the counter service is unavailable.',
  },
  {
    icon: 'globe',
    title: 'Who sees your username',
    text: 'Your GitHub username is sent to api.github.com to read your public profile and activity. If you publish a share link, the username and the small snapshot you approve are also sent to the Unwrapped share API. There are no analytics.',
  },
  {
    icon: 'users',
    title: 'Compare and Repository Unwrapped',
    text: 'Compare loads two public profiles exactly the way a single Unwrapped does, so both usernames go to api.github.com. Repository Unwrapped reads the public data of the repository you enter from api.github.com. Both run in your browser and are not included in public Unwrapped snapshots.',
  },
  {
    icon: 'clock',
    title: 'Cached in your browser',
    text: 'To spare GitHub’s rate limit, finished Unwrapped, Compare and Repository Unwrapped results are saved in your browser’s own storage (IndexedDB) with the time they were fetched. Each one shows how old it is, with a Refresh button. This year’s results are reused until the day they cover ends (at most 24 hours) and past years for 30 days, then fetched again; nothing is kept longer than 90 days. Results counted while signed in are saved under that GitHub account and shown again only when the same account is signed in. Your sign-in itself is never written there. Anyone using this browser profile can read what is saved, so on a shared computer use the button below to clear it all.',
  },
  {
    icon: 'user',
    title: 'Public data by default',
    text: 'We only read what anyone can see on your public profile, using GitHub’s own APIs. That is what most of Unwrapped is built from, and it needs no sign-in. The daily calendar is an estimate built from public search results and is labelled that way.',
  },
  {
    icon: 'bolt',
    title: 'Boost: exact numbers for your own account',
    text: 'Boost adds stats public data cannot provide, such as an exact contribution calendar, lines changed and eligible Copilot usage. It needs “Sign in with GitHub”, which this build does not have set up, so here Unwrapped shows public data only and never asks for a token.',
  },
  {
    icon: 'lock',
    title: 'Why there is no “Sign in with GitHub”',
    text: 'Signing in with GitHub needs a small server to keep a secret, and this build does not have one set up. It reads public data only.',
  },
  {
    icon: 'code',
    title: 'Your Copilot history stays put',
    text: 'If you add a Copilot export (app, CLI or VS Code), you choose a JSON file on your own device. It is read inside this tab and never uploaded or sent anywhere.',
  },
  {
    icon: 'share',
    title: 'Sharing is your call',
    text: 'Videos, images and the profile badge are generated locally in your browser. When public sharing is configured, a public link is only uploaded after you confirm; it contains a small allow-listed snapshot, not the full report. The API checks the snapshot shape and account owner, but cannot independently verify every submitted number. You can unpublish it from Share or under Your public links below.',
  },
]

// With "Sign in with GitHub" configured, the answers below describe sign-in: a tiny token broker exists, sign-in is how
// you start. Builds without it (forks, local dev) are public-data only.
const signInOverrides: Record<string, { title: string; text: string }> = {
  'Cached in your browser': {
    title: 'Cached in your browser',
    text: 'To spare GitHub’s rate limit, finished Unwrapped, Compare and Repository Unwrapped results are saved in your browser’s own storage (IndexedDB) with the time they were fetched. Each one shows how old it is, with a Refresh button. This year’s results are reused until the day they cover ends (at most 24 hours) and past years for 30 days, then fetched again; nothing is kept longer than 90 days. Results counted while signed in are saved under that GitHub account and shown again only when the same account is signed in. Your sign-in itself is never written there. Anyone using this browser profile can read what is saved, so on a shared computer use the button below to clear it all.',
  },
  'Public data by default': {
    title: 'Public data unless it is your own account',
    text: 'For anyone else’s profile we only read what anyone can see publicly, using GitHub’s own APIs. That is what most of Unwrapped is built from. The daily calendar is then an estimate built from public search results and is labelled that way. For your own account, signing in turns it into GitHub’s exact contribution calendar.',
  },
  'Boost: exact numbers for your own account': {
    title: 'Boost: exact numbers for your own account',
    text: 'Signed in, your own Unwrapped adds stats public data cannot provide: an exact contribution calendar, lines changed, PR and review details, discussions, reactions, and eligible Copilot usage. Unwrapped only sends read requests, with the read-only access you approved for the GitHub App. The “Include private contributions” switch is off by default. With it off, only public activity counts; with it on, private contribution counts and permitted private-repository details are added. Private repository names and pull request titles are never shown. The calendar follows your GitHub profile setting, Include private contributions on my profile, which GitHub also applies to your public profile. Your sign-in is held only in this tab’s memory and sent only to api.github.com, and the rate limit is your own account’s allowance.',
  },
  'Stats stay in your browser': {
    title: 'A small server for sign-in and public shares',
    text: 'Your report stats are fetched and computed inside your browser tab. The sign-in broker exchanges GitHub’s one-time code for an access token and keeps no tokens. If you publish a link, a separate API verifies your GitHub identity and stores only the allow-listed public snapshot so visitors can view it without signing in. The site also stores anonymous aggregate counters for authenticated fresh reports and newly published profiles; it does not retain who or what was looked up.',
  },
  'Why there is no “Sign in with GitHub”': {
    title: 'How “Sign in with GitHub” works',
    text: 'Signing in uses a GitHub App with read-only permissions. The access token lives only in this tab’s memory: it never goes into a URL, local storage, a cache or a log, and a reload forgets it. Signing out revokes it with GitHub. The stats counted while signed in stay saved in this browser for your account until you clear them (see “Cached in your browser”). Sign-in fills in your username, but you can still unwrap or compare anyone. Private contributions are only ever counted for your own account, and only when you switch them on. You can review or remove the app any time under Settings → Applications on GitHub.',
  },
}

const privacyWithSignIn = privacy.map((item) => ({
  ...item,
  ...signInOverrides[item.title],
}))

export default function DataDetails({ reportFaqItem }: { reportFaqItem?: ReactNode }) {
  return (
    <div className="wr-about">
      <div className="wr-about__body">
        <FAQ className="wr-data-faq" variant="default">
          <FAQ.Heading>Frequently asked questions</FAQ.Heading>
          <>
            {reportFaqItem}
            <Block id="about-legend" title="How to read the stats">
              <ul className="wr-legendcards">
                {legend.map((item) => (
                  <li key={item.chip + item.title} className="wr-legendcard">
                    <Heading as="h4" size="6">{item.chip === '≈ estimated' ? 'Estimated' : item.chip === 'detected' ? 'Detected' : item.chip}</Heading>
                    <p className="wr-muted">{item.text}</p>
                  </li>
                ))}
              </ul>
            </Block>

            <Block
              id="about-methodology"
              title="Where every number comes from"
              lead={
                isSignInEnabled()
                  ? "Official GitHub APIs, plus GitHub's GraphQL for your own account when you are signed in. Here is each stat, its source and the fine print."
                  : 'Official GitHub APIs, reading public data. Here is each stat, its source and the fine print.'
              }
            >
              <ol className="wr-sources">
                {dataSources.map((s) => (
                  <li key={s.id} className="wr-source">
                    <Heading as="h4" size="6" className="wr-source__stat">{s.stat}</Heading>
                    <p className="wr-source__source">{s.source}</p>
                    {s.query && (
                      <p className="wr-source__query">
                        <span className="wr-sr-only">Query: </span>
                        <code>{s.query}</code>
                      </p>
                    )}
                    <p className="wr-source__caveat">
                      <span>{s.caveat}</span>
                    </p>
                  </li>
                ))}
              </ol>
            </Block>

            <Block
              id="about-copilot"
              title="How we spot Copilot in your year"
              lead="Copilot leaves different traces in different places, so each Copilot number carries its own tag."
            >
              <ul className="wr-privacy">
                <li className="wr-privacy__item">
                  <div>
                    <Heading as="h4" size="6" className="wr-privacy__title">Exact: agent and review activity</Heading>
                    <p className="wr-muted">
                      Pull requests opened by the Copilot coding agent that involve you, and your pull requests that Copilot code review looked
                      at, are totals GitHub&rsquo;s search reports. &ldquo;Involves&rdquo; means assigned, mentioned or commented, so it is a
                      good proxy for &ldquo;Copilot worked with me&rdquo;.
                    </p>
                  </div>
                </li>
                <li className="wr-privacy__item">
                  <div>
                    <Heading as="h4" size="6" className="wr-privacy__title">Detected: co-authored commits</Heading>
                    <p className="wr-muted">
                      We search commit messages for a &ldquo;Co-authored-by: Copilot&rdquo; line. If Copilot helped but left no trailer, we
                      cannot see it, so this number is a floor, not a ceiling.
                    </p>
                  </div>
                </li>
                <li className="wr-privacy__item">
                  <div>
                    <Heading as="h4" size="6" className="wr-privacy__title">Sampled and estimated</Heading>
                    <p className="wr-muted">
                      Anything computed from up to 300 sampled items is marked ≈. Inline suggestions, chat and Copilot in your editor are not
                      visible from public data at all, so they are never counted. Your Copilot personality is a playful label based on the
                      signals above, not a measure of skill.
                    </p>
                  </div>
                </li>
              </ul>
            </Block>

            <Block
              id="wrapped-data-details"
              title="Your data stays yours"
              lead={
                isSignInEnabled()
                  ? 'Short version: it all happens on your device, with read-only GitHub access that stays in this tab.'
                  : 'Short version: it all happens on your device, using public data only.'
              }
            >
              <ul className="wr-privacy">
                {(isSignInEnabled() ? privacyWithSignIn : privacy).map((item) => (
                  <li key={item.title} className="wr-privacy__item">
                    <div>
                      <Heading as="h4" size="6" className="wr-privacy__title">{item.title}</Heading>
                      <p className="wr-muted">{item.text}</p>
                    </div>
                  </li>
                ))}
                {isSignInEnabled() && (
                  <li className="wr-privacy__wide">
                    <PublicLinksManager />
                  </li>
                )}
                <li className="wr-privacy__wide">
                  <ClearCacheButton />
                </li>
              </ul>
            </Block>

            <Block id="about-accessibility" title="Made for everyone to enjoy" lead="We aim for WCAG 2.2 AA.">
              <div className="wr-legal">
                <p>
                  Everything works with a keyboard and has visible focus. Nothing plays by itself, and if your system asks for reduced motion,
                  page animations and count-ups switch off and the video preview opens as still slides. We check pages with automated tools
                  (axe) and keyboard walkthroughs. The contribution calendar and the hours chart carry text descriptions, and every shareable
                  image comes with alt text you can copy.
                </p>
                <p className="wr-muted">
                  This is a young project and we have not had an independent audit. Found something that gets in your way? Please open an issue
                  in the project&rsquo;s repository on GitHub and we will take a look.
                </p>
              </div>
            </Block>

            <Block id="about-legal" title="Brand and trademarks">
              <div className="wr-legal">
                <p>{brandConfig.showUnofficialDisclaimer ? brandConfig.disclaimer : brandConfig.trademarkNotice}</p>
                <p className="wr-muted">
                  Logos and marks are used here for identification, in line with{' '}
                  <a href="https://brand.github.com" target="_blank" rel="noopener noreferrer">
                    GitHub&rsquo;s brand guidelines
                    <span className="wr-sr-only"> (opens in a new tab)</span>
                  </a>
                  . Learn about GitHub&rsquo;s{' '}
                  <a
                    href="https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    API rate limits
                    <span className="wr-sr-only"> (opens in a new tab)</span>
                  </a>
                  .
                </p>
              </div>
            </Block>
          </>
        </FAQ>
      </div>
    </div>
  )
}
