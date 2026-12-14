// The Window, as storybook glass: a finished Lemon year drawn the way stained glass looks in an
// animated film. Heavy, even lead; flat jewel colours, each piece cut in two facets (a light side
// and a shade side, the light always from the upper left); a pointed arch whose rose holds the
// year's water, day by day; and a plaque with the year told in a few plain sentences.
//
//   glassSvg(w)    -> an SVG string, from a window model (window.js: yearWindow)
//   chronicle(w)   -> the plaque's sentences, every one a fact of the replay
//
// Like window_svg.js this reads only the model, so nothing in the picture can be untrue: wood is
// lead and amber, living things are glass, the light behind is the water, and soil the roots never
// reached stays dark.

const LEAD = '#15161c';
const DIR = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
const OPP = { N: 'S', S: 'N', E: 'W', W: 'E' };
const ANG = { E: 0, S: 90, W: 180, N: 270 };
const MEDAL = { gold: ['#ffe27a', '#d9a514'], silver: ['#eef1f6', '#9aa3b5'], bronze: ['#f0b27a', '#a35d24'] };

// A small seeded hash, so a garden's sky is the same for everyone who grows it.
function hash(seed, ...xs) {
  let h = (Number(seed) >>> 0) ^ 0x9e3779b9;
  for (const x of xs) { h = Math.imul(h ^ (x + 0x7f4a7c15), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; }
  return (h >>> 0) / 4294967296;
}
const f1 = n => +n.toFixed(1);
const pts = a => a.map(([x, y]) => `${f1(x)},${f1(y)}`).join(' ');
const poly = (a, fill, extra = '') => `<polygon points="${pts(a)}" fill="${fill}" ${extra}/>`;
const rot = (x, y, deg) => { const r = deg * Math.PI / 180; return [x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r)]; };
const place = (cx, cy, deg, shape) => shape.map(([x, y]) => { const [a, b] = rot(x, y, deg); return [cx + a, cy + b]; });
const mix = (a, b, t) => {
  const p = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
};

// ---------------------------------------------------------------------------------------------------
// The plaque: what happened, told plainly. Every clause comes from the model.
export function chronicle(w) {
  const f = w.facts, out = [];
  const who = f.by ? `A year by ${f.by}` : 'A year';
  out.push(`${who} in the garden of ${f.date ?? `seed ${f.seed}`}: ${f.lemons} lemon${f.lemons === 1 ? '' : 's'}${f.medal ? `, ${f.medal}` : ''}.`);

  const roots = w.soil.filter(c => c.root);
  const stones = w.soil.filter(c => c.feature === 'stone').sort((a, b) => a.revealedAt - b.revealedAt);
  const water = w.soil.filter(c => c.feature === 'pocket' && c.root).sort((a, b) => a.revealedAt - b.revealedAt);
  if (stones.length && roots.length <= 1) out.push(`The first root met stone on day ${stones[0].revealedAt}, and the tree lived on dew and rest.`);
  else if (stones.length) out.push(`${water.length ? `Roots found water on day ${water[0].revealedAt}, and met stone` : 'Roots met stone'} ${stones.length === 1 ? `on day ${stones[0].revealedAt}` : `${stones.length} times`}.`);
  else if (water.length) out.push(`Roots found water on day ${water[0].revealedAt}.`);

  const lemonDays = w.cells.map(c => c.lemonAt).filter(d => d != null).sort((a, b) => a - b);
  if (lemonDays.length) out.push(`The first lemon ripened on day ${lemonDays[0]}${lemonDays.length > 1 ? `, the last on day ${lemonDays[lemonDays.length - 1]}` : ''}.`);

  const thirst = [];
  if (f.ranDry) thirst.push(`the water ran out on day ${f.ranDry}`);
  if (f.spillDays) thirst.push(`it spilled over on ${f.spillDays === 1 ? `day ${f.firstSpill}` : `${f.spillDays} days from day ${f.firstSpill}`}`);
  if (thirst.length) out.push(thirst.join('; later ').replace(/^./, c => c.toUpperCase()) + '.');

  if (f.sealedOn) {
    const left = w.days - f.sealedOn + 1;
    out.push(`The canopy closed on day ${f.sealedOn}${left > 1 ? `, with ${left} days still to come` : ''}.`);
  }
  if (f.withered) out.push(`The frost took ${f.withered} piece${f.withered === 1 ? '' : 's'}${f.lost ? ` and ${f.lost} lemon${f.lost === 1 ? '' : 's'}` : ''}.`);
  else if (f.buds) out.push(`The frost found nothing open, and ${f.buds === 1 ? 'one bud woke as a winter lemon' : `${f.buds} buds woke as winter lemons`}.`);
  else out.push('The frost found nothing open.');
  if (f.unripe) out.push(`${f.unripe} blossom${f.unripe === 1 ? '' : 's'} never ripened.`);
  return out;
}

// ---------------------------------------------------------------------------------------------------
export function glassSvg(w, { cell = 56 } = {}) {
  const C = cell, [CW, CH] = w.size.canopy, [SW, SH] = w.size.soil, OFF = w.size.soilOffset;
  const M = 28, FR = 16;                                   // outer margin, stone frame
  const inner = CW * C, ARCH = Math.round(inner * 0.62);
  const L = M + FR, R = L + inner, archTop = M + FR, spring = archTop + ARCH;
  const top = spring, ground = top + CH * C, soilTop = ground + 8, bottom = soilTop + SH * C;
  const lines = wrap(chronicle(w).join(' '), 78);
  const plaqueTop = bottom + FR + 18, plaqueH = 26 + lines.length * 19;
  const W = R + FR + M, H = plaqueTop + plaqueH + M;
  const X = x => L + x * C, Y = y => top + y * C;
  let defs = '', sky = '', glow = '', wood = '', leaves = '', fruit = '', soil = '', lead = '', frame = '';

  // The window's outline: a pointed arch over the canopy, straight down through the soil.
  const k = 0.42;                                            // how pointed the arch is
  const outline = `M${L},${bottom} L${L},${spring} C${L},${spring - ARCH * k} ${L + inner * 0.3},${archTop} ${L + inner / 2},${archTop} C${R - inner * 0.3},${archTop} ${R},${spring - ARCH * k} ${R},${spring} L${R},${bottom} Z`;
  defs += `<clipPath id="g-win"><path d="${outline}"/></clipPath>`;

  // --- the light: water held in each season, as a share of what the tree could hold
  const season = s => { const d = w.water.slice(s * w.daysPerSeason, (s + 1) * w.daysPerSeason); return d.reduce((a, x) => a + Math.min(1, x.water / x.capacity), 0) / Math.max(1, d.length); };
  const light = [season(0), season(1), season(2)];
  const warm = v => `stop-color="#ffd884" stop-opacity="${f1(0.03 + 0.32 * v)}"`;
  defs += `<linearGradient id="g-light" x1="0" y1="1" x2="0" y2="0"><stop offset="0" ${warm(light[0])}/><stop offset="0.33" ${warm(light[0])}/><stop offset="0.55" ${warm(light[1])}/><stop offset="0.8" ${warm(light[2])}/><stop offset="1" ${warm(light[2])}/></linearGradient>`;
  defs += `<radialGradient id="g-halo"><stop offset="0" stop-color="#fff2b0" stop-opacity="0.55"/><stop offset="1" stop-color="#fff2b0" stop-opacity="0"/></radialGradient>`;

  // --- the sky: diamond quarries, the garden's own two tints in its own share of panes
  const base = ['#17428f', '#1a4799', '#153d88', '#1c4ba0'];
  const tints = ['#147a86', '#4b3a9e', '#1d7353', '#2a49a8', '#6a3590'].map(t => mix(t, '#18438f', 0.55));
  const tA = tints[Math.floor(hash(w.seed, 1) * tints.length)], tB = tints[Math.floor(hash(w.seed, 2) * tints.length)];
  const share = 0.05 + 0.07 * hash(w.seed, 3);
  const quarry = (cx, cy, i, j) => {
    const r = hash(w.seed, i * 131 + 7, j * 71 + 3);
    let c = base[Math.floor(r * base.length)];
    if (hash(w.seed, i, j, 9) < share) c = hash(w.seed, i, j, 11) < 0.5 ? tA : tB;
    const d = [[cx, cy - C / 2], [cx + C / 2, cy], [cx, cy + C / 2], [cx - C / 2, cy]];
    return poly(d, c) + poly([[cx, cy - C / 2], [cx + C / 2, cy], [cx - C / 2, cy]], '#ffffff', 'fill-opacity="0.04"');
  };
  for (let j = -Math.ceil(ARCH / C) - 1; j <= CH; j++) for (let i = 0; i <= CW; i++) {
    sky += quarry(X(i) + C / 2, Y(j) + C / 2, i * 2 + 1, j * 2 + 1);
    sky += quarry(X(i), Y(j), i * 2, j * 2);
  }
  sky += `<rect x="${L}" y="${archTop}" width="${inner}" height="${ground - archTop}" fill="url(#g-light)"/>`;
  // the quarry lead: two families of diagonals
  for (let t = -CH - 12; t <= CW + CH + 12; t++) {
    const x0 = X(t) + C / 2, y0 = Y(0);
    lead += `<line x1="${x0 - 30 * C}" y1="${y0 - 30 * C}" x2="${x0 + 30 * C}" y2="${y0 + 30 * C}" stroke="${LEAD}" stroke-width="2"/>`;
    lead += `<line x1="${x0 + 30 * C}" y1="${y0 - 30 * C}" x2="${x0 - 30 * C}" y2="${y0 + 30 * C}" stroke="${LEAD}" stroke-width="2"/>`;
  }

  // --- the rose in the arch: one petal for each day, lit by the water held at its dawn
  const rc = [L + inner / 2, archTop + ARCH * 0.56], rr = Math.min(ARCH * 0.4, inner * 0.27), ri = rr * 0.42;
  const seasonGlass = ['#3f9a55', '#d04a6a', '#d98a2b'];
  let rose = `<circle cx="${rc[0]}" cy="${rc[1]}" r="${rr + 7}" fill="#0f1a3a"/>`;
  w.water.forEach((d, i) => {
    const a0 = (i / w.days) * 360 - 90, a1 = ((i + 1) / w.days) * 360 - 90, am = (a0 + a1) / 2;
    const P = (r, a) => [rc[0] + r * Math.cos(a * Math.PI / 180), rc[1] + r * Math.sin(a * Math.PI / 180)];
    const full = Math.min(1, d.water / d.capacity);
    const fill = mix('#14254f', '#ffd65a', full);
    rose += poly([P(ri, a0), P(rr, a0 + 1), P(rr + 5, am), P(rr, a1 - 1), P(ri, a1)], fill, `stroke="${LEAD}" stroke-width="2"`);
    if (d.spilled) rose += poly([P(rr - 8, am - 3), P(rr + 4, am), P(rr - 8, am + 3)], '#ffffff', 'fill-opacity="0.9"');
  });
  // the seasons, a ring inside the petals
  for (let s = 0; s < 3; s++) {
    const a0 = s * 120 - 90, a1 = a0 + 120;
    const P = (r, a) => [rc[0] + r * Math.cos(a * Math.PI / 180), rc[1] + r * Math.sin(a * Math.PI / 180)];
    const arc = []; for (let a = a0; a <= a1; a += 6) arc.push(P(ri, a)); for (let a = a1; a >= a0; a -= 6) arc.push(P(ri * 0.72, a));
    rose += poly(arc, seasonGlass[s], `stroke="${LEAD}" stroke-width="2"`);
  }
  const med = MEDAL[w.facts.medal] ?? ['#55607a', '#2c3346'];
  rose += `<circle cx="${rc[0]}" cy="${rc[1]}" r="${ri * 0.72}" fill="${med[1]}" stroke="${LEAD}" stroke-width="2.5"/>`;
  rose += poly([[rc[0] - ri * 0.6, rc[1] - ri * 0.35], [rc[0] - ri * 0.2, rc[1] - ri * 0.66], [rc[0] + ri * 0.15, rc[1] - ri * 0.62], [rc[0] - ri * 0.45, rc[1] - ri * 0.05]], med[0], 'fill-opacity="0.7"');
  rose += `<text x="${rc[0]}" y="${rc[1] + ri * 0.22}" text-anchor="middle" font-family="Georgia, serif" font-weight="bold" font-size="${f1(ri * 0.62)}" fill="${LEAD}">${w.facts.lemons}</text>`;

  // --- the tree
  const at = {}; for (const c of w.cells) at[`${c.x},${c.y}`] = c;
  const widthOf = c => Math.max(7, 18 - c.depth * 1.6);
  const strip = (x1, y1, x2, y2, wd, fill) =>
    `<line x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}" stroke="${LEAD}" stroke-width="${f1(wd + 6)}" stroke-linecap="square"/>` +
    `<line x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}" stroke="${fill}" stroke-width="${f1(wd)}" stroke-linecap="square" data-glass="1"/>`;
  const woodGlass = c => c.fate === 'withered' ? '#8a8d96' : c.depth < 3 ? '#b8732e' : '#d79a4c';
  const woodLight = c => c.fate === 'withered' ? '#b5b8c0' : '#f0c27c';
  // two passes so every lead outline sits under every strip of glass
  const segs = [];
  for (const c of w.cells) {
    const cx = X(c.x) + C / 2, cy = Y(c.y) + C / 2;
    for (const d of c.dirs) {
      const [dx, dy] = DIR[d];
      const n = at[`${c.x + dx},${c.y + dy}`];
      const ex = cx + dx * C / 2, ey = cy + dy * C / 2;
      const wd = d === c.entry ? widthOf(c) + 1.5 : widthOf(c);
      if (c.piece === 'seed' && d === 'S') segs.push([cx, cy, cx, ground, widthOf(c) + 3, c]);
      else if (n || d === c.entry || (!c.blossom && c.piece !== 'bud' && !c.leaf)) segs.push([cx, cy, ex, ey, wd, c]);
      else if (c.leaf && c.dirs.length > 1) segs.push([cx, cy, ex, ey, wd, c]);
    }
  }
  for (const [x1, y1, x2, y2, wd] of segs) wood += `<line x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}" stroke="${LEAD}" stroke-width="${f1(wd + 6)}" stroke-linecap="square"/>`;
  for (const [x1, y1, x2, y2, wd, c] of segs) {
    wood += `<line x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}" stroke="${woodGlass(c)}" stroke-width="${f1(wd)}" stroke-linecap="square"/>`;
    // the lit edge of the strip (light from the upper left)
    const hz = y1 === y2, off = wd / 2 - 2;
    wood += hz ? `<line x1="${f1(x1)}" y1="${f1(y1 - off)}" x2="${f1(x2)}" y2="${f1(y2 - off)}" stroke="${woodLight(c)}" stroke-width="2.5" stroke-linecap="square"/>`
               : `<line x1="${f1(x1 - off)}" y1="${f1(y1)}" x2="${f1(x2 - off)}" y2="${f1(y2)}" stroke="${woodLight(c)}" stroke-width="2.5" stroke-linecap="square"/>`;
  }
  // gems: rare wood says so
  for (const c of w.cells) {
    const gem = c.piece === 'crossing' ? '#d81e4a' : c.piece === 'fruiting' ? '#18a35a' : null;
    if (!gem) continue;
    const cx = X(c.x) + C / 2, cy = Y(c.y) + C / 2, g = 8;
    fruit += poly([[cx, cy - g], [cx + g, cy], [cx, cy + g], [cx - g, cy]], gem, `stroke="${LEAD}" stroke-width="2.5"`);
    fruit += poly([[cx, cy - g], [cx + g, cy], [cx - g, cy]], '#ffffff', 'fill-opacity="0.35"');
  }

  // leaves: lozenges cut along the midrib, a light facet and a shade facet
  const leafGlass = c => c.fate === 'withered' ? ['#c2c5cc', '#8b8f99'] : c.glowed ? ['#c8e86a', '#4f9a3a'] : ['#7fd37a', '#2e7d44'];
  const leaf = (cx, cy, deg, len, wid, glass) => {
    const S = [[0, 0], [len * 0.42, -wid], [len, 0], [len * 0.42, wid]];
    const p = place(cx, cy, deg, S);
    const up = deg % 360 > 90 && deg % 360 < 270;            // which facet faces the light
    return poly(p, LEAD, `stroke="${LEAD}" stroke-width="5" stroke-linejoin="round"`) +
      poly([p[0], p[1], p[2]], up ? glass[1] : glass[0]) + poly([p[0], p[3], p[2]], up ? glass[0] : glass[1]) +
      `<line x1="${f1(p[0][0])}" y1="${f1(p[0][1])}" x2="${f1(p[2][0])}" y2="${f1(p[2][1])}" stroke="${LEAD}" stroke-width="2"/>`;
  };
  for (const c of w.cells) {
    if (!c.leaf) continue;
    const cx = X(c.x) + C / 2, cy = Y(c.y) + C / 2, g = leafGlass(c);
    const jit = i => (hash(w.seed, c.x, c.y, i) - 0.5) * 14;
    if (c.dirs.length === 1) {                                // Leaves: a fan, opening away from the wood
      const away = ANG[OPP[c.entry ?? c.dirs]] ?? 270;
      for (const [i, a] of [-70, -35, 0, 35, 70].entries()) leaves += leaf(cx - DIR[c.dirs][0] * 10, cy - DIR[c.dirs][1] * 10, away + a + jit(i), 38 + jit(i + 9) * 0.4, 10, g);
    } else {                                                  // leafy wood: a pair at the joint, set off the wood
      const along = ANG[c.entry ?? 'S'];
      const [ex, ey] = DIR[c.entry ?? 'S'];
      for (const t of [0.05, 0.4]) leaves += leaf(cx + ex * C * t, cy + ey * C * t, along + 140 + jit(1 + t * 10), 34, 10, g) + leaf(cx + ex * C * t, cy + ey * C * t, along - 140 + jit(2 + t * 10), 34, 10, g);
    }
  }

  // fruit: lemons in front of everything, each on a short green stalk, lighting the glass around it
  const lemonShape = [[-21, 0], [-15, -11], [-4, -15], [9, -13], [18, -7], [24, 0], [18, 7], [9, 13], [-4, 15], [-15, 11]];
  const lemonGlass = { lemon: ['#ffe866', '#f2b705'], winter: ['#fff7da', '#e3cd86'], fallen: ['#a7a395', '#6f6c63'] };
  const drawLemon = (cx, cy, deg, kind) => {
    const p = place(cx, cy, deg, lemonShape), [lit, shade] = lemonGlass[kind];
    let s = poly(p, LEAD, `stroke="${LEAD}" stroke-width="6" stroke-linejoin="round"`);
    s += poly([p[0], p[1], p[2], p[3], p[4], p[5]], lit) + poly([p[5], p[6], p[7], p[8], p[9], p[0]], shade);
    s += `<line x1="${f1(p[0][0])}" y1="${f1(p[0][1])}" x2="${f1(p[5][0])}" y2="${f1(p[5][1])}" stroke="${LEAD}" stroke-width="2"/>`;
    s += poly(place(cx, cy, deg, [[-9, -9], [-2, -12], [-5, -6]]), '#ffffff', 'fill-opacity="0.8"');
    if (kind === 'winter') for (const a of [0, 60, 120]) { const q = place(cx, cy, a, [[-8, 0], [8, 0]]); s += `<line x1="${f1(q[0][0])}" y1="${f1(q[0][1])}" x2="${f1(q[1][0])}" y2="${f1(q[1][1])}" stroke="#ffffff" stroke-width="2.2"/>`; }
    return s;
  };
  for (const c of w.cells) {
    if (!(c.blossom || c.piece === 'bud')) continue;
    const cx = X(c.x) + C / 2, cy = Y(c.y) + C / 2;
    const tilt = (hash(w.seed, c.x, c.y, 5) - 0.5) * 30;
    const hang = [cx + (hash(w.seed, c.x, c.y, 6) - 0.5) * 8, cy + 9];
    const stalk = `<line x1="${f1(cx)}" y1="${f1(cy - 4)}" x2="${f1(hang[0])}" y2="${f1(hang[1] - 10)}" stroke="${LEAD}" stroke-width="6" stroke-linecap="round"/><line x1="${f1(cx)}" y1="${f1(cy - 4)}" x2="${f1(hang[0])}" y2="${f1(hang[1] - 10)}" stroke="#4f9a3a" stroke-width="2.5" stroke-linecap="round"/>`;
    if (c.fate === 'lemon' || c.fate === 'winter') {
      glow += `<circle cx="${f1(hang[0])}" cy="${f1(hang[1])}" r="${C * 0.75}" fill="url(#g-halo)"/>`;
      fruit += stalk + drawLemon(hang[0], hang[1], 90 + tilt, c.fate);
    } else if (c.fate === 'fallen') {
      fruit += drawLemon(cx + 6, ground - 12, tilt, 'fallen');
    } else if (c.fate === 'unripe') {                         // a blossom, three petals, side on
      for (const a of [-40, 0, 40]) fruit += leaf(cx, cy, 270 + a, 18, 7, ['#ffffff', '#e6dff0']);
      fruit += `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="4" fill="#f2c94c" stroke="${LEAD}" stroke-width="2"/>`;
    } else {                                                  // a sealed bud, pointing the way it grew
      const away = ANG[OPP[c.entry ?? c.dirs]] ?? 270;
      fruit += leaf(cx - DIR[c.dirs][0] * 10, cy - DIR[c.dirs][1] * 10, away, 22, 7, ['#9bcf6a', '#4f8a3a']);
    }
  }

  // --- the soil: strata of brown glass, deeper is darker and richer; walls of stone at the sides
  const strata = ['#5a3a22', '#47301c', '#352314'];
  const rootSegs = [];
  const tellAt = {}; for (const t of w.tells ?? []) tellAt[`${t.x},${t.y}`] = t.tell;
  const soilAt = {}; for (const s of w.soil) soilAt[`${s.x},${s.y}`] = s;
  for (let y = 0; y < SH; y++) {
    for (const x of [0, CW - 1]) soil += `<rect x="${X(x)}" y="${soilTop + y * C}" width="${C}" height="${C}" fill="${y % 2 ? '#3b3c46' : '#44454f'}"/>`;
    for (let x = 0; x < SW; x++) {
      const px = X(x + OFF), py = soilTop + y * C, s = soilAt[`${x},${y}`];
      soil += `<rect x="${px}" y="${py}" width="${C}" height="${C}" fill="${s ? strata[y] : mix(strata[y], '#120c08', 0.55)}"/>`;
      soil += poly([[px, py], [px + C, py], [px, py + C]], '#ffffff', `fill-opacity="${s ? 0.06 : 0.02}"`);
      if (!s) {
        // the tells anyone could read: damp as drops of blue glass, a glint as a gold spark
        const t = tellAt[`${x},${y}`];
        const cx = px + C / 2, cy = py + C / 2;
        if (t === 'damp') for (const [a, b] of [[-14, -10], [10, -14], [-4, 6], [14, 12], [-16, 16]])
          soil += poly([[cx + a, cy + b - 5], [cx + a + 3.5, cy + b + 1], [cx + a, cy + b + 4], [cx + a - 3.5, cy + b + 1]], '#4f86e8', `stroke="${LEAD}" stroke-width="1.5"`);
        if (t === 'glint') soil += poly([[cx, cy - 9], [cx + 2.5, cy - 2.5], [cx + 9, cy], [cx + 2.5, cy + 2.5], [cx, cy + 9], [cx - 2.5, cy + 2.5], [cx - 9, cy], [cx - 2.5, cy - 2.5]], '#f2c94c', `stroke="${LEAD}" stroke-width="1.5"`);
        continue;
      }
      const cx = px + C / 2, cy = py + C / 2;
      if (s.feature === 'stone') {
        const hx = [[-18, -6], [-8, -18], [10, -16], [19, -2], [12, 16], [-10, 17], [-20, 6]].map(([a, b]) => [cx + a, cy + b]);
        soil += poly(hx, '#8d8f97', `stroke="${LEAD}" stroke-width="3" stroke-linejoin="round"`);
        soil += poly([hx[0], hx[1], hx[2], [cx, cy]], '#b2b4bb') + `<polyline points="${pts([hx[0], [cx, cy], hx[4]])}" fill="none" stroke="${LEAD}" stroke-width="2"/>`;
      } else if (s.feature === 'pocket') {
        soil += poly([[cx, cy - 18], [cx + 16, cy], [cx, cy + 18], [cx - 16, cy]], '#3a6fd8', `stroke="${LEAD}" stroke-width="3"`) + poly([[cx, cy - 18], [cx + 16, cy], [cx - 16, cy]], '#8fb4ff', 'fill-opacity="0.7"');
      } else if (s.feature === 'keepsake') {
        soil += poly([[cx, cy - 9], [cx + 9, cy], [cx, cy + 9], [cx - 9, cy]], '#f2c94c', `stroke="${LEAD}" stroke-width="2.5"`);
      }
      if (s.root) for (const d of s.root.dirs) {
        const [dx, dy] = DIR[d];
        rootSegs.push([cx, cy, cx + dx * C / 2, d === 'N' && y === 0 ? ground - 4 : cy + dy * C / 2]);
      }
    }
  }
  for (const [a, b, c2, d] of rootSegs) soil += `<line x1="${f1(a)}" y1="${f1(b)}" x2="${f1(c2)}" y2="${f1(d)}" stroke="${LEAD}" stroke-width="15" stroke-linecap="square"/>`;
  for (const [a, b, c2, d] of rootSegs) soil += `<line x1="${f1(a)}" y1="${f1(b)}" x2="${f1(c2)}" y2="${f1(d)}" stroke="#8a5a2b" stroke-width="9" stroke-linecap="square"/>`;
  for (let i = 0; i <= CW; i++) soil += `<line x1="${X(i)}" y1="${soilTop}" x2="${X(i)}" y2="${bottom}" stroke="${LEAD}" stroke-width="3"/>`;
  for (let j = 0; j <= SH; j++) soil += `<line x1="${L}" y1="${soilTop + j * C}" x2="${R}" y2="${soilTop + j * C}" stroke="${LEAD}" stroke-width="3"/>`;
  soil += `<rect x="${L}" y="${ground}" width="${inner}" height="${soilTop - ground}" fill="${LEAD}"/>`;

  // --- the frame and the plaque
  frame += `<path d="${outline}" fill="none" stroke="#b9ad93" stroke-width="${FR * 2}" stroke-linejoin="round"/>`;
  frame += `<path d="${outline}" fill="none" stroke="#d8ccb0" stroke-width="${FR * 2 - 10}" stroke-linejoin="round"/>`;
  frame += `<path d="${outline}" fill="none" stroke="${LEAD}" stroke-width="5"/>`;
  frame += `<rect x="${L - FR}" y="${plaqueTop}" width="${inner + 2 * FR}" height="${plaqueH}" rx="4" fill="#1b2140" stroke="#b9ad93" stroke-width="3"/>`;
  frame += lines.map((t, i) => `<text x="${L + inner / 2}" y="${plaqueTop + 24 + i * 19}" text-anchor="middle" font-family="Georgia, 'IM Fell English', serif" font-size="14" fill="#eee4c8">${esc(t)}</text>`).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(chronicle(w).join(' '))}">
<defs>${defs}</defs><rect width="${W}" height="${H}" fill="#0b1029"/>
<g clip-path="url(#g-win)">${sky}${lead}${glow}${rose}${wood}${leaves}${fruit}${soil}</g>${frame}</svg>`;
}

function wrap(text, n) {
  const out = []; let line = '';
  for (const word of text.split(' ')) { if ((line + ' ' + word).trim().length > n) { out.push(line.trim()); line = word; } else line += ' ' + word; }
  if (line.trim()) out.push(line.trim());
  return out;
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
