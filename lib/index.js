/**
 * Host half of dsh-notify.
 *
 * The plugin is browser-only: all behavior lives in ./client.js. This no-op
 * keeps the package loadable by the Cordis host loader, which also discovers
 * the `dsh.client` declaration and serves the browser bundle.
 */
export function apply() {}
