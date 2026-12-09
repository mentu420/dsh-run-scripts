/** Inline glyphs, drawn with `currentColor` so the host theme tints them. */
import * as React from 'react'
import type { PanelIconProps } from './types.ts'

/** Shared SVG frame. */
function glyph(size: number, children: React.ReactNode, filled = false): React.ReactElement {
  return React.createElement('svg', {
    viewBox: '0 0 16 16',
    width: size,
    height: size,
    'aria-hidden': true,
    style: { display: 'block', flex: 'none' },
    fill: filled ? 'currentColor' : 'none',
    stroke: filled ? 'none' : 'currentColor',
    strokeWidth: filled ? 0 : 1.4,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  }, children)
}

/** Sidebar entry: a terminal prompt with a play mark. */
export function RunScriptsIcon({ size = 16 }: PanelIconProps): React.ReactElement {
  return glyph(size, [
    React.createElement('path', { key: 'frame', d: 'M2.2 3.4h11.6v9.2H2.2z', rx: 1.6 }),
    React.createElement('path', { key: 'prompt', d: 'M4.8 7.2 6.4 8.6 4.8 10' }),
    React.createElement('path', { key: 'play', d: 'M9.2 7.2v2.9l2.4-1.45z', fill: 'currentColor', stroke: 'none' }),
  ])
}

/** Chevron used by the accordion. */
export function ChevronRight(): React.ReactElement {
  return glyph(12, React.createElement('path', { d: 'M5.5 3.5 9.5 8l-4 4.5' }))
}

/** Play triangle for a script's run control. */
export function PlayGlyph(): React.ReactElement {
  return glyph(12, React.createElement('path', { d: 'M5.5 3.6 11 8l-5.5 4.4z' }), true)
}

/** Restart: a clockwise arrow, used to relaunch a running script. */
export function RestartGlyph(): React.ReactElement {
  return glyph(12, [
    React.createElement('path', { key: 'arc', d: 'M12.4 7a5.2 5.2 0 1 1-5.2-5.2c1.45 0 2.84.58 3.87 1.62L12.4 4.77' }),
    React.createElement('path', { key: 'head', d: 'M12.4 2.2v2.9h-2.9' }),
  ])
}

/** Close glyph. */
export function CloseGlyph(): React.ReactElement {
  return glyph(12, [
    React.createElement('path', { key: 'a', d: 'M4.2 4.2l7.6 7.6' }),
    React.createElement('path', { key: 'b', d: 'M11.8 4.2l-7.6 7.6' }),
  ])
}

/** Collapse-to-pill glyph. */
export function MinimizeGlyph(): React.ReactElement {
  return glyph(12, React.createElement('path', { d: 'M4 8h8' }))
}

/** Restore glyph for the minimised card. */
export function RestoreGlyph(): React.ReactElement {
  return glyph(12, React.createElement('path', { d: 'M4 10.5 8 6.5l4 4' }))
}

/** External-link arrow for the preview action. */
export function PreviewGlyph(): React.ReactElement {
  return glyph(12, [
    React.createElement('path', { key: 'a', d: 'M7 3.5h5.5V9' }),
    React.createElement('path', { key: 'b', d: 'M12.5 3.5 6.5 9.5' }),
  ])
}
/** Trash glyph: remove one entry from a list. */
export function TrashGlyph(): React.ReactElement {
  return glyph(12, [
    React.createElement('path', { key: 'lid', d: 'M3 4.6h10' }),
    React.createElement('path', { key: 'body', d: 'M5 4.6v8h6v-8' }),
    React.createElement('path', { key: 'handle', d: 'M6.4 4.6V3.2h3.2v1.4' }),
    React.createElement('path', { key: 'rib', d: 'M6.9 6.8v3.6M9.1 6.8v3.6' }),
  ])
}

/** Folder glyph: a repository or package in the pickers. */
export function FolderGlyph(): React.ReactElement {
  return glyph(13, React.createElement('path', {
    d: 'M2.2 4.6a1 1 0 0 1 1-1h2.9l1.3 1.6h5.4a1 1 0 0 1 1 1v5.2a1 1 0 0 1-1 1H3.2a1 1 0 0 1-1-1Z',
  }))
}

/** Clock glyph: one recently run command. */
export function ClockGlyph(): React.ReactElement {
  return glyph(13, [
    React.createElement('circle', { key: 'face', cx: 8, cy: 8, r: 5.6 }),
    React.createElement('path', { key: 'hands', d: 'M8 4.9V8l2.2 1.4' }),
  ])
}

/** Chevron pointing down, used by a collapsed group header. */
export function ChevronDown(): React.ReactElement {
  return glyph(12, React.createElement('path', { d: 'M3.5 6 8 10.5 12.5 6' }))
}

/** Terminal glyph: read one run's output. */
export function LogGlyph(): React.ReactElement {
  return glyph(12, [
    React.createElement('path', { key: 'chevron', d: 'M4 5.2 6.4 7.4 4 9.6' }),
    React.createElement('path', { key: 'line', d: 'M7.6 9.8h4.4' }),
  ])
}

/** Copy glyph: put the output on the clipboard. */
export function CopyGlyph(): React.ReactElement {
  return glyph(12, [
    React.createElement('path', { key: 'front', d: 'M5.6 2.6h6.2v8.2H5.6z' }),
    React.createElement('path', { key: 'back', d: 'M3.4 5.2v8.2h6.2' }),
  ])
}
