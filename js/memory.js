/* Memory: what the computer holds while an algorithm runs. Hash maps, lists and sets are drawn as boxes with
   real values. A priority queue is a list whose front is always the smallest. The scene stays the same through the whole chapter: one small change for each sentence, and a
   value that moves from one box to another is seen moving.

   A line of data/narration.txt writes only what changes. "at word" starts the next change when the voice says it:
     & memory pic ink 0 1 | map best H:0 A:? | queue waiting b=B:1 a=A:4 | set done h=H | now b=B:1 | sum 1 + 2 = 3 | at yes | now -
   An item is key=text:value (without key= the text is the key). + marks it as good, ! as bad.
   A second map with the same keys stands in the same columns. "drop name" takes a structure away.
   More kinds: vars range low:0 high:14 (single values), strip names 15 0 14 7 (positions of a long list: size, low, high, middle),
   cells nums 2 7 11 ^i=0 [0-1] *2 !1 ~0 (a row of values: pointer, window, good, bad, dim), grid dp 2 3 v v v v v v *1,2 (rows, columns, values; . is empty),
   shelves shelves 5 @3 0:Anna 3:Tom (a list of small lists: size, the place looked at, place:value). */
(function () {
  'use strict';
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const ease = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  const mix = (a, b, x) => a + (b - a) * x;
  const KIND = { map: 'hash map', list: 'list', queue: 'priority queue', set: 'set', strip: 'list', cells: 'list', grid: 'table', shelves: 'list of lists' };
  const quoted = s => (/^[A-Za-z]/.test(s) && !/^(yes|no)$/.test(s) ? `"${s}"` : s);   // yes and no are not texts
  const text = (x, y, s, cls) => `<text x="${x}" y="${y}" class="${cls || ''}">${esc(s)}</text>`;
  const PICS = {};

  function items(words) {
    return words.filter(w => w !== '-').map(w => {
      const flag = '+!'.includes(w[0]) ? w[0] : '', body = flag ? w.slice(1) : w, eq = body.indexOf('=');
      const [main, sub] = body.slice(eq + 1).split(':');
      return { key: eq < 0 ? main : body.slice(0, eq), main, sub, flag };
    });
  }
  function panel(kind, name, w) {
    if (kind === 'vars') return { kind: 'map', plain: true, name, items: items(w) };
    if (kind === 'strip') return { kind, name, items: [], strip: w.map(Number) };
    if (kind === 'cells' || kind === 'grid') {
      const size = kind === 'grid' ? [+w[0], +w[1]] : null, c = { values: [], good: {}, bad: {}, dim: {}, at: [], win: null };
      (size ? w.slice(2) : w).forEach(x => {
        if (x[0] === '^') { const [k, v] = x.slice(1).split('='); c.at.push([k, +v]); }
        else if (x[0] === '[' && x.includes('-')) c.win = x.slice(1, -1).split('-').map(Number);
        else if ('*!~'.includes(x[0]) && x.length > 1) c[{ '*': 'good', '!': 'bad', '~': 'dim' }[x[0]]][x.slice(1)] = true;
        else c.values.push(x === '.' ? '' : x.replace(/_/g, ' '));
      });
      return { kind, name, items: [], size, cells: c };
    }
    if (kind !== 'shelves') return { kind, name, items: items(w) };
    const hit = w.find(x => x[0] === '@'), used = {};
    return { kind, name, size: +w[0], hit: hit ? +hit.slice(1) : -1, items: w.slice(1).filter(x => x !== hit).map(x => {
      const flag = '+!'.includes(x[0]) ? x[0] : '', [place, main] = x.slice(flag.length).split(':');
      used[place] = (used[place] || 0) + 1;
      return { key: main, main, flag, place: +place, k: used[place] - 1 };
    }) };
  }
  /* Every change of the chapter in playing order, each with the complete state after it. */
  const plans = new WeakMap();
  function plan(beats, cueOf) {
    if (plans.has(beats)) return plans.get(beats);
    const out = [];
    let state = { panels: [], now: [], sum: '', pic: null };
    beats.forEach((b, i) => {
      if (!b.scene || !b.scene.startsWith('memory ')) return;
      let at = b.at, fresh = true;
      b.scene.slice(7).split('|').map(p => p.trim().split(/\s+/)).forEach(([kind, ...w]) => {
        if (kind === 'at') { at = b.at + cueOf(i, w[0], +w[1] || 1); fresh = true; return; }
        if (fresh) {
          const calm = list => list.map(x => ({ ...x, flag: '' }));
          state = { ...state, sum: '', now: calm(state.now), panels: state.panels.map(p => ({ ...p, items: calm(p.items), fresh: false })), pic: state.pic && { ...state.pic, from: state.pic.to } };
          out.push(state = { ...state, at }); fresh = false;
        }
        if (kind === 'pic') state.pic = { name: w[0], from: +w[1], to: +w[2] };
        else if (kind === 'now') state.now = items(w);
        else if (kind === 'sum') state.sum = w[0] === '-' && w.length === 1 ? '' : w.join(' ');
        else if (kind === 'drop') state.panels = state.panels.filter(p => p.name !== w[0]);
        else {
          const old = state.panels.findIndex(p => p.name === w[0]);
          const made = panel(kind, w[0], w.slice(1));
          if (old < 0) { state.panels.push({ ...made, fresh: true }); return; }
          const p = state.panels[old];
          // a map keeps the entries that are not named; a list or a set is written completely
          if (p.kind === 'map') p.items = [...p.items.map(x => made.items.find(y => y.key === x.key) || x), ...made.items.filter(y => !p.items.some(x => x.key === y.key))].filter(x => x.sub !== '');   // "key:" takes an entry out
          else Object.assign(p, made);
        }
      });
    });
    plans.set(beats, out);
    return out;
  }

  /* One grid for everything: five columns of 48 with gaps of 12, between x = 26 and x = 314.
     Each row has its label line first, then its boxes; nothing else may enter that space. */
  const BW = 48, BH = 34, STEP = 60, LEFT = 26, RIGHT = 314, HIGH = 526;
  const GAP = { map: 98, same: 86, list: 94, queue: 94, set: 66, strip: 92, cells: 110, shelves: 160 }, BOX = { map: 61, same: 44, list: 44, queue: 44, set: 44 }; // height of a row, middle of its boxes
  const keys = p => p.items.map(x => x.key).join();
  const row = (state, r) => { const p = state.panels[r], q = state.panels[r - 1]; return p.kind === 'map' && q && q.kind === 'map' && keys(p) === keys(q) ? 'same' : p.kind; };
  function rows(state) { let y = state.pic ? 184 : 160; return state.panels.map((p, r) => { const at = y; y += p.kind === 'grid' ? 34 + p.size[0] * 32 : GAP[row(state, r)]; return at; }); }
  function layout(state) {
    const els = new Map(), ys = rows(state), mid = state.pic ? 246 : 170;
    state.now.forEach((x, i) => els.set('i/' + x.key, { ...x, kind: 'now', x: mid + (i - (state.now.length - 1) / 2) * 70, y: state.pic ? 76 : 62, z: 1.25 }));
    state.panels.forEach((p, r) => p.items.forEach((x, i) => els.set(p.kind === 'shelves' ? 'i/' + x.key : (p.kind === 'map' ? p.name : 'i') + '/' + x.key,
      p.kind === 'shelves' ? { ...x, kind: p.kind, x: LEFT + BW / 2 + (x.place % 5) * STEP, y: ys[r] + 46 + (x.place > 4 ? 64 : 0) + x.k * 37, z: 1 } :
      { ...x, kind: p.kind, x: LEFT + BW / 2 + (p.kind === 'set' ? 18 + i * 52 : i * STEP), y: ys[r] + BOX[row(state, r)], z: 1, front: p.kind === 'queue' && i === 0 })));
    return els;
  }
  const word = (x, y, s, cls) => `<text x="${x}" y="${y}" class="${cls}"${String(s).length > 4 ? ` style="font-size:${Math.max(8, Math.min(12, 80 / String(s).length)).toFixed(1)}px"` : ''}>${esc(s)}</text>`;
  function box(e, cls) {
    const main = quoted(e.kind === 'map' ? e.sub : e.main), two = e.kind !== 'map' && e.sub !== undefined;
    return `<g class="cell ${cls || (e.front ? 'front' : '')}"><rect x="${-BW / 2}" y="${-BH / 2}" width="${BW}" height="${BH}" rx="7"/>${word(0, 5, main, 'm')}${two ? text(0, 32, e.sub, 's') : ''}</g>`;
  }

  Scenes.add('memory', {
    html: () => `<div class="st mem"><svg viewBox="0 0 340 ${HIGH}" aria-hidden="true"></svg></div>`,
    tick(el, _, s, beat) {
      const list = plan(beat.all, beat.cueOf), t = beat.at + s;
      let k = 0; while (k + 1 < list.length && list[k + 1].at <= t) k++;
      const now = list[k], was = list[k - 1] || { panels: [], now: [], sum: '', pic: now.pic }, dt = t - now.at, x = ease(dt / 0.7);
      let out = '';
      if (now.pic) out += `<g transform="translate(30 4) scale(.41)">${PICS[now.pic.name](mix(now.pic.from, now.pic.to, ease(dt / 1.4)))}</g>`;
      const ys = rows(now);
      now.panels.forEach((p, r) => {
        const y = ys[r], o = p.fresh ? x : 1;
        out += `<g opacity="${o}">${text(LEFT, y + 14, p.name, 'name')}${text(RIGHT, y + 14, p.plain ? 'variables' : KIND[p.kind], 'kind')}`;
        if (p.kind === 'set') out += `<path class="brace" d="M36 ${y + 27}c-6 0-5 4-5 9s0 8-5 8c5 0 5 3 5 8s-1 9 5 9M304 ${y + 27}c6 0 5 4 5 9s0 8 5 8c-5 0-5 3-5 8s1 9-5 9"/>`;
        else if (p.kind === 'map') row(now, r) === 'map' && p.items.forEach((e, i) => { out += text(LEFT + BW / 2 + i * STEP, y + 37, p.plain ? e.main : quoted(e.main), 'key'); });
        else if (p.kind === 'strip') {
          const [n, lo, hi, m] = p.strip, old = (was.panels.find(q => q.name === p.name && q.kind === p.kind) || p).strip, w = (RIGHT - LEFT) / n, at = i => LEFT + (i + 0.5) * w;
          for (let i = 0; i < n; i++) {
            const inside = +(i >= lo && i <= hi), before = +(i >= old[1] && i <= old[2]);
            out += `<g class="${i === m ? 'good' : ''} pos" opacity="${0.25 + 0.75 * mix(before, inside, x)}"><rect x="${at(i) - w / 2 + 1}" y="${y + 27}" width="${w - 2}" height="28" rx="4"/>${text(at(i), y + 46, i, 's')}</g>`;
          }
          const a = mix(at(old[1]), at(lo), x), b = mix(at(old[2]), at(hi), x);
          out += b - a < 34 ? text((a + b) / 2, y + 74, 'low, high', 'end') : text(a, y + 74, 'low', 'end') + text(b, y + 74, 'high', 'end');
        } else if (p.kind === 'cells' || p.kind === 'grid') {
          const c = p.cells, old = (was.panels.find(q => q.name === p.name && q.kind === p.kind) || p).cells, cols = p.size ? p.size[1] : c.values.length, w = Math.min(p.size ? 58 : 50, (RIGHT - LEFT) / cols), at = i => LEFT + (i + 0.5) * w;
          c.values.forEach((v, i) => {
            const cx = at(i % cols), ry = y + 25 + (p.size ? Math.floor(i / cols) * 32 : 0), key = p.size ? `${Math.floor(i / cols)},${i % cols}` : i, h = p.size ? 28 : 32;
            const pop = old.values[i] !== v ? 1 + 0.25 * Math.sin(Math.PI * Math.min(1, dt / 0.6)) : 1, shown = old.values[i] !== undefined && dt < 0.2 ? old.values[i] : v, name = w < 34 ? String(shown) : quoted(shown); // no room for quotes in very narrow boxes
            out += `<g class="pos ${w > 34 ? 'big' : 'mid'} ${c.good[key] ? 'good' : ''} ${c.bad[key] ? 'bad' : ''}" opacity="${c.dim[key] ? 0.3 : 1}"><rect x="${cx - w / 2 + 2}" y="${ry}" width="${w - 4}" height="${h}" rx="5"/><text class="s" x="${cx}" y="${ry + h / 2 + 5}" style="transform-origin:${cx}px ${ry + h / 2}px;transform:scale(${pop})">${esc(name)}</text></g>`;
            if (!p.size) out += `<g opacity=".6">${text(cx, y + 73, i, 'key')}</g>`;
          });
          if (c.win) { const o = old.win || c.win; out += `<rect class="in" x="${mix(at(o[0]), at(c.win[0]), x) - w / 2 + 2}" y="${y + 58}" width="${mix(o[1] - o[0], c.win[1] - c.win[0], x) * w + w - 4}" height="3" rx="1.5"/>`; }
          const spots = {};
          c.at.forEach(([k, v]) => { (spots[v] = spots[v] || []).push(k); });
          Object.entries(spots).forEach(([v, ks]) => { const o = old.at.find(q => q[0] === ks[0]); out += `<g class="${o && o[1] !== +v && x < 1 ? 'fly' : ''}">${text(mix(at(o ? o[1] : +v), at(+v), x), y + 91, ks.join(', '), 'end')}</g>`; });
        } else if (p.kind === 'shelves') {
          const tall = p.size > 5 ? 42 : 79;
          for (let i = 0; i < p.size; i++) {
            const sx = LEFT + BW / 2 + (i % 5) * STEP, sy = y + 25 + (i > 4 ? 64 : 0);
            out += `<rect class="shelf ${i === p.hit ? 'hit' : ''}" x="${sx - 28}" y="${sy}" width="56" height="${tall}" rx="8"/>${text(sx, sy + tall + 15, i, 'key')}`;
          }
        } else if (!p.items.length) out += `<rect class="slot" x="${LEFT}" y="${y + 27}" width="${BW}" height="${BH}" rx="7"/>`;
        out += '</g>';
      });
      if (now.now.length || was.now.length) out += `<g opacity="${now.now.length ? 1 : 1 - x}">${text(now.pic ? 246 : 170, now.pic ? 42 : 28, 'now', 'key')}</g>`;
      if (now.sum) out += `<g opacity="${x}">${text(now.pic ? 246 : 170, now.pic ? 150 : 132, now.sum, 'sum')}</g>`;
      const A = layout(was), B = layout(now);
      A.forEach((a, key) => { if (!B.has(key)) out += `<g opacity="${1 - ease(dt / 0.35)}" transform="translate(${a.x} ${a.y + (a.kind === 'now' ? x * 46 : 0)}) scale(${a.z * (1 - x * 0.3)})">${box(a, a.flag === '!' ? 'bad' : '')}</g>`; });
      [...B].sort((p, q) => (A.has(p[0]) && (A.get(p[0]).kind !== p[1].kind)) - (A.has(q[0]) && (A.get(q[0]).kind !== q[1].kind))).forEach(([key, b]) => {
        const a = A.get(key), cls = b.flag === '!' ? 'bad' : b.flag === '+' ? 'good' : b.kind === 'now' ? 'on' : '';
        if (!a) { const n = ease((dt - (A.size && (b.kind === 'list' || b.kind === 'queue') ? 0.7 : 0)) / 0.4); out += `<g opacity="${n}" transform="translate(${b.x} ${b.y}) scale(${b.z * (0.7 + 0.3 * n)})">${box(b, cls)}</g>`; return; }
        const changed = a.kind === b.kind && a.sub !== b.sub, pop = changed ? 1 + 0.28 * Math.sin(Math.PI * Math.min(1, dt / 0.6)) : 1;
        const m = a.kind === b.kind ? ease((dt - 0.35) / 0.4) : x; // a box leaves, then the others move, then a new one appears
        const lift = a.kind !== b.kind ? Math.sin(Math.PI * x) * 12 : 0;
        const fly = a.kind !== b.kind && x < 1, look = changed && x < 0.4 ? a : a.kind !== b.kind && x < 0.5 ? a : b; // in flight, a box carries only its name
        out += `<g class="${fly ? 'fly' : ''}" transform="translate(${mix(a.x, b.x, m)} ${mix(a.y, b.y, m) - lift}) scale(${mix(a.z, b.z, m) * pop})">${box(fly ? { ...look, sub: undefined } : look, cls)}</g>`;
        if (changed && b.kind === 'map' && a.sub && a.sub !== '?') out += `<g opacity="${dt < 2.4 ? 1 : Math.max(0, 1 - (dt - 2.4) * 2)}"><g transform="translate(${b.x} ${b.y + 29})">${text(0, 5, quoted(a.sub), 'gone')}<path class="cut" d="M${-4 - quoted(a.sub).length * 4} 0h${8 + quoted(a.sub).length * 8}"/></g></g>`;
      });
      el.querySelector('svg').innerHTML = out;
    },
  });
  window.Memory = { pic(name, draw) { PICS[name] = draw; } };
})();
