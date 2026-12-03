import { WrappedError } from '../../data/errors.ts'

/** Neither WebCodecs nor MediaRecorder can produce a video in this browser. */
export class ExportUnsupportedError extends WrappedError {}

/** Encoding started but failed (encoder error, out of memory, muxer error...). `cause` carries the original error. */
export class ExportFailedError extends WrappedError {}
