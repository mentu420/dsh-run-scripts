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
.drs-heading-actions { display: flex; flex: none; align-items: center; gap: 8px; }
.drs-subtitle { margin: 0 0 16px; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 20px; }

.drs-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 10px; }
.drs-toolbar-spacer { flex: 1; min-width: 8px; }
.drs-select, .drs-search {
  box-sizing: border-box;
  height: 32px;
  padding: 0 10px;
  border: 0.5px solid var(--dsw-alias-border-l3);
  border-radius: 10px;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
}
.drs-search { flex: 1; min-width: 140px; }
.drs-select:focus, .drs-search:focus { outline: none; border-color: var(--dsw-alias-state-business-primary); }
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
.drs-search:focus-visible, .drs-select:focus-visible { outline: none; }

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
.drs-failure-title {
  flex: 1;
  min-width: 0;
  color: var(--dsw-alias-state-error-primary);
  font-size: 13px;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.drs-failure-exit { flex: none; color: var(--dsw-alias-label-tertiary); font-size: 12px; }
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

/* ---- manage-repositories dialog ---- */
.drs-backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 32%, transparent);
}
.drs-dialog {
  display: flex;
  flex-direction: column;
  width: min(420px, calc(100vw - 32px));
  max-height: min(70vh, 640px);
  overflow: hidden;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: 16px;
  background: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1));
  box-shadow: var(--dsw-elevation-panel);
  color: var(--dsw-alias-label-primary);
}
.drs-dialog-head {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  padding: 12px 12px 8px 16px;
}
.drs-dialog-title { flex: 1; margin: 0; font-size: 14px; font-weight: 500; }
.drs-dialog-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}
.drs-dialog-actions {
  display: flex;
  flex: none;
  gap: 4px;
  padding: 0 8px 6px 8px;
}
.drs-dialog-list {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 4px 8px;
  scrollbar-gutter: stable;
}
.drs-dialog-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
  padding: 2px 8px;
  border-radius: 8px;
  cursor: pointer;
}
@media (hover: hover) { .drs-dialog-row:hover { background: var(--dsw-alias-interactive-bg-hover); } }
.drs-dialog-name { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.drs-dialog-path {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.drs-dialog-footer {
  display: flex;
  flex: none;
  justify-content: flex-end;
  padding: 8px 12px 12px;
}

.drs-anchor {
  display: block;
  width: 0;
  height: 0;
  overflow: hidden;
  pointer-events: none;
}
.drs-workspace-name {
  max-width: 220px;
  overflow: hidden;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.drs-hidden-count { color: var(--dsw-alias-label-tertiary); font-size: 12px; }
.drs-script-recent { opacity: 0.92; }

.drs-repos { display: flex; flex-direction: column; gap: 2px; }
.drs-repo { border-radius: 12px; }
.drs-repo-head {
  display: flex;
  align-items: center;
  gap: 2px;
  min-height: 40px;
  padding: 2px 4px;
  border-radius: 12px;
}
.drs-repo-toggle {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 10px;
  min-width: 0;
  min-height: 36px;
  padding: 4px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
@media (hover: hover) { .drs-repo-toggle:hover { background: var(--dsw-alias-interactive-bg-hover); } }
.drs-chevron { flex: none; color: var(--dsw-alias-label-tertiary); transition: transform 0.15s ease; }
.drs-chevron[data-open='true'] { transform: rotate(90deg); }
.drs-repo-title { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.drs-repo-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
.drs-repo-meta { color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 18px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.drs-repo-count { flex: none; color: var(--dsw-alias-label-tertiary); font-size: 12px; }
.drs-repo-body { padding: 0 0 8px 32px; }

.drs-recent { margin: 0 0 8px; }
.drs-recent-title {
  margin: 4px 0 2px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.drs-pkg { margin: 2px 0 0; }
.drs-pkg-head {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-height: 28px;
  padding: 2px 6px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
@media (hover: hover) { .drs-pkg-head:hover { background: var(--dsw-alias-interactive-bg-hover); } }
.drs-pkg-chevron { flex: none; color: var(--dsw-alias-label-tertiary); }
.drs-pkg-name {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.drs-pkg-count { flex: none; color: var(--dsw-alias-label-caption); font-size: 11px; }

.drs-script {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
  padding: 2px 6px 2px 4px;
  border-radius: 8px;
}
.drs-script[data-focused='true'] { background: var(--dsw-alias-interactive-bg-hover); }
@media (hover: hover) { .drs-script:hover { background: var(--dsw-alias-interactive-bg-hover); } }
.drs-script-main {
  display: flex;
  flex: 1;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
}
.drs-script-name { flex: none; font-size: 13px; }
.drs-script-command {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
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
`

/** Install the stylesheet and return its disposer. */
export function installStyles(): () => void {
  const element = document.createElement('style')
  element.dataset.dshRunScripts = 'true'
  element.textContent = STYLES
  document.head.append(element)
  return () => { element.remove() }
}