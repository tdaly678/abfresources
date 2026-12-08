// Site guard for the `abfresources` Worker (added 2026-12-08).
//
// The site is static assets. This script runs ONLY for the paths listed in
// wrangler.jsonc assets.run_worker_first (internal docs, configs, worker
// source). Every other request is served straight from assets and never
// reaches this code, so pages, _redirects and the 404 page behave as before.
//
// .assetsignore already keeps these files out of the upload, and each deploy
// has its own asset manifest, so a file left out is not served by the new
// version. This is the second lock: if one ever slips into the upload, it
// still answers 404 here.

const BLOCKED_EXT = /\.(md|py|json|jsonc|toml|mjs|sh|xlsx|csv|docx|tgz|zip|bak|orig)$/i;
// Needs something after the folder: /feedback and /feedback/ are the Feedback
// tab URLs (_redirects), not files.
const BLOCKED_DIR = /^\/(worker|feedback|walkthroughs|\.git|\.wrangler)\/./i;
const BLOCKED_FILE = /^\/(\.gitignore|\.assetsignore|\.tmp[^/]*|\.ds_store|site-guard\.js)$/i;

export function isBlockedPath(pathname) {
  let p = String(pathname || '/');
  try { p = decodeURIComponent(p); } catch { /* keep raw */ }
  p = p.replace(/\/{2,}/g, '/');
  return BLOCKED_EXT.test(p) || BLOCKED_DIR.test(p) || BLOCKED_FILE.test(p);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (isBlockedPath(url.pathname)) {
      return new Response('Not found\n', {
        status: 404,
        headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
      });
    }
    return env.ASSETS.fetch(request);
  },
};
