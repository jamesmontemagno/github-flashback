import { useEffect, useId, useRef } from 'react'
import { Button, Heading, Text } from '@primer/react-brand/esm'
import { trapDialogTabKeyDown } from '../dialogKeys.ts'
import { Icon } from './icons.tsx'
import '../styles/moreStatsDialog.css'

interface MoreStatsDialogProps {
  year: number
  missingCopilot: boolean
  /** Offer private contributions: the visitor is signed in, wrapping their own account, and has not opted in yet. */
  offerPrivate?: boolean
  /** On phones, mention AI usage as a desktop-only note instead of offering to add it here. */
  copilotOnDesktop?: boolean
  includePrivate?: boolean
  onIncludePrivate?: (next: boolean) => void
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
  copilotOnDesktop = false,
  includePrivate = false,
  onIncludePrivate,
  importedYear,
  onAdd,
  onContinue,
  onDismiss,
}: MoreStatsDialogProps) {
  const id = useId()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const copilotOption = missingCopilot && !copilotOnDesktop
  const copilotNote = missingCopilot && copilotOnDesktop
  const count = [copilotOption, offerPrivate].filter(Boolean).length
  const both = count > 1
  const title = both
    ? 'Add more to your Unwrapped?'
    : copilotOption
      ? 'Add AI usage?'
      : 'Include private contributions?'
  const intro = both
    ? 'Your AI export stays on your device. Private contributions are off by default.'
    : copilotOption
      ? 'Your export is read in your browser and never uploaded.'
      : 'Private contributions are off by default and only affect your account.'
  const continueLabel = copilotOption && !offerPrivate
    ? 'Continue without AI usage'
    : offerPrivate && !copilotOption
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
        // The landing page's drop handler still reads the file and displays validation errors.
        finish(() => onAdd())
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

        <div className="wr-extras__options">
          {offerPrivate && (
          <section className="wr-extras__option wr-extras__option--private">
            {both && <Heading as="h3" size="6">Private contributions</Heading>}
            <Button
              type="button"
              variant="secondary"
              size="small"
                aria-pressed={includePrivate}
                onClick={() => onIncludePrivate?.(!includePrivate)}
              >
              {includePrivate ? 'Private activity included' : 'Include private activity'}
            </Button>
          </section>
          )}
          {copilotOption && (
          <section className="wr-extras__option wr-extras__option--copilot">
            {both && <Heading as="h3" size="6">AI usage</Heading>}
            {importedYear !== null && importedYear !== year && (
              <Text as="p" size="100" variant="muted" className="wr-extras__year">Your export is for {importedYear}. Add a {year} export to include it.</Text>
            )}
          </section>
          )}
        </div>
        {copilotNote && (
        <Text as="p" size="100" variant="muted" className="wr-extras__desktop">
          To add AI usage, open Unwrapped on desktop.
        </Text>
        )}
      </div>

      <div className={`wr-extras__footer${copilotOption ? ' wr-extras__footer--with-ai' : ''}`}>
        {copilotOption && (
          <Button type="button" variant="primary" size="medium" onClick={() => finish(onAdd)}>
            Add AI usage
          </Button>
        )}
        <Button type="button" variant={copilotOption ? 'secondary' : 'primary'} size="medium" onClick={() => finish(onContinue)}>
          {continueLabel}
        </Button>
      </div>
    </dialog>
  )
}
