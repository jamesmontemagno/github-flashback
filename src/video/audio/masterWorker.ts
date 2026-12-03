/** Runs `masterChannels` off the main thread so the ~1s of sample loops never blocks the UI. */
import { masterChannels } from './loudness.ts'
import type { MasterOptions, MasterReport } from './loudness.ts'

export interface MasterRequest {
  channels: Float32Array[]
  sampleRate: number
  options?: MasterOptions
}

export interface MasterResponse {
  channels: Float32Array[]
  report: MasterReport
}

interface WorkerScope {
  onmessage: ((event: { data: MasterRequest }) => void) | null
  postMessage(message: MasterResponse, transfer: Transferable[]): void
}

const scope = self as unknown as WorkerScope

scope.onmessage = ({ data }) => {
  const report = masterChannels(data.channels, data.sampleRate, data.options)
  scope.postMessage(
    { channels: data.channels, report },
    data.channels.map((c) => c.buffer),
  )
}
