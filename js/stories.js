/* Stories: the one picture of an algorithm that should stay in memory. Each is drawn from the time and
   from the words of the voice (beat.cue('thirty') = when "thirty" is said), so the picture moves on the word.
   Values are drawn the way code writes them: text in "quotes". */
(function () {
  'use strict';
  const clamp = x => Math.max(0, Math.min(1, x)), ease = x => { x = clamp(x); return x * x * (3 - 2 * x); };
  const mix = (a, b, x) => a + (b - a) * x;
  const text = (x, y, s, cls = '', more = '') => `<text x="${x}" y="${y}" class="${cls}" ${more}>${String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>`;
  const add = (name, w, h, draw) => Scenes.add(name, {
    html: () => `<div class="st"><svg viewBox="0 0 ${w} ${h}" aria-hidden="true"></svg></div>`,
    tick(box, parts, s, beat) { box.querySelector('svg').innerHTML = draw(parts[0], s, beat); },
  });

  /* ---------- hash table: a name becomes a number, the number is the drawer ---------- */
  const W = 66, place = (i, k) => ({ x: 5 + (i % 5) * W + 33, y: (i < 5 ? 196 : 308) + 26 + k * 32 });
  const tag = (n, x, y, cls = '') => `<g transform="translate(${x} ${y})" class="tag ${cls}"><rect x="-27" y="-14" width="54" height="28" rx="7"/>${text(0, 5, `"${n}"`, 'tag-t')}</g>`;
  const HASH = [
    { who: 'Anna', had: {}, n: 5, to: 0, sum: ['thirty', 1], cut: ['divide', 1], rest: ['zero', 1], go: ['goes', 1], from: ['her', 1] },
    { who: 'Mia', had: { Anna: [0, 0] }, n: 5, to: 3, sum: ['three', 1], cut: ['divide', 1], rest: ['three', 2], go: ['shelf', 1] },
    { who: 'Tom', had: { Anna: [0, 0], Mia: [3, 0] }, n: 5, to: 3, slot: 1, sum: ['eight', 1], cut: ['leaves', 1], rest: ['three', 1], go: ['lands', 1], bump: ['collision', 1] },
    { who: 'Leo', had: { Anna: [0, 0], Mia: [3, 0], Tom: [3, 1] }, n: 5, to: 2, sum: ['goes', 1], cut: ['on', 1], rest: ['shelf', 1], go: ['two', 1], bump: ['full', 1] },
    { had: { Anna: [0, 0], Mia: [3, 0], Leo: [2, 0], Tom: [3, 1] }, n: 10, grow: ['double', 1], move: { Tom: [8, 0] }, go: ['moves', 1] },
    { who: 'Ben', had: { Anna: [0, 0], Mia: [3, 0], Leo: [2, 0], Tom: [8, 0] }, n: 10, to: 1, sum: ['ben', 1], cut: ['goes', 1], rest: ['straight', 1], go: ['shelf', 1] },
    { who: 'Tom', find: true, had: { Anna: [0, 0], Ben: [1, 0], Leo: [2, 0], Mia: [3, 0], Tom: [8, 0] }, n: 10, to: 8, sum: ['eight', 1], cut: ['go', 1], rest: ['straight', 1], go: ['shelf', 1] },
  ];
  add('shelves', 340, 420, (which, s, beat) => {
    const last = which === 'end', q = HASH[last ? 6 : +which], at = c => (last ? 0 : beat.cue(...c));
    let out = '', dim = 0;
    const go = at(q.go), fly = ease((s - go) / 0.6), grown = q.n === 10 ? (q.grow ? ease((s - at(q.grow)) / 0.7) : 1) : 0;
    if (q.find) dim = ease((s - go) / 0.5);
    const hit = q.who && fly > 0.95 ? q.to : -1, shake = q.bump && s > at(q.bump) ? Math.sin((s - at(q.bump)) * 34) * 4 * Math.max(0, 1 - (s - at(q.bump)) / 0.7) : 0;
    for (let i = 0; i < 10; i++) {
      const p = place(i, 0), o = i < 5 ? 1 : grown;
      if (!o) continue;
      const busy = q.bump && i === 3 && s > at(q.bump);
      out += `<g opacity="${o * (i === q.to ? 1 : 1 - dim * 0.75)}" transform="translate(${i === 3 ? shake : 0} ${i < 5 ? 0 : (1 - grown) * -40})"><rect class="shelf ${i === hit ? 'hit' : ''} ${busy ? 'busy' : ''}" x="${p.x - 31}" y="${p.y - 22}" width="62" height="102" rx="9"/>${text(p.x, p.y + 70, i, 'plate')}</g>`;
    }
    for (const [n, [i, k]] of Object.entries(q.had)) {
      let p = place(i, k);
      if (q.move && q.move[n]) { const e = place(...q.move[n]), x = ease((s - go) / 0.8); p = { x: mix(p.x, e.x, x), y: mix(p.y, e.y, x) }; }
      const found = q.find && n === q.who;
      out += `<g opacity="${found ? 1 : 1 - dim * 0.75}">${tag(n, p.x + (i === 3 ? shake : 0), p.y, (found && fly > 0.95) || (q.move && q.move[n]) ? 'on' : '')}</g>`;
    }
    if (q.grow) out += text(170, 90, s > at(q.grow) ? '5 → 10 shelves' : '5 shelves, almost full', 'sum');
    if (q.who) {
      const L = [...q.who.toUpperCase()], v = L.map(c => c.charCodeAt(0) - 64), total = v.reduce((a, b) => a + b), sum = at(q.sum), from = q.from ? at(q.from) : Math.min(0.2, sum / 2);
      L.forEach((c, i) => {
        const x = 170 + (i - (L.length - 1) / 2) * 56, t0 = mix(from, Math.max(from, sum - 0.2), i / L.length), turned = ease((s - t0) / 0.3);
        out += `<g transform="translate(${x} 34)"><rect class="tile ${turned > 0.5 ? 'on' : ''}" x="-19" y="-20" width="38" height="38" rx="8"/>${turned > 0.5 ? text(0, 6, v[i], 'tile-t on') : text(0, 6, c, 'tile-t')}${turned > 0.5 ? text(0, 38, c, 'small') : ''}</g>`;
        if (i && s > sum - 0.1) out += text(x - 28, 38, '+', 'small');
      });
      if (s >= sum - 0.05) out += text(170, 122, s >= at(q.cut) ? `${total} ÷ ${q.n}` + (s >= at(q.rest) ? ` → ${total % q.n} left over` : '') : `= ${total}`, 'sum');
      const e = place(q.to, q.slot || 0);
      if (q.find) {
        if (fly > 0) out = `<path class="beam" pathLength="1" stroke-dasharray="1" stroke-dashoffset="${1 - fly}" d="M170 140C170 180 ${e.x} 180 ${e.x} ${e.y - 24}"/>` + out;
      } else out += tag(q.who, mix(170, e.x, fly), mix(156, e.y, fly) - Math.sin(fly * Math.PI) * 14, 'on');
    }
    return out;
  });

  /* ---------- dijkstra: ink runs from home through all roads at the same speed ---------- */
  const TOWN = { H: [48, 62], B: [48, 134], A: [186, 160], C: [238, 212], O: [128, 384] };
  const ROADS = [['H', 'B', 1, 'M48 62L48 134', 14, 98], ['B', 'A', 2, 'M48 134L186 160', 108, 180], ['H', 'A', 4, 'M48 62C100 -30 200 10 150 50S170 100 186 160', 204, 44], ['A', 'C', 1, 'M186 160L238 212', 240, 168],
    ['C', 'O', 3, 'M238 212C260 300 170 320 128 384', 242, 332], ['B', 'O', 8, 'M48 134C-10 190 110 200 60 240S-10 290 60 300S40 380 128 384', 24, 350]];
  const DIST = { H: 0, B: 1, A: 3, C: 4, O: 7 }, WAY = ['HB', 'BA', 'AC', 'CO'];
  // [clock before, clock after, the word that starts it, label of the place it is about]
  const INK = [[0, 0, 'home'], [0, 0.45, 'first'], [0.45, 1, 'one'], [1, 3, 'minute'], [3, 4, 'four'], [4, 6.2, 'on'], [6.2, 7, 'seven']];
  add('ink', 300, 420, (which, s, beat) => {
    const last = which === 'end', all = which === 'hook', [from, to, word] = INK[last || all ? 6 : +which];
    const x = last ? 1 : clamp((s - beat.cue(word, 1)) / Math.max(0.7, (to - from) * 0.75));
    return town(last ? 7 : all ? Math.min(7, s * 1.6) : mix(from, to, x), last);
  });
  function town(t, last, mini) {
    const done = mini ? t > 7.05 : t >= 7; // in the small map, the way lights up when it is read from the boxes
    let out = '', ink = '', head = '';
    ROADS.forEach(([a, b, w, d, lx, ly]) => {
      const k = clamp((Math.min(t, 7) - DIST[a]) / w), on = WAY.includes(a + b);
      out += `<path class="road" d="${d}"/><path class="lane" d="${d}"/>`;
      if (k > 0) ink += `<path class="ink ${done ? (on ? 'win' : 'old') : ''}" pathLength="1" stroke-dasharray="${k} 2" d="${d}"/>`;
      head += `<g class="cost"><rect x="${lx - 14}" y="${ly - 12}" width="28" height="24" rx="6"/>${text(lx, ly + (mini ? 11 : 5), w)}</g>`;
    });
    out += ink + head;
    for (const [n, [px, py]] of Object.entries(TOWN)) {
      const wet = t >= DIST[n] - 0.001, age = t - DIST[n], home = n === 'H', work = n === 'O';
      if (wet && age < 0.5 && !last) out += `<circle class="ring" cx="${px}" cy="${py}" r="${22 + age * 40}" opacity="${1 - age * 2}"/>`;
      out += `<g class="town ${wet ? 'wet' : ''}"><circle cx="${px}" cy="${py}" r="${mini ? 24 : home || work ? 20 : 15}"/>`;
      out += home ? `<path class="ic" d="M${px - 10} ${py + 1}l10-10 10 10M${px - 7} ${py - 1}v10h14v-10"/>` : work ? `<path class="ic" d="M${px - 8} ${py + 10}v-20h16v20M${px - 3} ${py - 5}h0.5M${px + 3} ${py - 5}h0.5M${px - 3} ${py + 1}h0.5M${px + 3} ${py + 1}h0.5"/>` : text(px, py + (mini ? 11 : 5), n);
      out += '</g>' + (wet && !home && !mini ? text(px + (work ? 34 : 22), py + (work ? 6 : -12), `${DIST[n]} min`, 'stamp') : '');
    }
    if (mini) return out;
    const mins = Math.floor(t + 0.001);
    return out + text(292, 32, mins, 'clock') + text(292, 52, 'minutes', 'small end');
  }
  Memory.pic('ink', t => `<g class="mini">${town(t, false, true)}</g>`);

  /* ---------- huffman: columns of bits; frequent letters shrink the most ---------- */
  const WORD = [...'MISSISSIPPI'], CODE = { S: '0', M: '100', P: '101', I: '11' };
  const ascii = c => c.charCodeAt(0).toString(2).padStart(8, '0');
  add('columns', 340, 330, (which, s) => {
    const k = which === 'before' ? 0 : which === 'end' ? 1 : null;
    let out = '', count = 0;
    WORD.forEach((c, i) => {
      const x = 5 + i * 30, x0 = which === 'before' ? clamp((s - 1.2 - i * 0.22) / 0.3) : 1, squeeze = k !== null ? k : ease((s - 0.8 - i * 0.09) / 0.6), n = CODE[c].length;
      out += `<g class="L${c}">${text(x + 15, 314, c, 'letter')}`;
      for (let j = 0; j < 8; j++) {
        const keep = j < n, o = Math.min(clamp(x0 * 8 - j), keep ? 1 : 1 - squeeze);
        if (o <= 0) continue;
        count += o;
        out += `<g opacity="${o}"><rect class="bit" x="${x + 2}" y="${264 - j * 30 + (keep ? 0 : squeeze * 40)}" width="26" height="26" rx="6"/>${text(x + 15, 283 - j * 30 + (keep ? 0 : squeeze * 40), squeeze > 0.5 && keep ? CODE[c][n - 1 - j] : ascii(c)[7 - j], 'bit-t')}</g>`;
      }
      out += '</g>';
    });
    return out + (squeezeLabel(which, count));
  });
  const squeezeLabel = (which, count) => (which === 'before' ? text(170, 22, `${Math.round(count)} bits`, 'sum') : text(170, 60, `${Math.round(count)} bits`, 'clock mid'));

  /* the tree: heavy letters stay near the top, rare ones sink */
  const N = { all: [150, 40], S: [70, 130], x: [218, 130], mp: [160, 226], I: [282, 226], M: [110, 322], P: [212, 322] };
  const KIDS = { all: ['S', 'x'], x: ['mp', 'I'], mp: ['M', 'P'] }, SUM = { mp: 3, x: 7, all: 11 }, CNT = { S: 4, I: 4, P: 2, M: 1 };
  const LINE = { S: [38, 322], M: [118, 322], P: [200, 322], I: [282, 322] };
  add('tree', 320, 380, (which, s, beat) => {
    const last = which === 'end', w = last ? 6 : +which, joins = ['mp', 'x', 'all'], at = c => (last ? 0 : beat.cue(...c));
    const joined = joins.map((_, j) => (w > j + 1 ? 1 : w === j + 1 ? ease((s - at(['join', 1])) / 0.9) : 0));
    const down = { S: joined[2], I: joined[1], M: joined[0], P: joined[0] };
    const pos = n => (LINE[n] ? [mix(LINE[n][0], N[n][0], down[n]), mix(LINE[n][1], N[n][1], down[n])] : N[n]);
    let lines = '', dots = '';
    const code = w >= 4, path = w === 4 ? (s > at(['zero', 2]) ? 'S' : '') : '';
    joins.forEach((j, i) => {
      if (!joined[i]) return;
      KIDS[j].forEach((c, side) => {
        const [x1, y1] = N[j], [x2, y2] = pos(c);
        lines += `<path class="twig ${path === 'S' && c === 'S' ? 'on' : ''}" opacity="${joined[i]}" d="M${x1} ${y1}L${x2} ${y2}"/>`;
        if (code && (w > 4 || s > at([side ? 'one' : 'zero', 1]))) dots += `<g class="cost"><circle cx="${(x1 + x2) / 2}" cy="${(y1 + y2) / 2}" r="12"/>${text((x1 + x2) / 2, (y1 + y2) / 2 + 5, side)}</g>`;
      });
      dots += `<g opacity="${joined[i]}"><circle class="knot" cx="${N[j][0]}" cy="${N[j][1]}" r="14"/>${code ? '' : text(N[j][0], N[j][1] + 5, SUM[j], 'small mid')}</g>`;
    });
    Object.keys(LINE).forEach((n, i) => {
      const [x, y] = pos(n), r = 13 + CNT[n] * 2.2, pop = w === 0 ? ease((s - at(['letters', 1]) - i * 0.15) / 0.4) : 1;
      const lit = code && !last && ((w === 4 && path === n) || (w === 5 && s > at(['rare', 1]) && 'MP'.includes(n)) || (w === 6));
      dots += `<g class="L${n} leaf ${lit ? 'lit' : ''}" transform="translate(${x} ${y}) scale(${pop})"><circle r="${r}"/>${text(0, 6, n, 'letter')}</g>`;
      if (pop > 0.9) dots += code && (w > 5 || (w === 5 && s > at(['rare', 1])) || n === 'S' && (path === 'S' || w === 5)) ? text(x, y + r + 20, CODE[n], 'stamp mid') : code ? '' : text(x, y + r + 18, `${CNT[n]}×`, 'small mid');
    });
    return lines + dots;
  });
  /* The same tree, small: 0 to 3 are the joins, 4 to 7 light up the way to S, I, M and P. */
  Memory.pic('tree', t => {
    const joins = ['mp', 'x', 'all'], done = joins.map((_, j) => clamp(t - j)), down = { S: done[2], I: done[1], M: done[0], P: done[0] };
    const pos = n => (LINE[n] ? [mix(LINE[n][0], N[n][0], down[n]), mix(LINE[n][1], N[n][1], down[n])] : N[n]);
    const lit = { S: ['S'], I: ['x', 'I'], M: ['x', 'mp', 'M'], P: ['x', 'mp', 'P'] }['SIMP'[Math.round(t) - 4]] || [];
    let lines = '', dots = '';
    joins.forEach((j, i) => {
      if (!done[i]) return;
      KIDS[j].forEach((c, side) => {
        const [x1, y1] = N[j], [x2, y2] = pos(c);
        lines += `<path class="twig ${lit.includes(c) ? 'on' : ''}" opacity="${done[i]}" d="M${x1} ${y1}L${x2} ${y2}"/>`;
        if (t > 3.5) dots += text((x1 + x2) / 2 + (side ? 20 : -20), (y1 + y2) / 2 + 2, side);
      });
      dots += `<g opacity="${done[i]}"><circle class="knot" cx="${N[j][0]}" cy="${N[j][1]}" r="24"/>${t > 3.5 ? '' : text(N[j][0], N[j][1] + 11, SUM[j])}</g>`;
    });
    Object.keys(LINE).forEach(n => { const [x, y] = pos(n); dots += `<g class="L${n} leaf ${lit.includes(n) ? 'lit' : ''}"><circle cx="${x}" cy="${y}" r="25"/><text class="letter" x="${x}" y="${y + 11}">${n}</text></g>`; });
    return `<g class="mini">${lines}${dots}</g>`;
  });

  /* ---------- binary search: look in the middle, and half of the names fall away ---------- */
  const PEOPLE = 'Ada Ben Cleo Dan Eva Finn Gus Hana Ian Kim Leo Mia Nora Sam Tom'.split(' ');
  // [first, last, middle, the word that looks, the word that throws away, first after, last after]
  const LOOKS = [[0, 14], [0, 14, 7, 'hana', 'out', 8, 14], [8, 14, 11, 'mia', 'out', 8, 10], [8, 10, 9, 'kim', 'only', 10, 10], [10, 10, 10, 'leo']];
  add('names', 320, 424, (which, s, beat) => {
    const last = which === 'end', w = last ? 4 : +which, [lo, hi, m, look, cut, lo2, hi2] = LOOKS[w];
    const seen = m !== undefined && (last || s >= beat.cue(look, 1)), gone = cut ? s - beat.cue(cut, 1) : -1;
    let out = '';
    PEOPLE.forEach((n, i) => {
      const y = 4 + i * 28, before = i < lo || i > hi, now = !before && cut && (i < lo2 || i > hi2);
      const x = before ? 1 : now ? ease((gone - Math.abs(i - m) * 0.06) / 0.6) : 0, hit = i === m && seen;
      out += `<rect class="slot" x="60" y="${y}" width="140" height="24" rx="6" opacity="${x * 0.6}"/>`;
      if (x < 1) out += `<g class="row ${hit ? (w === 4 ? 'found' : 'look') : ''}" opacity="${1 - x}" transform="translate(${(i < m ? -1 : 1) * x * 70} 0)"><rect x="60" y="${y}" width="140" height="24" rx="6"/>${text(130, y + 17, `"${n}"`, 'tag-t')}</g>`;
      if (hit) out += text(w === 4 ? 246 : 244, y + 17, `look ${w}`, 'stamp mid');
    });
    return out;
  });

  /* Eight billion, cut in half again and again. "once" cuts a single time. */
  add('halve', 320, 300, (which, s, beat) => {
    const ALL = 8e9, times = which === 'once' ? [beat.cue('half', 1)] : (() => {
      const a = beat.cue('four', 1), b = beat.cue('two', 1), end = Math.max(b + 1, beat.cue('one', 1));
      return [a, b, ...Array.from({ length: 31 }, (_, i) => b + (end - b) * Math.pow((i + 1) / 31, 0.8))];
    })();
    const k = times.filter(t => t <= s).length, gap = k ? Math.min(0.5, (times[k] || 1e9) - times[k - 1]) : 1, x = k ? ease((s - times[k - 1]) / gap) : 1;
    let out = text(160, 60, Math.ceil(ALL / 2 ** k).toLocaleString('en-US'), 'clock mid') + text(160, 86, k < 33 ? 'people left' : 'person left', 'small mid');
    out += `<rect class="keep" x="20" y="120" width="${mix(k ? 140 : 280, 280, x)}" height="56" rx="8"/>`;
    if (k && x < 1) out += `<rect class="lost" x="${164 + x * 30}" y="${120 + x * 50}" width="136" height="56" rx="8" opacity="${1 - x}"/>`;
    if (which !== 'once') {
      for (let i = 0; i < 33; i++) out += `<circle class="dot33 ${i < k ? 'on' : ''}" cx="${35 + (i % 11) * 25}" cy="${216 + Math.floor(i / 11) * 20}" r="5"/>`;
      out += text(160, 290, `${k} ${k === 1 ? 'question' : 'questions'}`, 'sum');
    }
    return out;
  });
})();
