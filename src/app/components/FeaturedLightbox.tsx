import { useEffect, useId, useRef, type KeyboardEvent } from 'react'
import type { FeaturedWrap } from '../featured.ts'
import { reportKinds } from '../reportKinds.ts'
import { trapDialogTabKeyDown } from '../dialogKeys.ts'
import { Icon } from './icons.tsx'

interface Props {
  items: readonly FeaturedWrap[]
  index: number
  onIndex: (index: number) => void
  /** Called after the dialog closes; the caller returns focus to the card that opened it. */
  onClose: () => void
}

/** A full-size view of one Featured Flashback, with previous and next. Mount it to open. */
export function FeaturedLightbox({ items, index, onIndex, onClose }: Props) {
  const id = useId()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const item = items[index]
  const count = items.length
  const step = (by: number) => onIndex((index + by + count) % count)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const overflow = document.body.style.overflow
    if (typeof dialog.showModal === 'function') dialog.showModal()
    else dialog.setAttribute('open', '')
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus({ preventScroll: true })
    return () => {
      if (typeof dialog.close === 'function') {
        if (dialog.open) dialog.close()
      } else dialog.removeAttribute('open')
      document.body.style.overflow = overflow
    }
  }, [])

  const onKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (count > 1 && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
      event.preventDefault()
      step(event.key === 'ArrowRight' ? 1 : -1)
      return
    }
    trapDialogTabKeyDown(event)
  }

  return (
    <dialog
      ref={dialogRef}
      className="wr-lightbox"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-desc`}
      data-testid="featured-lightbox"
      onKeyDown={onKeyDown}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        // A click on the backdrop or the empty stage around the image closes it.
        const target = event.target as HTMLElement
        if (target === event.currentTarget || target.classList.contains('wr-lightbox__stage')) onClose()
      }}
    >
      <div className="wr-lightbox__bar">
        <h2 id={`${id}-title`} className="wr-lightbox__title">
          <span className="wr-featured__kind">{reportKinds[item.kind].label}</span>
          <span className="wr-lightbox__label">{item.label}</span>
        </h2>
        {count > 1 && (
          <p className="wr-lightbox__count" aria-live="polite">
            {index + 1} of {count}
          </p>
        )}
        <button ref={closeRef} type="button" className="wr-lightbox__icon" aria-label="Close" onClick={onClose}>
          <Icon name="x" size={20} />
        </button>
      </div>
      <div className="wr-lightbox__stage">
        {count > 1 && (
          <button type="button" className="wr-lightbox__icon wr-lightbox__nav wr-lightbox__nav--prev" aria-label="Previous Flashback" onClick={() => step(-1)}>
            <Icon name="chevron" size={22} />
          </button>
        )}
        <img key={item.id} className="wr-lightbox__img" src={item.src} alt={item.alt} width={item.width} height={item.height} decoding="async" />
        {count > 1 && (
          <button type="button" className="wr-lightbox__icon wr-lightbox__nav wr-lightbox__nav--next" aria-label="Next Flashback" onClick={() => step(1)}>
            <Icon name="chevron" size={22} />
          </button>
        )}
      </div>
      <p id={`${id}-desc`} className="wr-lightbox__desc">{item.alt}</p>
    </dialog>
  )
}
