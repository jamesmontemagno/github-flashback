/** Fix MediaRecorder output (no duration, no seek index) by re-muxing the packets with mediabunny; no re-encoding. */
import type { ExportFormat } from '../types.ts'

export interface RemuxResult {
  blob: Blob
  /** Video packets found in the recording; null when the recording could not be inspected. */
  videoFrames: number | null
}

export async function remuxRecording(blob: Blob, format: ExportFormat): Promise<RemuxResult> {
  try {
    const { Input, BlobSource, ALL_FORMATS, Output, BufferTarget, Mp4OutputFormat, WebMOutputFormat, Conversion } =
      await import('mediabunny')
    const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS })
    const videoTrack = await input.getPrimaryVideoTrack()
    const videoFrames = videoTrack ? (await videoTrack.computePacketStats()).packetCount : null
    const target = new BufferTarget()
    const output = new Output({
      format: format === 'mp4' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(),
      target,
    })
    const conversion = await Conversion.init({ input, output })
    if (!conversion.isValid) return { blob, videoFrames }
    await conversion.execute()
    const buffer = target.buffer
    if (!buffer || buffer.byteLength === 0) return { blob, videoFrames }
    return { blob: new Blob([buffer], { type: format === 'mp4' ? 'video/mp4' : 'video/webm' }), videoFrames }
  } catch {
    return { blob, videoFrames: null }
  }
}
