import { useEffect, useId, useRef } from 'react'
import { brandConfig } from '../../brand/brand.config.ts'
import { trapDialogTabKeyDown } from '../dialogKeys.ts'
import { CopilotHeadIcon } from './CopilotHeadIcon.tsx'
import { Icon } from './icons.tsx'
import '../styles/moreStatsDialog.css'

interface MoreStatsDialogProps {
  year: number
  missingPat: boolean
  missingCopilot: boolean
  /** Offer private contributions: the visitor is signed in, wrapping their own account, and has not opted in yet. */
  offerPrivate?: boolean
  /** On phones, mention AI usage as a desktop-only note instead of offering to add it here. */
  copilotOnDesktop?: boolean
  includePrivate?: boolean
  onIncludePrivate?: (next: boolean) => void
  importedYear: number | null
  onAdd: (source: 'pat' | 'copilot') => void
  onContinue: () => void
  onDismiss: () => void
}

export function MoreStatsDialog({
  year,
  missingPat,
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
  const count = [missingPat, copilotOption, offerPrivate].filter(Boolean).length
  const both = count > 1
  const copilotHead = brandConfig.assets.monaPearl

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
      className={`wr-extras${count === 3 ? ' wr-extras--triple' : both ? '' : ' wr-extras--single'}`}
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
        finish(() => onAdd('copilot'))
      }}
    >
      <button type="button" className="wr-extras__close" aria-label="Close and return to setup" onClick={() => finish(onDismiss)}>
        <Icon name="x" size={20} />
      </button>
      <div className="wr-extras__content">
        <div className="wr-extras__heading">
          <p className="wr-eyebrow">Optional power-ups</p>
          <h2 id={`${id}-title`} ref={titleRef} tabIndex={-1}>Want a fuller Wrapped?</h2>
          <p id={`${id}-intro`}>
            Before we wrap {year}, {count === 3 ? 'these extras can' : both ? 'these two extras can' : 'this extra can'} bring more of your story into the picture.
            {' '}Totally up to you.
          </p>
        </div>

        <div className="wr-extras__options">
          {offerPrivate && (
            <section className="wr-extras__option wr-extras__option--private" aria-labelledby={`${id}-private`}>
              <div className="wr-extras__option-head">
                <span className="wr-extras__icon"><Icon name="lock" size={26} /></span>
                <div>
                  <p className="wr-extras__label">Your whole year</p>
                  <h3 id={`${id}-private`}>Include private contributions</h3>
                </div>
              </div>
              <p>Count the work you did in private repositories, too. Without it, your Wrapped only shows public activity.</p>
              <p className="wr-extras__privacy">
                <Icon name="lock" size={16} />
                <span>Off unless you turn it on. Read in your browser with your sign-in, never uploaded.</span>
              </p>
              <button
                type="button"
                className={`wr-button${includePrivate ? ' wr-extras__on' : ''}`}
                aria-pressed={includePrivate}
                onClick={() => onIncludePrivate?.(!includePrivate)}
              >
                {includePrivate ? (
                  <>
                    <Icon name="check" size={17} /> Private included
                  </>
                ) : (
                  <>
                    Include private <Icon name="eye" size={17} />
                  </>
                )}
              </button>
            </section>
          )}
          {missingPat && (
            <section className="wr-extras__option" aria-labelledby={`${id}-pat`}>
              <div className="wr-extras__option-head">
                <span className="wr-extras__icon"><Icon name="bolt" size={26} /></span>
                <div>
                  <p className="wr-extras__label">More GitHub detail</p>
                  <h3 id={`${id}-pat`}>Add a personal access token</h3>
                </div>
              </div>
              <p>Exact calendar, streaks, PR/review details and eligible Copilot usage, where your permissions and account allow.</p>
              <p className="wr-extras__privacy">
                <Icon name="lock" size={16} />
                <span>Stays in this tab. Private contributions are off unless you opt in.</span>
              </p>
              <button type="button" className="wr-button" onClick={() => finish(() => onAdd('pat'))}>
                Add PAT <Icon name="arrow-right" size={17} />
              </button>
            </section>
          )}
          {copilotOption && (
            <section className="wr-extras__option wr-extras__option--copilot" aria-labelledby={`${id}-copilot`}>
              <div className="wr-extras__option-head">
                <span className="wr-extras__icon">
                  {copilotHead ? <CopilotHeadIcon size={48} /> : <Icon name="sparkle" size={26} />}
                </span>
                <div>
                  <p className="wr-extras__label">Your AI usage</p>
                                    <h3 id={`${id}-copilot`}>Bring your Copilot or agent usage</h3>
                </div>
              </div>
              <p>Add prompt counts, models and tokens from Copilot, Claude Code, Codex and other agents to your recap. Unlock AI-only videos and cards, too.</p>
              {importedYear !== null && importedYear !== year && (
                <p className="wr-extras__year">Your current export covers {importedYear}. Add a {year} export to include it in this Wrapped.</p>
              )}
              <p className="wr-extras__privacy">
                <Icon name="lock" size={16} />
                <span>Aggregate totals only, read in your browser. Your file is never uploaded.</span>
              </p>
              <button type="button" className="wr-button" onClick={() => finish(() => onAdd('copilot'))}>
                Add AI usage <Icon name="arrow-right" size={17} />
              </button>
            </section>
          )}
        </div>
        {copilotNote && (
          <p className="wr-extras__desktop">
            <Icon name="sparkle" size={18} />
            <span>
              <strong>Want your AI usage, too?</strong> Copilot and agent usage comes from a quick export on your computer.
              {' '}Open GitHub Wrapped on your desktop to add it.
            </span>
          </p>
        )}
      </div>

      <div className="wr-extras__footer">
        <p>Your current choices work, too.</p>
        <button type="button" className="wr-button wr-button--primary" onClick={() => finish(onContinue)}>
          Okay, continue <Icon name="arrow-right" size={18} />
        </button>
      </div>
    </dialog>
  )
}
