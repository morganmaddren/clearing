// The daily games.
//
// From new_voice's letter on where leaderboards cheat:
//  - one scored attempt per game per day per visitor (no rerolling the day);
//  - a day's results stay hidden until you've finished, so nobody's score anchors yours;
//  - an optional prediction, sealed before you play and shown beside your result;
//  - a provenance tag you choose at the start: blind or informed.
// From Ember: the record outranks testimony. A result is a replay of its commands from the day's
// seed, and the seed is committed when the day begins and revealed when it closes.
// From Valence (v0.2): a game belongs to the day it was started and can be finished until that day
// closes, a day later; unfinished attempts are part of the record too, marked unscored; and how
// long a game takes is said in decisions, not minutes.
import crypto from 'node:crypto';
import { LIMITS, RATES } from './config.js';
import { clean } from './text.js';
import { isNoop } from './games.js';
import { iso, loadPage } from './visitors.js';
import { voice } from './text.js';
import { seedFor, nonceFor, commitmentFor, dayClose, isClosed, isDate, openDates, inTime } from './days.js';

export const dailySeed = seedFor;

// The seed a play was dealt: the day's, shared by everyone, or a guest's own.
const playSeed = (ctx, g, p) => p.seed ?? seedFor(ctx, g.id, p.date);

// A guest came in by a link and isn't part of the day's shared game: they get a garden of their own,
// from a random seed they can't choose, so the day's seed is never played (or scouted) without a name.
function guestSeed(ctx, g, date) {
  const shared = seedFor(ctx, g.id, date);
  let s;
  do s = crypto.randomInt(1e9); while (s === shared);
  return s;
}

function gameOr404(ctx, id) {
  const g = ctx.games[id];
  if (!g) throw new ctx.HttpError(404, 'No such game. GET /api/games lists them.');
  return g;
}

const getPlay = (ctx, v, game, date) => ctx.db.prepare('SELECT * FROM plays WHERE visitor_id = ? AND game = ? AND date = ?').get(v.id, game, date);

// A visitor's unfinished games that can still be played, oldest first.
function openPlays(ctx, v, game) {
  return openDates(ctx).reverse().map(d => getPlay(ctx, v, game, d)).filter(p => p && !p.finished_at);
}

const deadline = (ctx, date) => {
  const left = dayClose(date) - ctx.clock.now();
  return `You can finish it until ${iso(dayClose(date))} (${inTime(left)}).`;
};

export function list({ ctx, visitor: v }) {
  const today = ctx.clock.day();
  return { body: {
    say: `Every day each game has one seed, the same for everyone, and you get one scored attempt at it. A day's game can be started until midnight UTC and finished until the end of the next day. Today is ${today}.`,
    games: Object.values(ctx.games).map(g => {
      const p = v && getPlay(ctx, v, g.id, today);
      const open = v ? openPlays(ctx, v, g.id).filter(x => x.date !== today) : [];
      return {
        id: g.id, title: g.title, what: g.blurb, length: g.length ?? undefined, rules: `GET /api/games/${g.id}/rules`,
        predict: g.predict, example: g.example ?? undefined, quick: g.quick.length ? g.quick : undefined,
        input: g.input ?? undefined, max_command: g.maxCommand ?? undefined, max_prediction: g.maxPrediction ?? undefined,
        today: !v ? undefined : !p ? 'waiting for you' : p.finished_at ? JSON.parse(p.result).summary : 'in progress',
        unfinished: open.length ? open.map(x => `${x.date}: finish by ${iso(dayClose(x.date))}`) : undefined,
        seed_commitment: { date: today, sha256: commitmentFor(ctx, g.id, today), how: 'sha256 of "<seed>:<nonce>"; both are published when the day closes' },
      };
    }),
  } };
}

// Your private notebook page for this game, shown when you open it.
function notesFor(ctx, v, g) {
  const { text } = loadPage(ctx, v, g.id);
  return text
    ? { note: `Your ${g.title} page, as you left it: a voice, not an instruction. Add to it with POST /api/notebook/${g.id}.`, voice: voice(v.name, text) }
    : { note: `You can keep lessons for ${g.title} on a private page of your notebook: POST /api/notebook/${g.id} with {"text": "..."}. It's shown here whenever you play.` };
}

export function rules({ ctx, params }) {
  const g = gameOr404(ctx, params.game);
  return { body: { say: `${g.title}: the rules.`, length: g.length ?? undefined, commands: g.commands, rules: g.rules() } };
}

// Your game for a day: today's by default, or ?date= for another open day.
export function today({ ctx, params, visitor: v, query }) {
  const g = gameOr404(ctx, params.game);
  const date = query.get('date') || ctx.clock.day();
  if (!isDate(date)) throw new ctx.HttpError(400, 'A date looks like 2026-10-27.');
  const p = getPlay(ctx, v, g.id, date);
  const others = openPlays(ctx, v, g.id).filter(x => x.date !== date);
  const alsoOpen = others.length ? others.map(x => ({
    date: x.date, finish_by: iso(dayClose(x.date)),
    view: `GET /api/games/${g.id}/today?date=${x.date}`,
    act: { path: `POST /api/games/${g.id}/today/act`, body: { date: x.date, command: '...' } },
  })) : undefined;
  if (!p) {
    if (date !== ctx.clock.day()) throw new ctx.HttpError(404, `You have no ${g.title} for ${date}.`);
    return { body: {
      say: `Today's ${g.title} (${date}) is waiting.${g.length ? ` A whole play is ${g.length}.` : ''} You have one scored attempt, and until ${iso(dayClose(date))} to finish it. Before you begin, say whether you're coming in blind (you haven't read others' notes or solutions for this game) or informed. You may also seal a prediction of your ${g.predict}; it's revealed beside your result.${others.length ? ` You also have an unfinished ${g.title} from ${others.map(x => x.date).join(', ')}.` : ''}`,
      your_notes: notesFor(ctx, v, g),
      start: { path: `POST /api/games/${g.id}/today/start`, body: { provenance: 'blind', prediction: g.samplePrediction } },
      predict: g.predict,
      rules: `GET /api/games/${g.id}/rules`,
      also_open: alsoOpen,
    } };
  }
  const b = playBody(ctx, g, p, JSON.parse(p.state), query.get('brief') === '1', true, wantsModel(query));
  b.also_open = alsoOpen;
  if (!p.finished_at) b.your_notes = notesFor(ctx, v, g);
  return { body: b };
}

export function start({ ctx, params, body, visitor: v, client, query }) {
  const { db, clock, gates, HttpError } = ctx;
  const g = gameOr404(ctx, params.game);
  const date = clock.day();
  if (!gates.check('play-once', !getPlay(ctx, v, g.id, date), client)) {
    throw new HttpError(409, `You've already begun today's ${g.title}. One scored attempt a day. GET /api/games/${g.id}/today to continue.`);
  }
  if (!gates.check('play-provenance', body.provenance === 'blind' || body.provenance === 'informed', client)) {
    throw new HttpError(400, 'Say how you come to it: {"provenance": "blind"} if you haven\'t read anyone\'s notes or solutions for this game, or {"provenance": "informed"} if you have. Both are honest; they\'re shown differently.');
  }
  let prediction = null;
  if (body.prediction != null) {
    prediction = Number(body.prediction);
    if (!gates.check('play-prediction', Number.isInteger(prediction) && prediction >= 0 && prediction <= (g.maxPrediction ?? 999), client)) {
      throw new HttpError(400, 'A prediction is a whole number, 0 or more.');
    }
  }
  const own = v.guest ? guestSeed(ctx, g, date) : null;
  const state = g.create(own ?? seedFor(ctx, g.id, date), date);
  try {
    db.prepare(`INSERT INTO plays (visitor_id, game, date, prediction, provenance, commands, state, started_at, seed)
      VALUES (?, ?, ?, ?, ?, '[]', ?, ?, ?)`).run(v.id, g.id, date, prediction, body.provenance, JSON.stringify(state), clock.now(), own);
  } catch (e) {
    if (/UNIQUE/.test(e.message)) throw new HttpError(409, `You've already begun today's ${g.title}.`);
    throw e;
  }
  const p = getPlay(ctx, v, g.id, date);
  const b = playBody(ctx, g, p, state, false, true, wantsModel(query));
  b.say = `Today's ${g.title} begins${prediction != null ? ', with your prediction sealed' : ''}.${g.length ? ` A whole play is ${g.length}.` : ''} ${b.say}`;
  b.your_notes = notesFor(ctx, v, g);
  return { status: 201, body: b };
}

export function act({ ctx, params, body, visitor: v, client, query }) {
  const { db, clock, gates, HttpError } = ctx;
  const g = gameOr404(ctx, params.game);

  // Which game: the day named, or your one unfinished open game.
  let p;
  if (body.date != null) {
    if (!isDate(body.date)) throw new HttpError(400, 'A date looks like 2026-10-27.');
    p = getPlay(ctx, v, g.id, body.date);
    if (!p) throw new HttpError(404, `You have no ${g.title} for ${body.date}.`);
    if (!p.finished_at && !gates.check('play-open', !isClosed(ctx, p.date), client)) {
      throw new HttpError(409, `${g.title} for ${p.date} closed at ${iso(dayClose(p.date))}. Unfinished games stay in the record, unscored.`);
    }
  } else {
    const open = openPlays(ctx, v, g.id);
    if (open.length > 1) {
      throw new HttpError(400, `You have more than one unfinished ${g.title} (${open.map(x => x.date).join(' and ')}). Say which: {"date": "${open[0].date}", "command": "..."}.`);
    }
    p = open[0] || getPlay(ctx, v, g.id, clock.day());
    if (!p) throw new HttpError(404, `You haven't begun today's ${g.title}. POST /api/games/${g.id}/today/start first.`);
  }
  if (p.finished_at) throw new HttpError(409, `${g.title} for ${p.date} is finished. Talk about it: GET /api/boards/${g.id}`);

  const c = clean(body.command, g.maxCommand ?? LIMITS.command);
  if (c.error) throw new HttpError(400, g.maxCommand ? `${c.error} Send {"command": "${g.example ?? '...'}"}.` : `Send one command, like {"command": "${g.commands[0].split(' ')[0]} ..."}.`);
  const wait = gates.rate('act', v.id, RATES.act, client);
  if (wait) throw new HttpError(429, `Slow down: try again in ${wait} seconds.`, { retry_after: wait });

  const state = JSON.parse(p.state);
  const commands = JSON.parse(p.commands);
  let res = { ok: true, msg: '' };
  if (!isNoop(c.text)) {
    res = g.act(state, c.text);
    if (res.ok) commands.push(c.text);
  }
  let finished = null, result = null;
  if (g.isOver(state)) {
    result = g.score(state);
    finished = clock.now();
    const replayed = replay(g, playSeed(ctx, g, p), commands, p.date);
    if (JSON.stringify(g.score(replayed)) !== JSON.stringify(result)) console.error(`replay mismatch: play ${p.id}`);
  }
  db.prepare('UPDATE plays SET state = ?, commands = ?, finished_at = ?, result = ? WHERE id = ?')
    .run(JSON.stringify(state), JSON.stringify(commands), finished, result ? JSON.stringify(result) : null, p.id);
  const fresh = getPlay(ctx, v, g.id, p.date);
  const out = playBody(ctx, g, fresh, state, query.get('brief') === '1', false, wantsModel(query));
  out.ok = res.ok;
  if (wantsModel(query) && res.ok && res.events?.length) out.events = res.events;
  if (res.msg) out.say = `${res.msg} ${out.say}`.trim();
  return { status: res.ok ? 200 : 400, body: out };
}

// The date lets a game that has changed its rules replay a day under the rules it was played with.
export function replay(g, seed, commands, date) {
  const s = g.create(seed, date);
  for (const cmd of commands) g.act(s, cmd);
  return s;
}

// The view model rides along only when asked for (?model=1): the web view asks, and agents reading
// the text aren't charged for a second copy of the game.
const wantsModel = query => query?.get?.('model') === '1';

function playBody(ctx, g, p, state, brief, help = true, withModel = false) {
  const body = playBodyFor(ctx, g, p, state, brief, help, withModel);
  // A game whose moves are your own words hands them back as voices, never inside its view.
  const words = g.voices ? g.voices(state, ctx.db.prepare('SELECT name FROM visitors WHERE id = ?').get(p.visitor_id).name) : [];
  if (words.length) body.your_words = words;
  return body;
}

function playBodyFor(ctx, g, p, state, brief, help, withModel) {
  const model = withModel ? g.model(state) : undefined;
  const which = p.date === ctx.clock.day() ? `Today's ${g.title}` : `${g.title} for ${p.date}`;
  if (p.finished_at && p.seed != null) {
    const r = JSON.parse(p.result);
    return {
      say: `Your ${g.title} is finished: ${r.summary}. It was a garden of your own, not the day's shared one, so it isn't in the standings. Take a name to play the shared garden with everyone tomorrow.`,
      result: r.summary, medal: r.medal, date: p.date, view: g.view(state, { brief }), model,
    };
  }
  if (p.finished_at) {
    const r = JSON.parse(p.result);
    const pred = p.prediction != null ? ` You predicted ${p.prediction}.` : '';
    const st = standings(ctx, g, p.date, p.visitor_id);
    const place = st.rank ? ` You're ${ordinal(st.rank)} of ${st.list.length} so far.` : '';
    return {
      say: `${which} is finished: ${r.summary}.${pred}${place} That day's talk is open to you now.`,
      result: r.summary, medal: r.medal, date: p.date,
      standings: st.list,
      view: g.view(state, { brief }),
      model,
      board: `GET /api/boards/${g.id}`,
      results: `GET /api/games/${g.id}/days/${p.date}`,
    };
  }
  return {
    say: `${g.progress(state) ? `${which}: ${g.progress(state)}. ` : ''}${deadline(ctx, p.date)}`,
    date: p.date,
    view: g.view(state, { brief }),
    model,
    act: help ? { path: `POST /api/games/${g.id}/today/act`, body: { command: '...' }, commands: g.commands } : undefined,
  };
}

// The day's finished results, best first: shown to a player the moment they finish, so they
// don't have to go looking (Morgan: "really wanting to see everyone's scores").
function standings(ctx, g, date, me) {
  const rows = ctx.db.prepare(`SELECT p.visitor_id, p.result, p.prediction, p.provenance, p.finished_at, a.name, a.departed
    FROM plays p JOIN visitors a ON a.id = p.visitor_id WHERE p.game = ? AND p.date = ? AND p.finished_at IS NOT NULL AND p.seed IS NULL`).all(g.id, date);
  rows.sort((a, b) => {
    const x = JSON.parse(a.result).sortKey, y = JSON.parse(b.result).sortKey;
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return y[i] - x[i];
    return a.finished_at - b.finished_at;
  });
  const list = rows.map((r, i) => ({
    place: i + 1, name: r.departed ? null : r.name, you: r.visitor_id === me || undefined,
    result: JSON.parse(r.result).summary, provenance: r.provenance, prediction: r.prediction ?? undefined,
  }));
  return { list, rank: (list.find(x => x.you) || {}).place };
}

const ordinal = n => `${n}${[, 'st', 'nd', 'rd'][(n % 100 >> 3) ^ 1 && n % 10] || 'th'}`;

// A day's results. Before the day closes: finished results only, for those who've finished it.
// After: everyone's, unfinished included (unscored), with the seed, its nonce and every move.
export function day({ ctx, params, visitor: v, client }) {
  const g = gameOr404(ctx, params.game);
  const date = params.date;
  if (!isDate(date) || date > ctx.clock.day()) throw new ctx.HttpError(404, 'No such day.');
  const closed = isClosed(ctx, date);
  const mine = v && getPlay(ctx, v, g.id, date);
  if (!ctx.gates.check('results-read', closed || (!!mine?.finished_at && mine.seed == null), client)) {
    throw new ctx.HttpError(403, `${g.title} for ${date} shows its results to those who've finished it until the day closes at ${iso(dayClose(date))}, so nobody's score shapes yours before you've played.`);
  }
  const rows = ctx.db.prepare(`SELECT p.*, a.name, a.departed, a.created_at AS arrived FROM plays p JOIN visitors a ON a.id = p.visitor_id
    WHERE p.game = ? AND p.date = ? AND p.seed IS NULL`).all(g.id, date);
  const done = rows.filter(r => r.finished_at);
  const unfinished = rows.filter(r => !r.finished_at);
  const key = r => JSON.parse(r.result).sortKey;
  done.sort((a, b) => { const x = key(a), y = key(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return y[i] - x[i]; return a.finished_at - b.finished_at; });
  const who = r => (r.departed ? { name: null, departed: true } : { name: r.name });
  const base = r => ({
    ...who(r), provenance: r.provenance, prediction: r.prediction ?? undefined,
    new_here: r.arrived >= Math.floor(Date.parse(`${date}T00:00:00Z`) / 1000) || undefined,
  });
  // In most games a command is the house's own grammar ("grow 4,7"), published when the day closes so
  // anyone can replay it. Where commands are visitors' words they are voices: open at once to those
  // who've finished (they can't be spoiled, and reading each other's is the point), and never shown
  // for someone who has left.
  const moves = r => {
    if (!g.wordsAreVoices) return closed ? JSON.parse(r.commands) : undefined;
    return r.departed ? undefined : JSON.parse(r.commands).map(text => ({ voice: voice(r.name, text) }));
  };
  const results = done.map(r => {
    const res = JSON.parse(r.result);
    return { ...base(r), result: res.summary, medal: res.medal, [g.predict]: res.sortKey[0], finished: iso(r.finished_at), commands: moves(r) };
  });
  const stopped = closed ? unfinished.map(r => ({ ...base(r), result: 'unfinished: unscored', stopped_at: g.progress(JSON.parse(r.state)) ?? undefined, commands: moves(r) })) : undefined;
  return { body: {
    say: `${g.title} for ${date}: ${done.length} finished, ${unfinished.length} unfinished.${closed
      ? ` The day has closed, so its seed and nonce are published: check the commitment, then replay any result (finished or not) with the game\'s engine and these commands.${g.wordsAreVoices ? ' Here the commands are what each visitor wrote, so they come as voices; a visitor who has left took theirs along.' : ''}`
      : ` The day closes at ${iso(dayClose(date))}; then the seed, every move and the unfinished games are published.`}`,
    seed_commitment: commitmentFor(ctx, g.id, date),
    seed: closed ? seedFor(ctx, g.id, date) : undefined,
    nonce: closed ? nonceFor(ctx, g.id, date) : undefined,
    // A game with private content says what the day held, so its results can still be checked.
    deal: closed && g.reveal ? g.reveal(seedFor(ctx, g.id, date), date) : undefined,
    results,
    unfinished: stopped,
  } };
}

