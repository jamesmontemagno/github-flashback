/** Real browser capability probe. mediabunny is imported lazily so the app shell does not pay for it until needed. */
import type { ExportCapabilities } from './codecs.ts'

export function hasWebCodecs(): boolean {
  return (
    typeof VideoEncoder !== 'undefined' &&
    typeof VideoFrame !== 'undefined' &&
    typeof AudioEncoder !== 'undefined' &&
    typeof AudioData !== 'undefined'
  )
}

export function hasMediaRecorder(): boolean {
  return (
    typeof MediaRecorder !== 'undefined' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    typeof HTMLCanvasElement.prototype.captureStream === 'function'
  )
}

export function browserCapabilities(): ExportCapabilities {
  const webCodecs = hasWebCodecs()
  const mediaRecorder = hasMediaRecorder()
  return {
    webCodecs,
    mediaRecorder,
    async canEncodeVideo({ codec, width, height, bitrate, frameRate }) {
      try {
        const { canEncodeVideo } = await import('mediabunny')
        return await canEncodeVideo(codec, { width, height, bitrate, frameRate })
      } catch {
        return false
      }
    },
    async canEncodeAudio({ codec, channels, sampleRate, bitrate }) {
      try {
        const { canEncodeAudio } = await import('mediabunny')
        return await canEncodeAudio(codec, { numberOfChannels: channels, sampleRate, bitrate })
      } catch {
        return false
      }
    },
    recorderSupports(mime) {
      try {
        return mediaRecorder && MediaRecorder.isTypeSupported(mime)
      } catch {
        return false
      }
    },
  }
}
