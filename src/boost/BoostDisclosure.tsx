import { useEffect, useId, useRef, useState } from 'react'
import { Icon } from '../app/components/icons.tsx'
import { TokenPanel } from './TokenPanel.tsx'
import { clearBoostToken, peekTokenPanelRequest, takeTokenPanelRequest, useHasBoostToken } from './tokenStore.ts'
import './boost.css'

/**
 * The landing page's optional token entry: a quiet one-line invitation under the username form that opens the full
 * panel. Another screen can ask for it to open (and for a rejected token to be dropped) via `requestTokenPanel`.
 */
export function BoostDisclosure({ openRequest = 0 }: { openRequest?: number }) {
  const panelId = `${useId()}-boost-panel`
  const holding = useHasBoostToken()
  const [request] = useState(peekTokenPanelRequest)
  const [open, setOpen] = useState(request !== null || openRequest > 0)
  const [seenOpenRequest, setSeenOpenRequest] = useState(openRequest)
  const inputRef = useRef<HTMLInputElement | null>(null)
  if (openRequest !== seenOpenRequest) {
    setSeenOpenRequest(openRequest)
    setOpen(true)
  }

  useEffect(() => {
    const pending = takeTokenPanelRequest()
    if (pending?.forget) clearBoostToken()
    if (request) inputRef.current?.focus()
  }, [request])

  useEffect(() => {
    if (openRequest > 0) inputRef.current?.focus()
  }, [openRequest])

  return (
    <div className={`wr-boostbar ${holding ? 'is-on' : ''}`}>
      <button
        type="button"
        className="wr-boostbar__toggle"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="wr-boostbar__icon" aria-hidden="true">
          <Icon name={holding ? 'check' : 'bolt'} size={16} />
        </span>
        <span className="wr-boostbar__text">
          {holding ? (
            <>
              <strong>Boost is on.</strong> Exact numbers for your own profile. The token stays in this tab.
            </>
          ) : (
            <>
              <span className="wr-boostbar__copy">
                <strong>Add a GitHub PAT for more stats.</strong>
                <span>
                  Exact calendar, PR and review details, discussions, reactions, and eligible Copilot usage. Private
                  contributions stay off unless you opt in.
                </span>
              </span>
            </>
          )}
        </span>
        <Icon name="chevron" size={18} className="wr-boostbar__chev" />
      </button>
      <div id={panelId} className="wr-boostbar__panel" hidden={!open}>
        <TokenPanel inputRef={inputRef} />
      </div>
    </div>
  )
}
