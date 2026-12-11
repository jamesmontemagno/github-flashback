/** Share-flow logic with injectable browser APIs so every capability combination can be unit tested. */

export interface ShareData {
  files?: File[]
  text?: string
  url?: string
  title?: string
}

export interface NavLike {
  share?: (data: ShareData) => Promise<void>
  canShare?: (data: ShareData) => boolean
  clipboard?: { write?: (items: unknown[]) => Promise<void>; writeText?: (text: string) => Promise<void> }
}

export interface ShareCaps {
  fileShare: boolean
  textShare: boolean
  clipboardImage: boolean
}

export type ClipboardItemCtor = new (items: Record<string, Blob | Promise<Blob>>) => unknown

const browserNav = (): NavLike | undefined => (typeof navigator === 'undefined' ? undefined : (navigator as unknown as NavLike))
const browserClipboardItem = (): ClipboardItemCtor | undefined =>
  typeof ClipboardItem === 'undefined' ? undefined : (ClipboardItem as unknown as ClipboardItemCtor)

export function detectCaps(file: File | null, nav: NavLike | undefined = browserNav(), clipboardItem: ClipboardItemCtor | undefined = browserClipboardItem()): ShareCaps {
  const canShareFn = nav?.canShare?.bind(nav)
  let fileShare = false
  if (file && nav?.share && canShareFn) {
    try {
      fileShare = canShareFn({ files: [file] })
    } catch {
      fileShare = false
    }
  }
  return {
    fileShare,
    textShare: typeof nav?.share === 'function',
    clipboardImage: Boolean(clipboardItem && nav?.clipboard?.write),
  }
}

export type Strategy = 'native-files' | 'native-text' | 'copy-and-compose'

export function pickStrategy(caps: ShareCaps): Strategy {
  if (caps.fileShare) return 'native-files'
  // Text-only share is only worth it when we cannot put the image on the clipboard ourselves.
  if (caps.textShare && !caps.clipboardImage) return 'native-text'
  return 'copy-and-compose'
}

export type ShareOutcome =
  | { status: 'shared' }
  | { status: 'cancelled' }
  | { status: 'failed'; reason: 'blocked' | 'error'; message: string }

export async function nativeShare(data: ShareData, nav: NavLike | undefined = browserNav()): Promise<ShareOutcome> {
  if (!nav?.share) return { status: 'failed', reason: 'error', message: 'Sharing is not available in this browser.' }
  try {
    await nav.share(data)
    return { status: 'shared' }
  } catch (err) {
    const name = err instanceof Error ? err.name : ''
    if (name === 'AbortError') return { status: 'cancelled' }
    if (name === 'NotAllowedError') {
      return { status: 'failed', reason: 'blocked', message: 'Your browser blocked the share sheet. Tap the button again, or pick a network below.' }
    }
    return { status: 'failed', reason: 'error', message: 'The share sheet could not open. Pick a network below instead.' }
  }
}

/** Accepts a promise so the clipboard write starts inside the click (keeping user activation) while the PNG finishes rendering. */
export async function copyImage(
  blob: Promise<Blob> | Blob,
  nav: NavLike | undefined = browserNav(),
  clipboardItem: ClipboardItemCtor | undefined = browserClipboardItem(),
): Promise<boolean> {
  if (!clipboardItem || !nav?.clipboard?.write) return false
  try {
    await nav.clipboard.write([new clipboardItem({ 'image/png': blob })])
    return true
  } catch {
    return false
  }
}

export async function copyPlainText(text: string, nav: NavLike | undefined = browserNav()): Promise<boolean> {
  try {
    await nav?.clipboard?.writeText?.(text)
    return Boolean(nav?.clipboard?.writeText)
  } catch {
    return false
  }
}

export interface PrimaryDeps {
  blob: Promise<Blob>
  fileName: string
  text: string
  url: string
  title: string
  /** Opens the default network's composer. Must be called synchronously from the click. */
  compose: () => void
  composeLabel: string
  nav?: NavLike
  clipboardItem?: ClipboardItemCtor
}

export interface PrimaryResult {
  outcome: 'shared' | 'cancelled' | 'composer' | 'text-shared'
  imageCopied: boolean
  message: string
}

/** The one-click "Share my Flashback" behaviour for every capability combination. */
export async function runPrimaryShare(deps: PrimaryDeps): Promise<PrimaryResult> {
  const nav = deps.nav ?? browserNav()
  const clipboardItem = deps.clipboardItem ?? browserClipboardItem()
  const blob = await deps.blob
  const file = new File([blob], deps.fileName, { type: 'image/png' })
  const strategy = pickStrategy(detectCaps(file, nav, clipboardItem))
  let prefix = ''

  if (strategy === 'native-files') {
    const res = await nativeShare({ files: [file], text: deps.text, url: deps.url, title: deps.title }, nav)
    if (res.status === 'shared') return { outcome: 'shared', imageCopied: false, message: 'Shared. Thanks for spreading the word!' }
    if (res.status === 'cancelled') return { outcome: 'cancelled', imageCopied: false, message: '' }
    prefix = `${res.message} `
  } else if (strategy === 'native-text') {
    const res = await nativeShare({ text: deps.text, url: deps.url, title: deps.title }, nav)
    if (res.status === 'shared') return { outcome: 'text-shared', imageCopied: false, message: 'Shared the text and link. Use Download PNG to attach your card.' }
    if (res.status === 'cancelled') return { outcome: 'cancelled', imageCopied: false, message: '' }
    prefix = `${res.message} `
  }

  // Start the clipboard write before the new tab steals focus; both stay inside the click's activation.
  const copying = copyImage(blob, nav, clipboardItem)
  deps.compose()
  const imageCopied = await copying
  const message = imageCopied
    ? `${prefix}Image copied. Paste it into your ${deps.composeLabel} post (⌘/Ctrl+V).`
    : `${prefix}Opened ${deps.composeLabel}. Your browser can't copy images, so use Download PNG and attach it.`
  return { outcome: 'composer', imageCopied, message }
}
