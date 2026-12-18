/**
 * The Configure surface for the bundle page.
 *
 * DeepSeek Harness renders this in the plugin manager's bundle page through the
 * `plugins.bundle.config` seat, keyed by this package name. It reads the live
 * configuration from the Host and writes only the fields the user changed, so a
 * save never resets an option the form did not show.
 *
 * Saving goes through the Loader, which restarts this plugin's row: running
 * scripts stop, which the form states before the button.
 */
import * as React from 'react'
import { DEFAULT_SHORTCUTS } from '../config.ts'
import { chordKeycaps, parseChord } from '../chord.ts'
import type { ConfigSnapshot, JsonConfigValue } from '../protocol.ts'
import { ApiError, fetchConfig, saveConfig } from './api.ts'
import type { Translate } from './types.ts'

/** Props the plugin-manager page passes to a config occupant. */
interface ConfigPageProps {
  readonly view?: 'summary' | 'page'
  readonly t?: Translate
}

/** One field the form edits. */
interface FieldSpec {
  readonly key: string
  readonly label: string
  readonly kind: 'int' | 'bool' | 'enum' | 'chord'
  readonly min?: number
  readonly max?: number
  readonly values?: readonly string[]
}

/** The editable subset: the options a user actually tunes. */
const FIELDS: readonly FieldSpec[] = [
  { key: 'scanDepth', label: 'config.scanDepth', kind: 'int', min: 1, max: 10 },
  { key: 'maxRepos', label: 'config.maxRepos', kind: 'int', min: 1, max: 500 },
  { key: 'maxConcurrentRuns', label: 'config.maxConcurrentRuns', kind: 'int', min: 1, max: 16 },
  { key: 'retainFinishedSeconds', label: 'config.retainFinishedSeconds', kind: 'int', min: 0, max: 3600 },
  { key: 'retainFailedSeconds', label: 'config.retainFailedSeconds', kind: 'int', min: 1, max: 86400 },
  { key: 'logLines', label: 'config.logLines', kind: 'int', min: 1, max: 2000 },
  { key: 'orphanPolicy', label: 'config.orphanPolicy', kind: 'enum', values: ['off', 'notify', 'reap'] },
  { key: 'orphanGraceMs', label: 'config.orphanGraceMs', kind: 'int', min: 200, max: 30000 },
  { key: 'orphanRetentionHours', label: 'config.orphanRetentionHours', kind: 'int', min: 1, max: 720 },
  { key: 'packageManager', label: 'config.packageManager', kind: 'enum', values: ['auto', 'npm', 'pnpm', 'yarn', 'bun'] },
  { key: 'includeNonGitFolders', label: 'config.includeNonGitFolders', kind: 'bool' },
  { key: 'shortcutPanel', label: 'config.shortcutPanel', kind: 'chord' },
  { key: 'shortcutWorkspace', label: 'config.shortcutWorkspace', kind: 'chord' },
  { key: 'shortcutRepo', label: 'config.shortcutRepo', kind: 'chord' },
  { key: 'shortcutSearch', label: 'config.shortcutSearch', kind: 'chord' },
]

/** Read one numeric or textual value out of the snapshot. */
function valueOf(snapshot: ConfigSnapshot, key: string): JsonConfigValue | undefined {
  return snapshot.values[key]
}

/** The form's own state. */
interface FormState {
  readonly loading: boolean
  readonly snapshot: ConfigSnapshot | null
  /** Draft edits, keyed by field. */
  readonly draft: Record<string, JsonConfigValue>
  readonly saving: boolean
  readonly saved: boolean
  readonly error: string | null
}

/**
 * Render the Configure form, or the one-line summary the page asks for.
 * @param props - the view the page requests and the localized translator.
 */
export function RunScriptsConfigPage(props: ConfigPageProps): React.ReactElement {
  const t: Translate = props.t ?? ((key: string) => key)
  if (props.view === 'summary') {
    return React.createElement('span', null, t('config.summary'))
  }
  return React.createElement(ConfigForm, { t })
}

/** The editable form, mounted only for `view: 'page'`. */
function ConfigForm({ t }: { readonly t: Translate }): React.ReactElement {
  const [state, setState] = React.useState<FormState>({
    loading: true,
    snapshot: null,
    draft: {},
    saving: false,
    saved: false,
    error: null,
  })

  React.useEffect(() => {
    let live = true
    void fetchConfig().then(
      (snapshot) => { if (live) setState(current => ({ ...current, loading: false, snapshot })) },
      (error: unknown) => {
        if (!live) return
        setState(current => ({ ...current, loading: false, error: errorCode(error) }))
      },
    )
    return () => { live = false }
  }, [])

  if (state.loading) {
    return React.createElement('p', { className: 'drs-cfg-note' }, t('config.loading'))
  }
  if (state.snapshot === null) {
    return React.createElement('p', { className: 'drs-cfg-error', role: 'alert' },
      t('error.config-failed'))
  }

  const snapshot = state.snapshot
  const readOnly = !snapshot.editable

  /** Record one draft edit. */
  const edit = (key: string, value: JsonConfigValue): void => {
    setState(current => ({
      ...current,
      saved: false,
      draft: { ...current.draft, [key]: value },
    }))
  }

  /** Send only the fields that differ from the loaded snapshot. */
  const save = async (): Promise<void> => {
    const changed: Record<string, JsonConfigValue> = {}
    for (const [key, value] of Object.entries(state.draft)) {
      if (valueOf(snapshot, key) !== value) changed[key] = value
    }
    if (Object.keys(changed).length === 0) {
      setState(current => ({ ...current, saved: true, error: null }))
      return
    }
    setState(current => ({ ...current, saving: true, error: null }))
    try {
      await saveConfig(changed)
      setState((current) => {
        const base = current.snapshot
        return {
          ...current,
          saving: false,
          saved: true,
          draft: {},
          snapshot: base === null
            ? null
            : { values: { ...base.values, ...changed }, editable: base.editable },
        }
      })
    } catch (error) {
      setState(current => ({ ...current, saving: false, error: errorCode(error) }))
    }
  }

  const rows = FIELDS.map((field) => {
    const current = state.draft[field.key] ?? valueOf(snapshot, field.key)
    return React.createElement('div', { key: field.key, className: 'drs-cfg-row' },
      React.createElement('span', { className: 'drs-cfg-label' }, t(field.label)),
      field.kind === 'chord'
        ? renderChord(field, current, readOnly, t, edit)
        : field.kind === 'bool'
        ? React.createElement('input', {
          type: 'checkbox',
          checked: current === true,
          disabled: readOnly,
          'aria-label': t(field.label),
          onChange: (event: React.ChangeEvent<HTMLInputElement>) => edit(field.key, event.target.checked),
        })
        : field.kind === 'enum'
          ? React.createElement('select', {
            className: 'drs-cfg-control',
            value: typeof current === 'string' ? current : String(current ?? ''),
            disabled: readOnly,
            'aria-label': t(field.label),
            onChange: (event: React.ChangeEvent<HTMLSelectElement>) => edit(field.key, event.target.value),
          }, (field.values ?? []).map(value => React.createElement('option', { key: value, value }, value)))
          : React.createElement('input', {
            className: 'drs-cfg-control',
            type: 'number',
            value: typeof current === 'number' ? String(current) : '',
            min: field.min,
            max: field.max,
            disabled: readOnly,
            'aria-label': t(field.label),
            onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
              const parsed = Number(event.target.value)
              if (!Number.isFinite(parsed)) return
              edit(field.key, Math.round(parsed))
            },
          }),
    )
  })

  const status = state.error !== null
    ? React.createElement('p', { className: 'drs-cfg-error', role: 'alert' }, t(`error.${state.error}`))
    : state.saved
      ? React.createElement('p', { className: 'drs-cfg-saved', role: 'status' }, t('config.saved'))
      : null

  return React.createElement('div', { className: 'drs-cfg' },
    React.createElement('p', { className: 'drs-cfg-note' }, t('config.intro')),
    readOnly ? React.createElement('p', { className: 'drs-cfg-note' }, t('config.readOnly')) : null,
    React.createElement('div', { className: 'drs-cfg-rows' }, rows),
    status,
    readOnly
      ? null
      : React.createElement('div', { className: 'drs-cfg-actions' },
        React.createElement('span', { className: 'drs-cfg-warning' }, t('config.restartWarning')),
        React.createElement('button', {
          type: 'button',
          className: 'drs-btn drs-btn-primary',
          disabled: state.saving,
          onClick: () => { void save() },
        }, state.saving ? t('config.saving') : t('config.save')),
      ),
  )
}

/**
 * Render one shortcut row: the configured text, its keycaps, and whether it parses.
 *
 * The chord is validated here as well as on the Host so the user sees the problem
 * before saving; the Host is still the authority and refuses the same strings.
 * @param field - the configuration field.
 * @param current - the draft or stored value.
 * @param readOnly - whether this profile can write configuration.
 * @param t - translator.
 * @param edit - records one draft edit.
 */
function renderChord(
  field: FieldSpec,
  current: JsonConfigValue | undefined,
  readOnly: boolean,
  t: Translate,
  edit: (key: string, value: JsonConfigValue) => void,
): React.ReactElement {
  const text = typeof current === 'string' ? current : ''
  const binding = parseChord(text)
  const keycaps = binding === null ? [] : chordKeycaps(binding, 'macos')
  return React.createElement('div', { key: field.key, className: 'drs-cfg-row' },
    React.createElement('span', { className: 'drs-cfg-label' }, t(field.label)),
    React.createElement('span', { className: 'drs-cfg-chord' },
      React.createElement('input', {
        className: 'drs-cfg-chord-input',
        type: 'text',
        value: text,
        spellCheck: false,
        disabled: readOnly,
        'aria-label': t(field.label),
        'aria-invalid': binding === null,
        title: binding === null ? t('config.chordInvalid') : keycaps.join(''),
        placeholder: DEFAULT_SHORTCUTS[field.key as keyof typeof DEFAULT_SHORTCUTS] ?? '',
        onChange: (event: React.ChangeEvent<HTMLInputElement>) => edit(field.key, event.target.value),
      }),
      binding === null
        ? React.createElement('span', { className: 'drs-cfg-error' }, t('config.chordInvalid'))
        : React.createElement('span', { className: 'drs-cfg-keycaps' },
          keycaps.map((cap, index) => React.createElement('kbd', { key: index }, cap))),
    ),
  )
}

/** Map a thrown value to the code the copy layer has a message for. */
function errorCode(error: unknown): string {
  if (error instanceof ApiError) {
    return error.code === 'network' || error.code === 'timeout' ? error.code : 'config-failed'
  }
  return 'config-failed'
}
