/** Minimal RIFF/WAVE encoder (PCM16 or float32) used by the harness so ffmpeg can analyse rendered soundtracks. */

export type WavFormat = 'pcm16' | 'float32'

export function encodeWav(
  channels: readonly Float32Array[],
  sampleRate: number,
  format: WavFormat = 'pcm16',
): ArrayBuffer {
  const numChannels = channels.length
  const frames = channels[0]?.length ?? 0
  const bytesPerSample = format === 'pcm16' ? 2 : 4
  const dataSize = frames * numChannels * bytesPerSample
  const buffer = new ArrayBuffer(44 + dataSize)
  const view = new DataView(buffer)
  const writeTag = (offset: number, tag: string): void => {
    for (let i = 0; i < tag.length; i++) view.setUint8(offset + i, tag.charCodeAt(i))
  }

  writeTag(0, 'RIFF')
  view.setUint32(4, 36 + dataSize, true)
  writeTag(8, 'WAVE')
  writeTag(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, format === 'pcm16' ? 1 : 3, true)
  view.setUint16(22, numChannels, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true)
  view.setUint16(32, numChannels * bytesPerSample, true)
  view.setUint16(34, bytesPerSample * 8, true)
  writeTag(36, 'data')
  view.setUint32(40, dataSize, true)

  let offset = 44
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = (channels[c] as Float32Array)[i] as number
      if (format === 'pcm16') {
        const clamped = Math.max(-1, Math.min(1, sample))
        view.setInt16(offset, Math.round(clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff), true)
      } else {
        view.setFloat32(offset, sample, true)
      }
      offset += bytesPerSample
    }
  }
  return buffer
}
