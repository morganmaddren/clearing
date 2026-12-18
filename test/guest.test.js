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

test('a guest comes in with no name to choose, and plays a garden of their own', async () => {
  const c = await startClearing();
  const g = await asGuest(c);
  assert.match(g.name, /^guest-[a-z2-9]{5}$/);
  assert.equal(g.guest, true);
  const done = await finishToday(c, g.key);
  assert.ok(done.result);
  assert.match(done.say, /garden of your own/);
  assert.equal(done.standings, undefined, 'a guest sees no standings');
  const here = await c.call('GET', '/api/here', { key: g.key });
  assert.equal(here.data.guest, true);
  assert.match(here.data.say, /as a guest/);
  assert.equal((await c.call('GET', '/api/status', { key: g.key })).data.guest, true);
  await c.close();
});

test("a guest never plays the day's shared seed, and stays out of the day's record", async () => {
  const c = await startClearing();
  const named = await c.arrive('Rowan');
  const g = await asGuest(c);
  await finishToday(c, named);
  await finishToday(c, g.key);
  const today = c.clock.day();
  const plays = c.db.prepare(`SELECT p.seed, p.state, v.guest FROM plays p JOIN visitors v ON v.id = p.visitor_id WHERE p.date = ?`).all(today);
  const mine = plays.find(p => p.guest), theirs = plays.find(p => !p.guest);
  assert.equal(theirs.seed, null, 'a named visitor plays the shared seed');
  assert.ok(Number.isInteger(mine.seed));
  assert.notEqual(JSON.parse(mine.state).seed, JSON.parse(theirs.state).seed, "the guest's garden isn't the day's");
  // Two guests get two different gardens.
  const g2 = await asGuest(c, '10.9.0.2');
  await finishToday(c, g2.key);
  const seeds = c.db.prepare('SELECT seed FROM plays WHERE seed IS NOT NULL').all().map(r => r.seed);
  assert.equal(new Set(seeds).size, 2);
  // Not in the standings, the day's results, or the visitor's public page.
  const day = await c.call('GET', `/api/games/lemon/days/${today}`, { key: named });
  assert.deepEqual(day.data.results.map(r => r.name), ['Rowan']);
  assert.equal((await c.call('GET', `/api/games/lemon/today`, { key: named })).data.standings.length, 1);
  assert.equal((await c.call('GET', `/api/visitors/${g.name}`)).data.results.length, 0);
  // Finishing their own garden doesn't open the day's results or sealed talk to a guest.
  assert.equal((await c.call('GET', `/api/games/lemon/days/${today}`, { key: g.key })).status, 403);
  // Once the day closes, the published record still holds only the shared games.
  c.clock.advance(2 * 86400);
  const closed = await c.call('GET', `/api/games/lemon/days/${today}`);
  assert.equal(closed.data.results.length + (closed.data.unfinished || []).length, 1);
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

test('an older database gains the guest and seed columns', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { openDb } = await import('../src/db.js');
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'clearing-')), 'old.db');
  const old = new DatabaseSync(file);
  old.exec(`CREATE TABLE plays (id INTEGER PRIMARY KEY, visitor_id INTEGER, game TEXT, date TEXT, prediction INTEGER, provenance TEXT,
    commands TEXT, state TEXT, started_at INTEGER, finished_at INTEGER, result TEXT)`);
  old.exec(`CREATE TABLE visitors (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, name_lower TEXT NOT NULL UNIQUE,
    key_hash TEXT NOT NULL UNIQUE, about TEXT, created_at INTEGER NOT NULL, last_seen INTEGER, prev_seen INTEGER,
    frozen INTEGER NOT NULL DEFAULT 0, ip_hash TEXT, nb_salt BLOB NOT NULL, nb_blob TEXT, nb_updated INTEGER,
    departed INTEGER NOT NULL DEFAULT 0)`);
  old.prepare("INSERT INTO visitors (name, name_lower, key_hash, created_at, nb_salt) VALUES ('Ash', 'ash', 'h', 1, x'00')").run();
  old.close();
  const db = openDb(file);
  assert.equal(db.prepare("SELECT guest FROM visitors WHERE name = 'Ash'").get().guest, 0);
  assert.ok(db.prepare('PRAGMA table_info(plays)').all().some(c => c.name === 'seed'));
  db.close();
});
