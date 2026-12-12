import { useId, useRef, useState } from 'react'
import { Icon } from '../app/components/icons.tsx'
import type { ProfileFile } from './format.ts'
import { setOpenedProfile } from './openedStore.ts'
import './profileFile.css'

/** Folder button beside "Start my flashback": reopens a downloaded Flashback data file without asking GitHub. */
export function OpenProfileFile({ onOpen }: { onOpen: (file: ProfileFile) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const errorId = useId()
  const [error, setError] = useState<string | null>(null)

  const open = async (picked: File) => {
    try {
      const { parseProfileFile, MAX_PROFILE_FILE_BYTES, ProfileFileError } = await import('./format.ts')
      if (picked.size > MAX_PROFILE_FILE_BYTES) throw new ProfileFileError('That file is too big to be a GitHub Flashback data file.')
      const file = parseProfileFile(await picked.text())
      setError(null)
      setOpenedProfile(file)
      onOpen(file)
    } catch (caught) {
      setError(caught instanceof Error && caught.name === 'ProfileFileError' ? caught.message : 'We could not read that file. Try again.')
    }
  }

  return (
    <>
      <button
        type="button"
        className="pf-icon"
        data-tip="Open a saved Flashback"
        aria-label="Open a saved Flashback data file"
        aria-describedby={error ? errorId : undefined}
        onClick={() => input.current?.click()}
      >
        <Icon name="folder" size={20} />
      </button>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        data-testid="profile-file-input"
        onChange={(event) => {
          const picked = event.target.files?.[0]
          event.target.value = ''
          if (picked) void open(picked)
        }}
      />
      {error && (
        <p className="pf-error" id={errorId} role="alert">
          {error}
        </p>
      )}
    </>
  )
}
