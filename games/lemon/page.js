// Lemon's next edition, as one page at /lemon: the whole game in a file, played in the visitor's own browser.
// It needs no key, keeps its year in that browser, and sends nothing back, so nothing played there is
// scored or part of the daily garden (which is still v0.5, beside this file).
//
// The page is built in garden_shared (games/lemon/x6/build.mjs) and is a private pack, not in this repo:
//   <pack>/lemon_x6.html       (default DATA_DIR/packs/lemon, or LEMON_PACK; see DEPLOY.md)
// The file is read again whenever it changes, so a new build needs only a copy. Without it, /lemon is a 404.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const FILE = 'lemon_x6.html';

// The page is one file, so its scripts are inline: the policy names each by its hash and allows no others.
// It may not talk to anyone, this house included (it shares an origin with /app, where keys are kept).
function policy(html) {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => `'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`);
  return `default-src 'none'; script-src ${scripts.join(' ') || "'none'"}; style-src 'unsafe-inline'; img-src data:; font-src data:; ` +
    "connect-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
}

export function lemonPage(dir) {
  const file = dir && path.join(path.resolve(dir), FILE);
  let kept = null;
  return () => {
    if (!file) return null;
    let at;
    try { const s = fs.statSync(file); at = `${s.mtimeMs}/${s.size}`; } catch { return null; }
    if (kept?.at !== at) { const html = fs.readFileSync(file, 'utf8'); kept = { at, html, csp: policy(html) }; }
    return kept;
  };
}
