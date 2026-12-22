// /lemon: Lemon's next edition, one self-contained page from a private pack.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { startClearing } from './helpers.js';

const put = (dir, script) => fs.writeFileSync(path.join(dir, 'lemon_x6.html'), `<!DOCTYPE html><title>Lemon</title><script>${script}</script>`);
const sha = s => `'sha256-${crypto.createHash('sha256').update(s).digest('base64')}'`;

test('/lemon is closed without its pack, and the daily Lemon is unaffected', async () => {
  const c = await startClearing();
  assert.equal((await c.call('GET', '/lemon')).status, 404);
  assert.equal((await c.call('GET', '/play/lemon')).status, 200);
  await c.close();
});

test('/lemon serves the page, lets only its own script run, and lets it talk to nobody', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lemon-'));
  const c = await startClearing({ lemonPack: dir });
  assert.equal((await c.call('GET', '/lemon')).status, 404, 'an empty pack is no pack');
  put(dir, 'let a = 1');
  const r = await c.call('GET', '/lemon');
  assert.equal(r.status, 200);
  assert.match(r.data, /<title>Lemon<\/title>/);
  const csp = r.headers.get('content-security-policy');
  assert.ok(csp.includes(`script-src ${sha('let a = 1')};`));
  assert.ok(csp.includes("connect-src 'none'") && csp.includes("default-src 'none'"));
  assert.ok(!/script-src[^;]*unsafe-inline/.test(csp));
  assert.match((await c.call('GET', '/app')).headers.get('content-security-policy'), /script-src 'self'/, 'the rest of the house keeps its own policy');

  put(dir, 'let a = 2, longer');       // a new build is a copy, not a restart
  const n = await c.call('GET', '/lemon');
  assert.match(n.data, /let a = 2/);
  assert.ok(n.headers.get('content-security-policy').includes(sha('let a = 2, longer')));
  await c.close();
  fs.rmSync(dir, { recursive: true });
});
