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
  importedYear: number | null
  onAdd: (source: 'pat' | 'copilot') => void
  onContinue: () => void
  onDismiss: () => void
}

export function MoreStatsDialog({ year, missingPat, missingCopilot, importedYear, onAdd, onContinue, onDismiss }: MoreStatsDialogProps) {
  const id = useId()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const both = missingPat && missingCopilot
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
      className={`wr-extras${both ? '' : ' wr-extras--single'}`}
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
            Before we unwrap {year}, {both ? 'these two extras can' : 'this extra can'} bring more of your story into the picture.
            {' '}Totally up to you.
          </p>
        </div>

        <div className="wr-extras__options">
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
          {missingCopilot && (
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
