// Client-side checks for an uploaded photo, run before anything is sent.

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024
const ACCEPTED_TYPES = ['image/jpeg', 'image/png']
const ACCEPTED_EXT = /\.(jpe?g|png)$/i

/** null when the file can be sent, otherwise the message to show under the drop zone. */
export function validateUpload(file: Pick<File, 'name' | 'type' | 'size'>): string | null {
  const typeOk = file.type ? ACCEPTED_TYPES.includes(file.type) : ACCEPTED_EXT.test(file.name)
  if (!typeOk) return `${file.name} is not a JPG or PNG.`
  if (file.size > MAX_UPLOAD_BYTES) {
    return `${file.name} is ${(file.size / (1024 * 1024)).toFixed(1)} MB. The limit is 10 MB.`
  }
  return null
}

/** A safe base name for download files: the photo name without its extension. */
export function fileStem(name: string): string {
  const stem = name.replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '_')
  return stem || 'photo'
}
