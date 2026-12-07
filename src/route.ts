/**
 * The one route namespace both halves agree on.
 *
 * `build.mjs` replaces both constants at build time. The `typeof` fallbacks keep
 * a direct source import (tests, ad-hoc scripts) working without a define step.
 */
export const ROUTE_PREFIX = typeof __ROUTE_PREFIX__ === 'string'
  ? __ROUTE_PREFIX__
  : '/api/plugins/dsh-run-scripts'

/** The package version this build reports. */
export const PKG_VERSION = typeof __PKG_VERSION__ === 'string' ? __PKG_VERSION__ : '0.0.0-dev'

/** The package name this build registers under. */
export const PKG_NAME = typeof __PKG_NAME__ === 'string' ? __PKG_NAME__ : 'dsh-run-scripts'