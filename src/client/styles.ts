/**
 * One stylesheet for the panel and the card.
 *
 * Every colour is a host theme token, so light and dark themes follow the app
 * without a second rule set. Class names carry the `drs-` prefix so nothing
 * collides with host styles.
 */

/** Stylesheet text injected once per page. */
export const STYLES = `
.drs-page {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-base);
  font-size: 14px;
  line-height: 1.6;
}
.drs-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
  scrollbar-gutter: stable;
  overscroll-behavior: contain;
}
.drs-content {
  max-width: 960px;
  margin: 0 auto;
  padding: 0 clamp(24px, 4vw, 48px) 48px;
}
@media (max-width: 767px) { .drs-content { padding-inline: 20px; } }

.drs-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding-top: 28px;
  margin-bottom: 16px;
}
[data-platform='darwin'] .drs-heading { padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px)); }
.drs-heading h1 { flex: 0 1 auto; min-width: 0; margin: 0; font-size: 20px; line-height: 28px; font-weight: 500; }
.drs-subtitle { margin: 0 0 16px; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 20px; }

.drs-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 10px; }
.drs-toolbar-spacer { flex: 1; min-width: 8px; }

.drs-search {
  box-sizing: border-box;
  flex: 1;
  min-width: 140px;
  height: 32px;
  padding: 0 10px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: 10px;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
}
.drs-search:focus {
  outline: none;
  border-color: var(--dsw-alias-state-business-primary);
}

.drs-search::placeholder { color: var(--dsw-alias-label-caption); }

.drs-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border: 0;
  border-radius: 16px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  white-space: nowrap;
  cursor: pointer;
}
@media (hover: hover) { .drs-btn:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); } }
.drs-btn:disabled { color: var(--dsw-alias-label-caption); cursor: default; background: transparent; }
.drs-btn-primary { background: var(--dsw-alias-state-business-primary); color: var(--dsw-alias-label-primary-foreground); }
@media (hover: hover) { .drs-btn-primary:hover { background: var(--dsw-alias-state-business-primary); color: var(--dsw-alias-label-primary-foreground); opacity: 0.9; } }
.drs-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  cursor: pointer;
}
@media (hover: hover) { .drs-icon-btn:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); } }
.drs-icon-btn:disabled { color: var(--dsw-alias-label-caption); cursor: default; background: transparent; }
.drs-page :focus-visible, .drs-card :focus-visible {
  outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
}
/* Rows and section headers are dense list items: an inset ring marks focus
   without drawing a box around the whole row. */
.drs-row:focus-visible,
.drs-section-toggle:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 2px var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
}
.drs-stats { margin: 0 0 12px; color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 20px; }
.drs-warning {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0 0 12px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--dsw-specific-sidebar-fill);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
}
.drs-warning-list { display: block; margin: 0 0 12px; padding-left: 26px; list-style: disc; }
.drs-warning-list li { margin: 1px 0; }
.drs-keyhint {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 3px;
  margin-right: 4px;
}
.drs-keyhint kbd {
  box-sizing: border-box;
  min-width: 20px;
  padding: 1px 5px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: 5px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  line-height: 16px;
  text-align: center;
}
.drs-failure {
  margin: 0 0 12px;
  padding: 10px 12px;
  border: 0.5px solid var(--dsw-alias-state-error-primary);
  border-radius: 10px;
}
.drs-failure-head { display: flex; align-items: center; gap: 8px; }
.drs-failure-text { display: flex; flex: 1; align-items: baseline; gap: 8px; min-width: 0; }
.drs-failure-actions { display: flex; flex: none; align-items: center; gap: 8px; }
.drs-failure-title {
  min-width: 0;
  color: var(--dsw-alias-state-error-primary);
  font-size: 13px;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.drs-failure-exit { flex: none; color: var(--dsw-alias-label-tertiary); font-size: 12px; }
/* The banner is a line of text, so its action keeps the compact height. */
.drs-failure .drs-btn { height: 26px; padding: 0 8px; font-size: 12px; }
/* Leftover processes: a warning surface, never an error one — nothing is broken. */
.drs-orphans {
  margin: 0 0 12px;
  padding: 10px 12px;
  border: 0.5px solid var(--dsw-alias-border-secondary);
  border-radius: 10px;
  background: var(--dsw-alias-bg-elevated);
}
.drs-orphans-head { display: flex; align-items: center; gap: 8px; }
.drs-orphans-title { flex: 1; min-width: 0; font-size: 13px; font-weight: 500; }
.drs-orphans-hint {
  margin: 4px 0 0;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
}
.drs-orphan-list { display: flex; flex-direction: column; gap: 6px; margin: 8px 0 0; padding: 0; list-style: none; }
.drs-orphan { display: flex; align-items: center; gap: 8px; }
.drs-orphan-main { display: flex; flex: 1; flex-direction: column; gap: 2px; min-width: 0; }
.drs-orphan-name {
  min-width: 0;
  font-size: 13px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.drs-orphan-meta {
  min-width: 0;
  color: var(--dsw-alias-label-tertiary);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.drs-orphan-blocked { color: var(--dsw-alias-label-tertiary); font-size: 11.5px; }
.drs-orphan-actions { display: flex; flex: none; align-items: center; gap: 8px; }
.drs-orphans .drs-btn { height: 26px; padding: 0 8px; font-size: 12px; }
.drs-failure-line {
  margin: 6px 0 0;
  max-height: 96px;
  overflow: auto;
  color: var(--dsw-alias-label-secondary);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11.5px;
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.drs-error {
  margin: 0 0 12px;
  padding: 10px 12px;
  border: 0.5px solid var(--dsw-alias-state-error-primary);
  border-radius: 10px;
  color: var(--dsw-alias-state-error-primary);
  font-size: 12px;
  line-height: 18px;
}
@media (hover: hover) {  }

.drs-anchor {
  display: block;
  width: 0;
  height: 0;
  overflow: hidden;
  pointer-events: none;
}
@media (hover: hover) {  }
@media (hover: hover) {  }
@media (hover: hover) {  }
.drs-run-btn {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: 50%;
  background: transparent;
  color: var(--dsw-alias-state-business-primary);
  cursor: pointer;
}
@media (hover: hover) { .drs-run-btn:hover { border-color: var(--dsw-alias-state-business-primary); background: var(--dsw-alias-bg-layer-1); } }
.drs-run-btn:disabled { border-color: var(--dsw-alias-border-l1); color: var(--dsw-alias-label-caption); cursor: default; }
.drs-running-dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--dsw-alias-state-business-primary);
}

.drs-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 56px 20px;
  text-align: center;
  color: var(--dsw-alias-label-tertiary);
  font-size: 14px;
}
.drs-empty-title { margin: 0; font-size: 14px; font-weight: 500; color: var(--dsw-alias-label-secondary); }
.drs-empty-hint { margin: 0; font-size: 12px; line-height: 18px; }
.drs-hint {
  margin: 0 0 12px;
  color: var(--dsw-alias-label-caption);
  font-size: 11px;
  line-height: 18px;
}

/* ---- configure form (plugin-manager bundle page) ---- */
.drs-cfg { display: flex; flex-direction: column; gap: 10px; padding: 16px 0; }
.drs-cfg-note {
  margin: 0;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  line-height: 18px;
}
.drs-cfg-rows { display: flex; flex-direction: column; gap: 2px; }
.drs-cfg-row {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 34px;
  padding: 2px 0;
}
.drs-cfg-label {
  flex: 1;
  min-width: 0;
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
}
.drs-cfg-control {
  box-sizing: border-box;
  flex: none;
  width: 132px;
  height: 30px;
  padding: 0 8px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: 8px;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
}
.drs-cfg-control:focus { outline: none; border-color: var(--dsw-alias-state-business-primary); }
.drs-cfg-control:disabled { color: var(--dsw-alias-label-caption); border-color: var(--dsw-alias-border-l1); }
.drs-cfg-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  justify-content: flex-end;
}
.drs-cfg-warning { flex: 1; color: var(--dsw-alias-label-tertiary); font-size: 12px; }
.drs-cfg-saved { margin: 0; color: var(--dsw-alias-state-success-primary); font-size: 12px; }
.drs-cfg-error { margin: 0; color: var(--dsw-alias-state-error-primary); font-size: 12px; }

/* ---- toolbar: workspace → repository → search on one row ---- */
.drs-toolbar-main {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}
.drs-select-btn {
  display: inline-flex;
  flex: 0 1 auto;
  align-items: center;
  gap: 6px;
  min-width: 0;
  height: 32px;
  padding: 0 10px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: 10px;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.drs-select-btn[aria-expanded='true'] { border-color: var(--dsw-alias-state-business-primary); }
.drs-select-btn:disabled { color: var(--dsw-alias-label-caption); cursor: default; }
@media (hover: hover) { .drs-select-btn:not(:disabled):hover { background: var(--dsw-alias-interactive-bg-hover); } }
.drs-select-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.drs-toolbar-main .drs-search { flex: 1 1 200px; min-width: 120px; }

/* ---- picker: a local dropdown anchored under the toolbar ---- */
.drs-picker-backdrop { position: fixed; inset: 0; z-index: 40; }
.drs-picker {
  /* Fixed: the left/top come from the trigger's measured rect, so the layer
     follows the button when the panel scrolls or the column resizes. */
  position: fixed;
  z-index: 41;
  display: flex;
  flex-direction: column;
  width: min(380px, calc(100vw - 24px));
  max-width: calc(100vw - 24px);
  max-height: 320px;
  overflow: hidden;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: 14px;
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: var(--dsw-elevation-panel);
}
.drs-picker-head { flex: none; padding: 8px 8px 4px; }
.drs-picker-filter {
  box-sizing: border-box;
  width: 100%;
  height: 30px;
  padding: 0 8px;
  border: 0;
  border-bottom: 0.5px solid var(--dsw-alias-border-l1);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
}
.drs-picker-filter:focus { outline: none; }
.drs-picker-list { flex: 1; min-height: 0; overflow: auto; padding: 4px; }
.drs-picker-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
  padding: 2px 8px;
  border-radius: 8px;
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  cursor: pointer;
}
.drs-picker-row[data-active='true'] { background: var(--dsw-alias-interactive-bg-hover); }
.drs-picker-row[aria-selected='true'] { font-weight: 500; }
.drs-picker-name { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.drs-picker-detail {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.drs-picker-empty {
  margin: 0;
  padding: 12px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  text-align: center;
}

/* ---- list: a section header followed by its rows ---- */
.drs-rows { display: flex; flex-direction: column; gap: 1px; }
.drs-section-head { display: flex; align-items: center; margin-top: 4px; }
.drs-section-toggle {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 6px;
  min-height: 30px;
  padding: 2px 6px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
@media (hover: hover) { .drs-section-toggle:hover { background: var(--dsw-alias-interactive-bg-hover); } }
.drs-section-chevron { flex: none; color: var(--dsw-alias-label-tertiary); transition: transform 0.15s ease; }
.drs-section-chevron[data-open='true'] { transform: rotate(90deg); }
.drs-section-name { color: var(--dsw-alias-label-secondary); font-size: 12px; font-weight: 500; }
.drs-section-static { cursor: default; }
@media (hover: hover) { .drs-section-static:hover { background: transparent; } }
.drs-section-count { flex: 1; color: var(--dsw-alias-label-caption); font-size: 11px; }
.drs-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 34px;
  padding: 4px 6px;
  border-radius: 8px;
}
.drs-row[data-focused='true'] { background: var(--dsw-alias-interactive-bg-hover); }
@media (hover: hover) { .drs-row:hover { background: var(--dsw-alias-interactive-bg-hover); } }
.drs-row-recent { background: var(--dsw-alias-bg-layer-2); }
.drs-row-glyph { flex: none; display: inline-flex; color: var(--dsw-alias-label-tertiary); }
.drs-row-main { display: flex; flex: 1; align-items: baseline; gap: 8px; min-width: 0; }
.drs-row-title { flex: none; font-size: 13px; }
.drs-row-command {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.drs-row-when {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 4px;
  color: var(--dsw-alias-label-tertiary);
}
.drs-row-ago {
  flex: none;
  min-width: 52px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  text-align: right;
}
.drs-badge {
  flex: none;
  max-width: 180px;
  overflow: hidden;
  padding: 1px 7px;
  border-radius: 9px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ---- configure form: shortcut rows ---- */
.drs-cfg-chord { display: flex; flex: none; align-items: center; gap: 8px; }
.drs-cfg-chord-input {
  box-sizing: border-box;
  width: 180px;
  height: 30px;
  padding: 0 8px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: 8px;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
}
.drs-cfg-chord-input:focus { outline: none; border-color: var(--dsw-alias-state-business-primary); }
.drs-cfg-chord-input[aria-invalid='true'] { border-color: var(--dsw-alias-state-error-primary); }
.drs-cfg-keycaps { display: inline-flex; gap: 3px; }
.drs-cfg-keycaps kbd {
  box-sizing: border-box;
  min-width: 20px;
  padding: 1px 5px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: 5px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  line-height: 16px;
  text-align: center;
}

/* ---- floating card ---- */
.drs-card {
  position: fixed;
  z-index: 30;
  display: flex;
  flex-direction: column;
  width: min(380px, calc(100vw - 24px));
  max-height: 55vh;
  overflow: hidden;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: 14px;
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: var(--dsw-elevation-panel);
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 1.5;
  pointer-events: auto;
}
.drs-pill {
  position: fixed;
  z-index: 30;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 10px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: 16px;
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: var(--dsw-elevation-panel);
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
  pointer-events: auto;
}
@media (hover: hover) { .drs-pill:hover { border-color: var(--dsw-alias-state-business-primary); } }
.drs-pill-count {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  font-weight: 500;
}
.drs-pill-alert {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--dsw-alias-state-error-primary);
}
.drs-card-head {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  padding: 6px 8px 6px 12px;
}
.drs-card-title { flex: 1; min-width: 0; font-size: 13px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.drs-card-notice {
  flex: none;
  padding: 4px 12px 8px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.drs-card-notice[data-tone='error'] { color: var(--dsw-alias-state-error-primary); }
.drs-card-rows {
  display: flex;
  flex-direction: column;
  gap: 4px;
  overflow: auto;
  padding: 0 8px 8px;
}
.drs-card-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 34px;
  padding: 6px 8px;
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-2);
}
@media (hover: hover) { .drs-card-row:hover { background: var(--dsw-alias-interactive-bg-hover); } }
.drs-card-row-main { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.drs-card-row-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; }
.drs-card-row-sub { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-tertiary); font-size: 11px; }
.drs-dot { flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-state-business-primary); }
.drs-preview-btn {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 4px;
  max-width: 132px;
  overflow: hidden;
  padding: 2px 8px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: 10px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}
.drs-preview-url { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@media (max-width: 360px) {
  .drs-preview-url { display: none; }
  .drs-preview-btn { padding: 2px 6px; }
}
.drs-preview-btn:disabled { color: var(--dsw-alias-label-caption); border-color: var(--dsw-alias-border-l1); cursor: default; }
@media (hover: hover) { .drs-preview-btn:not(:disabled):hover { border-color: var(--dsw-alias-state-business-primary); color: var(--dsw-alias-label-primary); } }

/* ---- modal dialog ---- */
.drs-dialog-layer {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}
.drs-dialog-backdrop {
  position: absolute;
  inset: 0;
  background: var(--dsw-alias-bg-mask-1);
}
.drs-dialog {
  position: relative;
  display: flex;
  flex-direction: column;
  width: min(880px, 100%);
  max-height: min(80vh, 720px);
  overflow: hidden;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: 16px;
  background: var(--dsw-alias-bg-base);
  box-shadow: var(--dsw-elevation-panel);
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  line-height: 1.6;
}
.drs-dialog-head {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 16px 12px 20px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l1);
}
.drs-dialog-title {
  min-width: 0;
  margin: 0;
  font-size: 15px;
  line-height: 22px;
  font-weight: 500;
}
.drs-dialog-body {
  display: flex;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}
/* The run log: the same frame, sized for reading a tail rather than a form. */
.drs-log-dialog {
  width: min(720px, 100%);
}
.drs-log-title {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.drs-log-actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 6px;
}
.drs-status-chip {
  flex: none;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
}
.drs-status-chip[data-status='running'] { color: var(--dsw-alias-state-business-primary); }
.drs-status-chip[data-status='failed'] { color: var(--dsw-alias-state-error-primary); }
.drs-log-note-error { color: var(--dsw-alias-state-error-primary); }
.drs-log-note,
.drs-log-command {
  flex: none;
  margin: 0;
  padding: 8px 20px 0;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
}
.drs-log-command {
  padding-top: 4px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.drs-log-body {
  flex: 1;
  min-height: 0;
  margin: 0;
  padding: 10px 20px 16px;
  overflow: auto;
  color: var(--dsw-alias-label-secondary);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.drs-log-body:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary);
  outline-offset: -2px;
}
.drs-log-line { display: block; }
.drs-log-line[data-stream='stderr'] { color: var(--dsw-alias-state-error-primary); }
.drs-log-empty {
  margin: 0;
  padding: 24px 20px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 13px;
}
/* The modal owns the frame, so the panel drops its page chrome inside it. */
.drs-page-dialog {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  height: auto;
  background: transparent;
}
.drs-page-dialog .drs-heading {
  padding-top: 0;
  margin-bottom: 12px;
}
.drs-page-dialog .drs-content {
  max-width: none;
  padding: 16px 20px 20px;
}
.drs-page-dialog .drs-subtitle {
  margin-bottom: 12px;
}
@media (max-width: 767px) {
  .drs-dialog-layer { padding: 0; }
  .drs-dialog {
    width: 100%;
    max-height: 100vh;
    height: 100%;
    max-height: 100dvh;
    border: 0;
    border-radius: 0;
  }
  .drs-page-dialog .drs-content { padding-inline: 16px; }
}
`

/** Install the stylesheet and return its disposer. */
export function installStyles(): () => void {
  const element = document.createElement('style')
  element.dataset.dshRunScripts = 'true'
  element.textContent = STYLES
  document.head.append(element)
  return () => { element.remove() }
}
