/**
 * Output post-processing: terminal escape removal, line buffering, and the
 * loopback URL a dev server prints, which becomes the card's preview action.
 */

/** CSI, OSC, and single-character escape sequences, including colour codes. */
const OSC_SEQUENCE = /\u001B\][^\u0007\u001B]*(?:\u0007|\u001B\\)/g
const CSI_SEQUENCE = /[\u001B\u009B][[\]()#;?]*(?:(?:[a-zA-Z\d]*(?:;[-a-zA-Z\d/#&.:=?%@~_]*)*)?\u0007|(?:(?:\d{1,4}(?:;\d{0,4})*)?[\dA-PR-TZcf-nq-uy=><~]))/g

/** Anything a terminal would consume but a card would render literally. */
export function stripAnsi(text: string): string {
  return text.replace(OSC_SEQUENCE, '').replace(CSI_SEQUENCE, '')
}

/** Longest single output line kept; the tail of a longer line is dropped. */
export const MAX_LINE_LENGTH = 4000

/** How much of an unfinished line is retained between chunks. */
const MAX_PARTIAL_LENGTH = 4096

/** Hosts a browser can reach the running server on. */
const LOOPBACK_URL = /\bhttps?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(?::\d{1,5})?(?:\/[^\s'"`<>\\]*)?/gi

/** Punctuation that ends a sentence rather than a URL. */
const TRAILING_PUNCTUATION = /[.,;:!?'"`\])}]+$/u

/**
 * Extract the last loopback URL printed in one chunk of text.
 * @param text - raw output, escape sequences optional.
 * @returns the URL without trailing punctuation, or `null` when none is present.
 */
export function extractPreviewUrl(text: string): string | null {
  const matches = stripAnsi(text).match(LOOPBACK_URL)
  if (matches === null) return null
  const last = matches[matches.length - 1]
  if (last === undefined) return null
  const trimmed = last.replace(TRAILING_PUNCTUATION, '')
  return trimmed.length > 'https://'.length ? trimmed : null
}

/** Incremental line splitter that also reports the unfinished tail. */
export class OutputParser {
  private partial = ''
  private preview: string | null = null

  /** The most recent loopback URL seen so far. */
  get previewUrl(): string | null {
    return this.preview
  }

  /**
   * Feed one chunk and receive the complete lines it produced.
   * @param chunk - decoded stdout or stderr text.
   * @returns complete lines, each already stripped and length-capped.
   */
  push(chunk: string): string[] {
    const combined = this.partial + chunk
    const segments = combined.split(/\r\n|\n|\r/u)
    this.partial = segments.pop() ?? ''
    if (this.partial.length > MAX_PARTIAL_LENGTH) this.partial = this.partial.slice(-MAX_PARTIAL_LENGTH)
    this.observe(this.partial)
    const lines: string[] = []
    for (const segment of segments) {
      const clean = stripAnsi(segment).trimEnd().slice(0, MAX_LINE_LENGTH)
      this.observe(clean)
      if (clean.trim() !== '') lines.push(clean)
    }
    return lines
  }

  /** Re-scan one piece of text for a loopback URL. */
  private observe(text: string): void {
    if (!text.includes('://')) return
    const found = extractPreviewUrl(text)
    if (found !== null) this.preview = found
  }
}