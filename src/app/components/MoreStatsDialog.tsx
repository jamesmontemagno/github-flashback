import { useEffect, useId, useRef, useState } from 'react'
import { Button, Heading, Text } from '@primer/react-brand/esm'
import { brandConfig } from '../../brand/brand.config.ts'
import { trapDialogTabKeyDown } from '../dialogKeys.ts'
import { formatAge, formatTimestamp } from '../fmt.ts'
import { onRadioGroupKeyDown, radioTabIndex } from '../radioGroup.ts'
import { Icon } from './icons.tsx'
import '../styles/moreStatsDialog.css'

/** A usable copy of this report already saved in this browser. */
export interface SavedChoice {
  storedAt: number
  /** Compare only: how many of the two people have a saved copy. */
  count?: number
  /** True: fetch from GitHub again. False (the default): show the saved copy. */
  refresh: boolean
}

interface MoreStatsDialogProps {
  year: number
  missingCopilot: boolean
  /** Offer private contributions: the visitor is signed in, flashing back on their own account, and has not opted in yet. */
  offerPrivate?: boolean
  includePrivate?: boolean
  onIncludePrivate?: (next: boolean) => void
  /** Ask whether to use the saved copy or refresh it from GitHub. */
  saved?: SavedChoice | null
  onSavedRefresh?: (refresh: boolean) => void
  importedYear: number | null
  /** Opens the AI usage import on the landing page. */
  onAdd: () => void
  onContinue: () => void
  onDismiss: () => void
}

export function MoreStatsDialog({
  year,
  missingCopilot,
  offerPrivate = false,
  includePrivate = false,
  onIncludePrivate,
  saved = null,
  onSavedRefresh,
  importedYear,
  onAdd,
  onContinue,
  onDismiss,
}: MoreStatsDialogProps) {
  const id = useId()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const copilotOption = missingCopilot
  const extras = [copilotOption, offerPrivate].filter(Boolean).length
  const count = extras + (saved ? 1 : 0)
  const both = count > 1
  const [openedAt] = useState(() => Date.now())
  const savedAge = saved ? formatAge(Math.max(0, openedAt - saved.storedAt)) : ''
  const savedText = !saved
    ? ''
    : saved.count === 1
      ? `One of these profiles was saved in this browser ${savedAge}. Refreshing fetches both again.`
      : saved.count === 2
        ? `Both profiles were saved in this browser ${savedAge}.`
        : `Saved in this browser ${savedAge}. Using it costs no GitHub requests.`
  const title = saved && extras > 0
    ? 'Before you start'
    : extras > 1
      ? 'Add more to your Flashback?'
      : copilotOption
        ? 'Add AI usage?'
        : offerPrivate
          ? 'Include private contributions?'
          : 'Use the saved copy?'
  const yearMismatch = importedYear !== null && importedYear !== year
  const intro = both
    ? 'Choose what goes into this Flashback.'
    : copilotOption
      ? 'Your export is read in your browser and never uploaded.'
      : offerPrivate
        ? `Off by default and only for your account. ${brandConfig.privateActivityNotice}`
        : savedText
  const continueLabel = copilotOption && !offerPrivate
    ? 'Continue without AI usage'
    : offerPrivate && !copilotOption && !includePrivate
      ? 'Continue without private contributions'
      : 'Continue'
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const overflow = document.body.style.overflow
    dialog.showModal()
    document.body.style.overflow = 'hidden'
    titleRef.current?.focus({ preventScroll: true })
    return () => {
      dialog.close()
      document.body.style.overflow = overflow
    }
  }, [])

  const finish = (action: () => void) => {
    // Close first so native focus restoration cannot steal focus from the setup panel.
    dialogRef.current?.close()
    action()
  }

  return (
    <dialog
      ref={dialogRef}
      className="wr-extras"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-intro`}
      onKeyDown={trapDialogTabKeyDown}
      onCancel={(event) => {
        event.preventDefault()
        finish(onDismiss)
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        // Only an eligible profile has an import area listening for this drop.
        if (copilotOption) finish(onAdd)
      }}
    >
      <button type="button" className="wr-extras__close" aria-label="Close and return to setup" onClick={() => finish(onDismiss)}>
        <Icon name="x" size={20} />
      </button>
      <div className="wr-extras__content">
        <div className="wr-extras__heading">
        <Heading as="h2" size="4" id={`${id}-title`} ref={titleRef} tabIndex={-1}>{title}</Heading>
        <Text as="p" size="200" variant="muted" id={`${id}-intro`}>
          {intro}
        </Text>
        </div>

        <div className={`wr-extras__options${count < 2 ? ' wr-extras__options--single' : ''}`}>
          {offerPrivate && (
            <section className="wr-extras__option wr-extras__option--action" aria-labelledby={both ? `${id}-private` : undefined}>
              {both && (
                <div className="wr-extras__text">
                  <Heading as="h3" size="6" id={`${id}-private`}>Private contributions</Heading>
                  <Text as="p" size="100" variant="muted" id={`${id}-private-hint`}>
                    Off by default. Repository names and PR titles stay hidden. {brandConfig.privateActivityNotice}
                  </Text>
                </div>
              )}
              <Button
                type="button"
                variant="secondary"
                size="small"
                leadingVisual={includePrivate ? <Icon name="check" size={14} /> : undefined}
                aria-pressed={includePrivate}
                aria-describedby={both ? `${id}-private-hint` : `${id}-intro`}
                onClick={() => onIncludePrivate?.(!includePrivate)}
              >
                {includePrivate ? 'Private activity included' : 'Include private activity'}
              </Button>
            </section>
          )}
          {copilotOption && (
            <section className="wr-extras__option wr-extras__option--action wr-extras__option--copilot" aria-labelledby={both ? `${id}-ai` : undefined}>
              {(both || yearMismatch) && (
                <div className="wr-extras__text">
                  {both && <Heading as="h3" size="6" id={`${id}-ai`}>AI usage</Heading>}
                  <Text as="p" size="100" variant="muted">
                    {yearMismatch
                      ? `Your export is for ${importedYear}. Add a ${year} export to include it.`
                      : 'Your Copilot export is read in your browser, never uploaded.'}
                  </Text>
                </div>
              )}
              <Button type="button" variant="secondary" size="small" onClick={() => finish(onAdd)}>
                Add AI usage
              </Button>
            </section>
          )}
          {saved && (
            <section className="wr-extras__option wr-extras__option--saved" aria-labelledby={both ? `${id}-saved` : undefined}>
              {both && <Heading as="h3" size="6" id={`${id}-saved`}>Saved copy</Heading>}
              {extras > 0 && (
                <Text as="p" size="100" variant="muted">
                  <time dateTime={new Date(saved.storedAt).toISOString()} title={formatTimestamp(saved.storedAt)}>{savedText}</time>
                </Text>
              )}
              <div className="wr-extras__seg" role="radiogroup" aria-label="Saved copy" onKeyDown={onRadioGroupKeyDown}>
                {([[false, 'Use saved copy'], [true, 'Refresh from GitHub']] as const).map(([refresh, label]) => (
                  <button
                    key={label}
                    type="button"
                    role="radio"
                    aria-checked={saved.refresh === refresh}
                    tabIndex={radioTabIndex(saved.refresh === refresh)}
                    className="wr-extras__chip"
                    onClick={() => onSavedRefresh?.(refresh)}
                  >
                    {refresh && <Icon name="refresh" size={14} />}
                    {label}
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>

      <div className="wr-extras__footer">
        <Button type="button" variant="primary" size="medium" onClick={() => finish(onContinue)}>
          {continueLabel}
        </Button>
      </div>
    </dialog>
  )
}
