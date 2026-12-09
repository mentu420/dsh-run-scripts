/** The bounded output tail the log view reads. */
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { LogRing, MAX_LOG_BYTES } from '../src/log.ts'

describe('LogRing', () => {
  test('keeps every line while the count cap holds', () => {
    const ring = new LogRing(3)
    for (const line of ['a', 'b', 'c']) ring.push('stdout', line)
    assert.deepEqual(ring.lines().map(line => line.text), ['a', 'b', 'c'])
    assert.equal(ring.truncated, false)
    assert.equal(ring.total, 3)
  })

  test('drops the oldest line once the cap is passed', () => {
    const ring = new LogRing(2)
    for (const line of ['a', 'b', 'c']) ring.push('stdout', line)
    assert.deepEqual(ring.lines().map(line => line.text), ['b', 'c'])
    assert.equal(ring.truncated, true)
    assert.equal(ring.total, 3)
  })

  test('keeps one line for a cap below one', () => {
    const ring = new LogRing(0)
    ring.push('stdout', 'only')
    assert.deepEqual(ring.lines().map(line => line.text), ['only'])
  })

  test('stays inside the byte budget and keeps exactly the newest lines', () => {
    const ring = new LogRing(10_000)
    const half = 'x'.repeat(Math.floor(MAX_LOG_BYTES / 2))
    for (const chunk of [half, half, half]) ring.push('stdout', chunk)
    assert.equal(ring.truncated, true)
    // Three halves cannot fit: the oldest goes, the newest two stay.
    assert.equal(ring.lines().length, 2)
    assert.equal(ring.total, 3)
    const kept = ring.lines().reduce((total, line) => total + Buffer.byteLength(line.text, 'utf8'), 0)
    assert.ok(kept <= MAX_LOG_BYTES, `kept ${String(kept)} bytes`)
  })

  test('counts UTF-8 bytes, not UTF-16 units', () => {
    const ring = new LogRing(10_000)
    // 100k CJK characters are 300k bytes: the byte cap must drop them.
    ring.push('stdout', '中'.repeat(100_000))
    ring.push('stdout', 'after')
    assert.equal(ring.truncated, true)
    assert.deepEqual(ring.lines().map(line => line.text), ['after'])
  })

  test('hands out a copy so a reader cannot corrupt the accounting', () => {
    const ring = new LogRing(10)
    ring.push('stdout', 'kept')
    const handed = ring.lines() as unknown as { text: string }[]
    handed.length = 0
    assert.deepEqual(ring.lines().map(line => line.text), ['kept'])
  })

  test('tags each line with the stream it arrived on', () => {
    const ring = new LogRing(10)
    ring.push('stdout', 'out')
    ring.push('stderr', 'err')
    assert.deepEqual(ring.lines(), [
      { text: 'out', stream: 'stdout' },
      { text: 'err', stream: 'stderr' },
    ])
  })
})
