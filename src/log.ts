/**
 * Bounded per-run output history.
 *
 * The run table keeps only the last line, which is enough for the card's notice
 * and useless for a stack trace: the line that explains a failure sits above the
 * final one. Every line the parser completes is therefore also kept here, capped
 * by a line count and a byte budget. Dropping the oldest line is the point — an
 * output log is read from its tail.
 */

/** Which child stream produced one retained line. */
export type LogStream = 'stdout' | 'stderr'

/** One retained output line. */
export interface LogLine {
  readonly text: string
  readonly stream: LogStream
}

/** Hard cap on one run's retained bytes, independent of the configured line count. */
export const MAX_LOG_BYTES = 256 * 1024

/** Byte size of one line, so the cap means bytes rather than UTF-16 units. */
function byteLength(text: string): number {
  return Buffer.byteLength(text, 'utf8')
}

/** Keep the most recent lines of one run within both caps. */
export class LogRing {
  private readonly kept: LogLine[] = []
  private bytes = 0
  private seen = 0
  private dropped = false

  /**
   * @param maxLines - how many lines to keep; at least one is always kept.
   */
  constructor(private readonly maxLines: number) {}

  /** Lines ever pushed, which is what the UI counts as "this run printed output". */
  get total(): number {
    return this.seen
  }

  /** True once a line was dropped, so the reader knows the history is partial. */
  get truncated(): boolean {
    return this.dropped
  }

  /** Retained lines, oldest first. */
  lines(): readonly LogLine[] {
    return [...this.kept]
  }

  /**
   * Append one completed line.
   * @param stream - the child stream it arrived on.
   * @param text - the line, already stripped of escape sequences.
   */
  push(stream: LogStream, text: string): void {
    this.seen += 1
    this.kept.push({ text, stream })
    this.bytes += byteLength(text)
    this.trim()
  }

  /** Enforce both caps, oldest line first. */
  private trim(): void {
    const limit = Math.max(1, Math.floor(this.maxLines))
    while (this.kept.length > limit) this.dropOldest()
    while (this.bytes > MAX_LOG_BYTES && this.kept.length > 1) this.dropOldest()
  }

  /** Remove the first retained line and account for its bytes. */
  private dropOldest(): void {
    const gone = this.kept.shift()
    if (gone === undefined) return
    this.bytes -= byteLength(gone.text)
    this.dropped = true
  }
}
