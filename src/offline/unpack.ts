/**
 * Reads a saved Unwrapped from a ZIP or a bare unwrapped.json. Loaded on demand (dynamic import) from the landing
 * page, so fflate never lands in the main bundle.
 *
 * Only `unwrapped.json` (or the legacy `wrapped.json`) is inflated: other entries are filtered out before allocation, and
 * the declared size of unwrapped.json is checked first so a zip bomb cannot ask for a huge buffer.
 */
import { unzipSync } from 'fflate'
import { MAX_JSON_BYTES, MAX_ZIP_BYTES, SAVED_JSON_NAME, SavedFileError, parseSavedJson, type SavedEnvelope } from './validate.ts'

const WRAPPED_ENTRY = /^(?:[^/\\]+[/\\])?(?:un)?wrapped\.json$/i
const CURRENT_ENTRY = /(?:^|[/\\])unwrapped\.json$/i

const isZip = (bytes: Uint8Array) => bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05)

/** Extracts the text of unwrapped.json from ZIP bytes. */
export function extractWrappedJson(zip: Uint8Array): string {
  let tooBig = false
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(zip, {
      filter: (entry) => {
        if (!WRAPPED_ENTRY.test(entry.name)) return false
        if (entry.originalSize > MAX_JSON_BYTES || entry.size > MAX_JSON_BYTES) {
          tooBig = true
          return false
        }
        return true
      },
    })
  } catch {
    throw new SavedFileError('unreadable', 'zip')
  }
  if (tooBig) throw new SavedFileError('too-big', SAVED_JSON_NAME)
  const names = Object.keys(files)
  const name = names.find((entry) => CURRENT_ENTRY.test(entry)) ?? names[0]
  const data = name === undefined ? undefined : files[name]
  if (!data) throw new SavedFileError('missing-file', SAVED_JSON_NAME)
  return new TextDecoder('utf-8').decode(data)
}

/** Validates the bytes of a picked file (ZIP or JSON) and returns the saved Unwrapped. Throws `SavedFileError`. */
export function readSavedBytes(bytes: Uint8Array): SavedEnvelope {
  if (bytes.length > MAX_ZIP_BYTES) throw new SavedFileError('too-big', 'file')
  if (isZip(bytes)) return parseSavedJson(extractWrappedJson(bytes))
  if (bytes.length > MAX_JSON_BYTES) throw new SavedFileError('too-big', 'json')
  return parseSavedJson(new TextDecoder('utf-8').decode(bytes))
}

function readBytes(file: Blob): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === 'function') return file.arrayBuffer().then((buffer) => new Uint8Array(buffer))
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(file)
  })
}

/** Reads a File from an `<input type="file">` or a drop. Size is checked before a single byte is read. */
export async function readSavedFile(file: File): Promise<SavedEnvelope> {
  if (file.size > MAX_ZIP_BYTES) throw new SavedFileError('too-big', 'file')
  let bytes: Uint8Array
  try {
    bytes = await readBytes(file)
  } catch {
    throw new SavedFileError('unreadable', 'read')
  }
  return readSavedBytes(bytes)
}
