/** Output post-processing: escape removal, URL detection, line buffering. */
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { extractPreviewUrl, OutputParser, stripAnsi } from '../src/preview.ts'

describe('stripAnsi', () => {
  test('removes colour and cursor sequences', () => {
    assert.equal(stripAnsi('\u001B[32mready\u001B[39m'), 'ready')
    assert.equal(stripAnsi('\u001B[1;31mfailed\u001B[0m: reason'), 'failed: reason')
  })

  test('removes an OSC title sequence', () => {
    assert.equal(stripAnsi('\u001B]0;vite\u0007serving'), 'serving')
  })

  test('leaves plain text untouched', () => {
    assert.equal(stripAnsi('  ready in 320 ms  '), '  ready in 320 ms  ')
  })
})

describe('extractPreviewUrl', () => {
  test('finds a localhost URL', () => {
    assert.equal(extractPreviewUrl('  Local:   http://localhost:5173/'), 'http://localhost:5173/')
  })

  test('finds 127.0.0.1, ::1, and 0.0.0.0 addresses', () => {
    assert.equal(extractPreviewUrl('http://127.0.0.1:3000'), 'http://127.0.0.1:3000')
    assert.equal(extractPreviewUrl('listening on https://[::1]:8443/app'), 'https://[::1]:8443/app')
    assert.equal(extractPreviewUrl('http://0.0.0.0:8080'), 'http://0.0.0.0:8080')
  })

  test('drops trailing punctuation a sentence adds', () => {
    assert.equal(extractPreviewUrl('open http://localhost:3000/.'), 'http://localhost:3000/')
    assert.equal(extractPreviewUrl('see (http://localhost:3000)'), 'http://localhost:3000')
  })

  test('takes the last address when several are printed', () => {
    assert.equal(
      extractPreviewUrl('http://localhost:3000 then http://localhost:4000'),
      'http://localhost:4000',
    )
  })

  test('ignores a public URL', () => {
    assert.equal(extractPreviewUrl('see https://example.com/docs for details'), null)
  })

  test('ignores text without an address', () => {
    assert.equal(extractPreviewUrl('compiled successfully'), null)
  })
})

describe('OutputParser', () => {
  test('splits on every newline flavour and keeps complete lines', () => {
    const parser = new OutputParser()
    assert.deepEqual(parser.push('one\r\ntwo\nthr'), ['one', 'two'])
    assert.deepEqual(parser.push('ee\n'), ['three'])
  })

  test('reports a preview URL printed without a trailing newline', () => {
    const parser = new OutputParser()
    parser.push('ready - http://localhost:5173')
    assert.equal(parser.previewUrl, 'http://localhost:5173')
  })

  test('uses the latest URL from later output', () => {
    const parser = new OutputParser()
    parser.push('http://localhost:3000\n')
    parser.push('moved to http://localhost:4000\n')
    assert.equal(parser.previewUrl, 'http://localhost:4000')
  })

  test('skips blank lines but keeps them out of the returned batch', () => {
    const parser = new OutputParser()
    assert.deepEqual(parser.push('a\n\n  \nb\n'), ['a', 'b'])
  })

  test('caps one line without dropping the batch', () => {
    const parser = new OutputParser()
    const lines = parser.push(`${'x'.repeat(9000)}\nnext\n`)
    assert.equal(lines.length, 2)
    assert.equal(lines[0]?.length, 4000)
    assert.equal(lines[1], 'next')
  })
})