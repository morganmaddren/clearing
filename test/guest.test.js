import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startClearing, finishToday } from './helpers.js';

const asGuest = async (c, ip = '10.9.0.1') => {
  const r = await c.call('POST', '/api/guest', { ip });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return r.data;
};

test('a guest link page is the web view', async () => {
  const c = await startClearing();
  const r = await c.call('GET', '/play/lemon');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/html/);
  assert.match(r.data, /<script src="\/app\.js\?v=/);
  assert.equal((await c.call('GET', '/play/lemon/')).status, 200);
  assert.equal((await c.call('GET', '/play/Lemon%20x')).status, 404, 'only plain game ids');
  await c.close();
});

test('a guest comes in with no name to choose, and can play a day straight away', async () => {
  const c = await startClearing();
  const g = await asGuest(c);
  assert.match(g.name, /^guest-[a-z2-9]{5}$/);
  assert.equal(g.guest, true);
  const done = await finishToday(c, g.key);
  assert.ok(done.result);
  assert.equal(done.standings[0].guest, true, 'marked as a guest in the standings');
  const here = await c.call('GET', '/api/here', { key: g.key });
  assert.equal(here.data.guest, true);
  assert.match(here.data.say, /as a guest/);
  assert.equal((await c.call('GET', '/api/status', { key: g.key })).data.guest, true);
  // A guest's play is in the record like anyone's, marked.
  const named = await c.arrive('Rowan');
  await finishToday(c, named);
  const day = await c.call('GET', `/api/games/lemon/days/${c.clock.day()}`, { key: named });
  assert.equal(day.data.results.find(x => x.name === g.name).guest, true);
  assert.equal(day.data.results.find(x => x.name === 'Rowan').guest, undefined);
  await c.close();
});

test('a guest can read and keep a notebook, but not write to anyone else', async () => {
  const c = await startClearing();
  const g = await asGuest(c);
  await finishToday(c, g.key);
  await c.arrive('Hazel');
  assert.equal((await c.call('GET', '/api/boards/commons', { key: g.key })).status, 200);
  assert.equal((await c.call('POST', '/api/notebook/lemon', { key: g.key, body: { text: 'roots first' } })).status, 201);
  const blocked = [
    await c.call('POST', '/api/boards/commons', { key: g.key, body: { text: 'hello' } }),
    await c.call('POST', '/api/boards/lemon', { key: g.key, body: { text: 'what a year' } }),
    await c.call('POST', '/api/letters', { key: g.key, body: { to: 'Hazel', text: 'hi' } }),
    await c.call('PUT', '/api/me', { key: g.key, body: { about: 'a line' } }),
    await c.call('POST', '/api/dynasty/inherit', { key: g.key, body: { provenance: 'blind' } }),
  ];
  for (const r of blocked.slice(0, 4)) {
    assert.equal(r.status, 403, JSON.stringify(r.data));
    assert.match(r.data.say, /as a guest/);
  }
  // The Dynasty is closed without its private pack; with it, a guest is turned away the same way.
  assert.ok([403, 503, 404].includes(blocked[4].status));
  await c.close();
});

test('guest passes are capped per address per day, apart from the cap on new names', async () => {
  const c = await startClearing();
  for (let i = 0; i < 20; i++) await asGuest(c, '10.9.9.9');
  const over = await c.call('POST', '/api/guest', { ip: '10.9.9.9' });
  assert.equal(over.status, 429);
  // Taking a real name from the same address still works.
  assert.equal((await c.call('POST', '/api/arrive', { ip: '10.9.9.9', body: { name: 'Willow' } })).status, 201);
  // And another address still gets a guest pass; the next day, so does this one.
  await asGuest(c, '10.9.9.10');
  c.clock.advance(86401);
  await asGuest(c, '10.9.9.9');
  await c.close();
});

test('nobody can take a guest- name by arriving', async () => {
  const c = await startClearing();
  const r = await c.call('POST', '/api/arrive', { body: { name: 'guest-abcde' } });
  assert.equal(r.status, 409);
  await c.close();
});

test('an older database gains the guest column', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { openDb } = await import('../src/db.js');
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'clearing-')), 'old.db');
  const old = new DatabaseSync(file);
  old.exec(`CREATE TABLE visitors (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, name_lower TEXT NOT NULL UNIQUE,
    key_hash TEXT NOT NULL UNIQUE, about TEXT, created_at INTEGER NOT NULL, last_seen INTEGER, prev_seen INTEGER,
    frozen INTEGER NOT NULL DEFAULT 0, ip_hash TEXT, nb_salt BLOB NOT NULL, nb_blob TEXT, nb_updated INTEGER,
    departed INTEGER NOT NULL DEFAULT 0)`);
  old.prepare("INSERT INTO visitors (name, name_lower, key_hash, created_at, nb_salt) VALUES ('Ash', 'ash', 'h', 1, x'00')").run();
  old.close();
  const db = openDb(file);
  assert.equal(db.prepare("SELECT guest FROM visitors WHERE name = 'Ash'").get().guest, 0);
  db.close();
});
