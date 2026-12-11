import { describe, expect, it } from 'vitest'
import { videoSizes } from '../../render/types.ts'
import type { ExportCapabilities, ExportRequest, VideoProbe } from './codecs.ts'
import {
  CODEC_PREFERENCE,
  DEFAULT_AUDIO_BITRATE,
  defaultVideoBitrate,
  describeCodecs,
  planExport,
  recorderFormatOf,
  selectRecorderMime,
} from './codecs.ts'
import { buildSupport } from './support.ts'

interface FakeOptions {
  video?: readonly string[]
  audio?: readonly string[]
  recorder?: readonly string[]
  webCodecs?: boolean
  mediaRecorder?: boolean
}

type FakeCaps = ExportCapabilities & { videoProbes: VideoProbe[] }

function fakeCaps(options: FakeOptions = {}): FakeCaps {
  const { video = ['avc', 'vp9'], audio = ['aac', 'opus'], recorder = [], webCodecs = true, mediaRecorder } = options
  const videoProbes: VideoProbe[] = []
  return {
    webCodecs,
    mediaRecorder: mediaRecorder ?? recorder.length > 0,
    videoProbes,
    canEncodeVideo: (probe) => {
      videoProbes.push(probe)
      return Promise.resolve(video.includes(probe.codec))
    },
    canEncodeAudio: (probe) => Promise.resolve(audio.includes(probe.codec)),
    recorderSupports: (mime) => recorder.includes(mime),
  }
}

const vertical: ExportRequest = { aspect: 'vertical', size: videoSizes.vertical, fps: 30, wantAudio: true }

describe('defaultVideoBitrate', () => {
  it('uses the per-aspect targets and a size-based fallback', () => {
    expect(defaultVideoBitrate('vertical', videoSizes.vertical, 30)).toBe(8_000_000)
    expect(defaultVideoBitrate('landscape', videoSizes.landscape, 30)).toBe(10_000_000)
    expect(defaultVideoBitrate('square', videoSizes.square, 30)).toBe(7_000_000)
    expect(defaultVideoBitrate('story' as never, { width: 1000, height: 1000 }, 30)).toBe(3_900_000)
  })
})

describe('selectRecorderMime', () => {
  const all = (mime: string): boolean => mime.length > 0

  it('tries WebM first unless MP4 is requested', () => {
    expect(selectRecorderMime(undefined, all)).toBe('video/webm;codecs=vp9,opus')
    expect(selectRecorderMime('webm', all)).toBe('video/webm;codecs=vp9,opus')
    expect(selectRecorderMime('mp4', all)).toBe('video/mp4;codecs=avc1.640028,mp4a.40.2')
  })

  it('falls back across containers and returns null when nothing is accepted', () => {
    expect(selectRecorderMime('webm', (m) => m === 'video/mp4')).toBe('video/mp4')
    expect(selectRecorderMime('mp4', () => false)).toBeNull()
  })

  it('maps MIME types back to a container', () => {
    expect(recorderFormatOf('video/mp4;codecs=avc1')).toBe('mp4')
    expect(recorderFormatOf('video/webm')).toBe('webm')
  })
})

describe('planExport', () => {
  it('prefers H.264 + AAC in MP4 when the browser can encode it', async () => {
    const plan = await planExport(vertical, fakeCaps())
    expect(plan.webcodecs).toMatchObject({ format: 'mp4', video: 'avc', audio: 'aac', audioBitrate: DEFAULT_AUDIO_BITRATE })
    expect(plan.webcodecs?.videoBitrate).toBe(8_000_000)
    expect(describeCodecs(plan.webcodecs!)).toBe('avc+aac')
    expect(plan.recorder).toBeNull()
  })

  it('goes to WebM (VP9 + Opus) when AVC is unavailable and no format was requested', async () => {
    const plan = await planExport(vertical, fakeCaps({ video: ['vp9', 'av1'] }))
    expect(plan.webcodecs).toMatchObject({ format: 'webm', video: 'vp9', audio: 'opus' })
  })

  it('honours an explicit format, including non-AVC video inside MP4', async () => {
    const caps = fakeCaps({ video: ['vp9'] })
    expect((await planExport({ ...vertical, format: 'mp4' }, caps)).webcodecs).toMatchObject({
      format: 'mp4',
      video: 'vp9',
      audio: 'aac',
    })
    const webm = await planExport({ ...vertical, format: 'webm' }, fakeCaps())
    expect(webm.webcodecs).toMatchObject({ format: 'webm', video: 'vp9', audio: 'opus' })
  })

  it('falls back from an unsupported audio codec to the next, and to MP4 when WebM has no usable codec', async () => {
    const opusOnly = await planExport({ ...vertical, format: 'mp4' }, fakeCaps({ audio: ['opus'] }))
    expect(opusOnly.webcodecs).toMatchObject({ format: 'mp4', video: 'avc', audio: 'opus' })
    const noWebm = await planExport({ ...vertical, format: 'webm' }, fakeCaps({ video: ['avc'] }))
    expect(noWebm.webcodecs).toMatchObject({ format: 'mp4', video: 'avc' })
  })

  it('probes the real size, frame rate, and bitrate', async () => {
    const caps = fakeCaps()
    await planExport({ ...vertical, size: videoSizes.landscape, aspect: 'landscape', videoBitrate: 5_000_000 }, caps)
    expect(caps.videoProbes[0]).toMatchObject({ width: 1920, height: 1080, frameRate: 30, bitrate: 5_000_000 })
  })

  it('skips audio when none is wanted', async () => {
    const plan = await planExport({ ...vertical, wantAudio: false }, fakeCaps())
    expect(plan.webcodecs?.audio).toBeNull()
  })

  it('plans only the MediaRecorder engine without WebCodecs, or when forced', async () => {
    const recorder = ['video/webm;codecs=vp8,opus', 'video/webm']
    const none = await planExport(vertical, fakeCaps({ webCodecs: false, recorder }))
    expect(none.webcodecs).toBeNull()
    expect(none.recorder).toMatchObject({ engine: 'mediarecorder', format: 'webm', mime: 'video/webm;codecs=vp8,opus' })

    const forced = await planExport({ ...vertical, forceFallback: true }, fakeCaps({ recorder }))
    expect(forced.webcodecs).toBeNull()
    expect(forced.recorder).not.toBeNull()
  })

  it('keeps a recorder plan alongside WebCodecs so a failed encode can fall back', async () => {
    const plan = await planExport(vertical, fakeCaps({ recorder: ['video/webm'] }))
    expect(plan.webcodecs).not.toBeNull()
    expect(plan.recorder?.mime).toBe('video/webm')
  })

  it('uses a silent WebCodecs file only as a last resort', async () => {
    const silent = await planExport(vertical, fakeCaps({ audio: [] }))
    expect(silent.webcodecs).toMatchObject({ video: 'avc', audio: null })
    const withRecorder = await planExport(vertical, fakeCaps({ audio: [], recorder: ['video/webm'] }))
    expect(withRecorder.webcodecs).toBeNull()
    expect(withRecorder.recorder).not.toBeNull()
  })

  it('returns nothing when no engine works', async () => {
    const plan = await planExport(vertical, fakeCaps({ video: [], recorder: [] }))
    expect(plan).toEqual({ webcodecs: null, recorder: null })
  })
})

describe('codec preference table', () => {
  it('lists H.264 + AAC first for MP4 and VP9 + Opus first for WebM', () => {
    expect(CODEC_PREFERENCE.mp4.video[0]).toBe('avc')
    expect(CODEC_PREFERENCE.mp4.audio[0]).toBe('aac')
    expect(CODEC_PREFERENCE.webm.video[0]).toBe('vp9')
    expect(CODEC_PREFERENCE.webm.audio).toEqual(['opus'])
  })
})

describe('buildSupport', () => {
  const size = videoSizes.vertical
  const everyRecorder = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
    'video/mp4;codecs=avc1,mp4a.40.2',
    'video/mp4',
  ]

  it('reports a Chromium-like browser as MP4-first with both containers', async () => {
    const support = await buildSupport(fakeCaps({ recorder: everyRecorder }), size, 30)
    expect(support).toMatchObject({ mp4: true, webm: true, preferred: 'mp4' })
    expect(support.reason).toBeUndefined()
    expect(support.details).toMatchObject({ mp4Codecs: 'avc+aac', webmCodecs: 'vp9+opus', webCodecs: true })
  })

  it('reports a recorder-only WebM browser (Firefox-like) as WebM without MP4', async () => {
    const caps = fakeCaps({ webCodecs: false, recorder: ['video/webm;codecs=vp9,opus', 'video/webm'] })
    const support = await buildSupport(caps, size, 30)
    expect(support).toMatchObject({ mp4: false, webm: true, preferred: 'webm' })
    expect(support.details?.recorderMime).toBe('video/webm;codecs=vp9,opus')
  })

  it('reports a recorder-only MP4 browser (older Safari-like) as MP4', async () => {
    const support = await buildSupport(fakeCaps({ webCodecs: false, recorder: ['video/mp4'] }), size, 30)
    expect(support).toMatchObject({ mp4: true, webm: false, preferred: 'mp4' })
  })

  it('explains why nothing works', async () => {
    const neither = await buildSupport(fakeCaps({ webCodecs: false, mediaRecorder: false }), size, 30)
    expect(neither).toMatchObject({ mp4: false, webm: false, preferred: null })
    expect(neither.reason).toMatch(/neither|WebCodecs/i)

    const blocked = await buildSupport(fakeCaps({ video: [], recorder: [] }), size, 30)
    expect(blocked.preferred).toBeNull()
    expect(blocked.reason).toMatch(/H\.264/)
  })
})
