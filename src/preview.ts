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

/** Which child stream a chunk arrived on. */
export type OutputStream = 'stdout' | 'stderr'

/** Incremental line splitter that also reports the unfinished tail. */
export class OutputParser {
  /**
   * The unfinished tail of each stream.
   *
   * One buffer per stream, not one shared: stdout can stop mid-line while stderr
   * writes a whole line, and a shared tail would splice the two into a single
   * fabricated line — which the log view then shows as if the script printed it.
   */
  private readonly partials: Record<OutputStream, string> = { stdout: '', stderr: '' }
  private preview: string | null = null

  /** The most recent loopback URL seen so far. */
  get previewUrl(): string | null {
    return this.preview
  }

  /**
   * Feed one chunk and receive the complete lines it produced.
   * @param chunk - decoded stdout or stderr text.
   * @param stream - which stream produced it; each keeps its own unfinished tail.
   * @returns complete lines, each already stripped and length-capped.
   */
  push(chunk: string, stream: OutputStream = 'stdout'): string[] {
    const combined = this.partials[stream] + chunk
    const segments = combined.split(/\r\n|\n|\r/u)
    let tail = segments.pop() ?? ''
    if (tail.length > MAX_PARTIAL_LENGTH) tail = tail.slice(-MAX_PARTIAL_LENGTH)
    this.partials[stream] = tail
    this.observe(tail)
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