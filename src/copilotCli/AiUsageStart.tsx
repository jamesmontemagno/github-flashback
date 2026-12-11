import { useRef, useState } from 'react'
import { Button, Text } from '@primer/react-brand/esm'
import { Icon } from '../app/components/icons.tsx'
import { formatInt, plural } from '../app/fmt.ts'
import { formatList } from '../stats/format.ts'
import { surfaceShares, usageBrand } from './blend.ts'
import { Intake } from './Intake.tsx'
import { useCopilotCliUsage } from './store.ts'
import { useCopilotImport } from './useCopilotImport.ts'
import { useFileDrop } from './useFileDrop.ts'
import './copilotCli.css'

interface AiUsageStartProps {
  /** The year picked beside the report type; the export how-to uses it. */
  year: number
  /** Opens the AI usage report for a loaded export's year. */
  onUnwrap: (year: number) => void
}

/**
 * The AI usage form: the export how-to and import, or, once an export for the chosen year is loaded, a short summary
 * with the button that opens its report. A file that loads opens the report straight away. Nothing is uploaded.
 */
export function AiUsageStart({ year, onUnwrap }: AiUsageStartProps) {
  const cli = useCopilotCliUsage()
  const imp = useCopilotImport((usage) => onUnwrap(usage.year))
  const [open, setOpen] = useState(false)
  const picker = useRef<HTMLInputElement | null>(null)
  const { acceptFile } = imp
  const { dragging, handlers } = useFileDrop((files) => void acceptFile(files))
  const loaded = cli.usage && cli.source !== 'example' ? cli.usage : null
  const ready = loaded && loaded.year === year ? loaded : null
  const brand = usageBrand(loaded)
  const surfaces = ready ? surfaceShares(ready).map((s) => s.label) : []

  return (
    <div className={`wr-cli wr-cli-start ${dragging ? 'is-dragging' : ''}`} {...handlers} data-testid="ai-usage-start">
      {ready ? (
        <div className="wr-cli-start__ready">
          <Text as="p" size="200">
            Your {ready.year} {brand} usage is loaded: {formatInt(ready.totals.turns)} {plural(ready.totals.turns, 'prompt')}
            {surfaces.length > 0 ? ` across ${formatList(surfaces)}` : ''}.
          </Text>
          <div className="wr-form__actions">
            <Button type="button" variant="primary" size="medium" trailingVisual={<Icon name="arrow-right" />} onClick={() => onUnwrap(ready.year)}>
              Flash back on my AI usage
            </Button>
            <Button type="button" variant="secondary" size="medium" onClick={() => picker.current?.click()}>
              Choose another file
            </Button>
            <Button type="button" variant="secondary" size="medium" onClick={imp.forget}>
              Forget
            </Button>
          </div>
          <Text as="p" size="100" variant="muted">
            {cli.remembered
              ? 'Saved in this browser only (just the totals). Forget removes it.'
              : 'Not saved anywhere. Closing or refreshing this tab forgets it.'}
          </Text>
          {imp.errors.length > 0 && (
            <div className="wr-cli-errors" role="alert">
              <div>
                <strong>That file didn’t work, so your current data is unchanged.</strong>
                <ul>
                  {imp.errors.map((message, i) => (
                    <li key={i}>{message}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      ) : (
        <>
          {loaded && (
            <div className="wr-cli-start__other" role="note">
              <Text as="p" size="200" variant="muted">
                Your {loaded.year} {brand} usage is still loaded. Add a {year} export below, or open the one you have.
              </Text>
              <Button type="button" variant="secondary" size="medium" onClick={() => onUnwrap(loaded.year)}>
                See my {loaded.year} report
              </Button>
            </div>
          )}
          <Intake
            year={year}
            open={open || imp.errors.length > 0}
            dragging={dragging}
            errors={imp.errors}
            onToggle={() => setOpen((v) => !v)}
            onFile={(files) => void acceptFile(files)}
            onPaste={(text) => imp.acceptText(text)}
          />
        </>
      )}
      {dragging && (
        <div className="wr-cli-dropveil" aria-hidden="true">
          <span>Drop to load it. It stays in your browser.</span>
        </div>
      )}
      <input
        ref={picker}
        type="file"
        accept=".json,.jsonl,application/json"
        multiple
        hidden
        onChange={(event) => {
          void acceptFile(Array.from(event.target.files ?? []))
          event.target.value = ''
        }}
      />
      <p className="wr-sr-only" role="status" aria-live="polite">
        {imp.status}
      </p>
    </div>
  )
}
