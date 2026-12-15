import { useId, useState } from 'react'
import { brandConfig } from '../brand/brand.config.ts'
import '../cards/CardsGallery.css'
import { copyPlainText } from '../share/flow.ts'
import { NetworkGlyph } from '../share/icons.tsx'
import { buildNetworkIntent, networks } from '../share/intents.ts'

const shareNetworks = ['x', 'linkedin', 'bluesky', 'threads'] as const
const url = brandConfig.siteUrl.replace(/\/$/, '')
const urlLead = 'Get yours at'

export function VideoEndShare({ text }: { text: string }) {
  const labelId = useId()
  const [status, setStatus] = useState('')

  const copyForLinkedIn = async () => {
    const copied = await copyPlainText(`${text} ${urlLead} ${url}`)
    setStatus(copied ? 'Stats copied. Paste them into your LinkedIn post.' : 'Could not copy the stats for LinkedIn.')
  }

  return (
    <div className="vt-share" role="group" aria-labelledby={labelId}>
      <span className="vt-share-label" id={labelId}>Share</span>
      <ul className="cg-share__nets" role="list">
        {shareNetworks.map((id) => {
          const label = networks[id].label
          const { href } = buildNetworkIntent(id, { text, url, urlLead })
          return (
            <li key={id}>
              <a
                className="cg-net"
                href={href ?? undefined}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Share on ${label} (opens in a new tab)`}
                title={label}
                onClick={id === 'linkedin' ? () => { void copyForLinkedIn() } : undefined}
              >
                <NetworkGlyph id={id} size={18} />
              </a>
            </li>
          )
        })}
      </ul>
      <p className="vt-share-status" role="status">{status}</p>
    </div>
  )
}
