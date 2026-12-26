/* Board: a picture that is drawn and moved from the script itself. The picture stays from line to line until "clear".
     & board clear | boxes p 50 60 60x34 70 0 "Ada" "Ben" "Cleo" | at ben | mark p1 on | at down | move p1 120 160
   Everything stands on a canvas of 340 x 420. x and y are the middle of a thing.
     box id x y 60x34 words        boxes id x y 60x34 dx dy word word …   (ids: id0, id1, …)
     dot id x y r words            dots id x y r dx dy word word …
     text id x y words             icon id x y name [size]
     line id x1 y1 x2 y2           link a b [words]   (id: a-b, follows both)    arrow a b [words]
     move id x y    shift id,id dx dy    size id 60x34    say id words    mark id,id on|good|bad|warn|dim|plain|big|small    gone id,id    clear
   "at word n" starts the next changes when the voice says the word. */
(function () {
  'use strict';
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const ease = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  const mix = (a, b, x) => a + (b - a) * x;
  const ICON = {
    house: 'M3 12L12 4l9 8M6 10v10h12V10M10 20v-6h4v6', person: 'M12 4a4 4 0 1 0 .01 0M4 21c0-5 3-8 8-8s8 3 8 8', phone: 'M7 2h10v20H7zM11 19h2', book: 'M4 4h7a2 2 0 0 1 1 1 2 2 0 0 1 1-1h7v15h-8l-1 1-1-1H4zM12 5v15',
    lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4', key: 'M8 8a4 4 0 1 0 .01 0M11 14l9-9M17 8l3 3', letter: 'M3 6h18v13H3zM3 7l9 7 9-7', clock: 'M12 3a9 9 0 1 0 .01 0M12 7v5l3 3', car: 'M3 16v-4l3-5h11l4 5v4zM7 16a2 2 0 1 0 .01 0M17 16a2 2 0 1 0 .01 0',
    server: 'M4 4h16v7H4zM4 13h16v7H4zM7 7.5h1M7 16.5h1', cloud: 'M7 19a4 4 0 0 1 0-8 5.500 5.500 0 0 1 10.500-1A4.500 4.500 0 0 1 17 19z', flag: 'M5 21V4h12l-3 4 3 4H5', star: 'M12 3l2.700 6 6.300.600-4.800 4.200 1.500 6.400L12 16.800 6.300 20.200l1.500-6.400L3 9.600 9.300 9z', coin: 'M12 3a9 9 0 1 0 .01 0M12 7v10M9.500 9.500h4a1.500 1.500 0 0 1 0 3h-3a1.500 1.500 0 0 0 0 3h4',
    tree: 'M12 3l6 8h-3l4 6H5l4-6H6zM12 17v4', bug: 'M8 9a4 4 0 0 1 8 0v6a4 4 0 0 1-8 0zM4 7l4 3M20 7l-4 3M3 13h5M21 13h-5M5 20l4-3M19 20l-4-3', heart: 'M12 20C5 15 3 11 3 8.500a4.500 4.500 0 0 1 9-1 4.500 4.500 0 0 1 9 1c0 2.500-2 6.500-9 11.500z', plane: 'M2 13l20-9-6 17-4-7zM12 14l10-10',
    bag: 'M5 8h14l1 13H4zM9 8V6a3 3 0 0 1 6 0v2', music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-.01-.5M20 16a3 3 0 1 1-.01-.5', photo: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M16 9h.5', play: 'M7 4l13 8-13 8z', cup: 'M5 8h12v7a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5zM17 10h3v4h-3M8 5V3M12 5V3', plug: 'M8 3v5M16 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4',
    truck: 'M2 6h12v11H2zM14 10h5l3 4v3h-8M6 17a2 2 0 1 0 .01 0M18 17a2 2 0 1 0 .01 0', game: 'M6 8h12a4 4 0 0 1 4 5l-1 4a2.500 2.500 0 0 1-4 1l-2-2H9l-2 2a2.500 2.500 0 0 1-4-1l-1-4a4 4 0 0 1 4-5zM7 11v4M5 13h4M16 12h.5M18 14h.5', bolt: 'M13 2L5 14h6l-1 8 8-12h-6z', globe: 'M12 3a9 9 0 1 0 .01 0M3 12h18M12 3c-5 5-5 13 0 18 5-5 5-13 0-18', card: 'M2 5h20v14H2zM2 10h20M5 15h5', dice: 'M4 4h16v16H4zM8 8h.5M16 8h.5M12 12h.5M8 16h.5M16 16h.5', eye: 'M2 12c5-8 15-8 20 0-5 8-15 8-20 0M12 9a3 3 0 1 0 .01 0', pin: 'M12 22c-5-7-7-10-7-13a7 7 0 0 1 14 0c0 3-2 6-7 13zM12 7a2 2 0 1 0 .01 0', robot: 'M5 8h14v11H5zM12 8V4M9 12h.5M15 12h.5M9 16h6', x: 'M5 5l14 14M19 5L5 19', ok: 'M4 13l5 5L20 6',
  };
  const plans = new WeakMap();
  function plan(beats, cueOf) {
    if (plans.has(beats)) return plans.get(beats);
    const out = [];
    let objs = new Map();
    beats.forEach((b, i) => {
      if (!b.scene || !b.scene.startsWith('board ')) return;
      out.push({ at: b.at, objs });
      let at = b.at;
      b.scene.slice(6).split('|').map(p => p.trim()).filter(Boolean).forEach(part => {
        const w = part.match(/"[^"]*"|\S+/g), [op, id] = w, n = k => parseFloat(w[k]), rest = k => { const s = w.slice(k).join(' '); return s === '_' ? '' : s; };
        if (op === 'at') { at = b.at + cueOf(i, w[1], +w[2] || 1); out.push({ at, objs }); return; }
        objs = new Map(objs);
        const set = (key, v) => objs.set(key, { cls: '', ...(objs.get(key) || {}), ...v });
        const each = f => id.split(',').forEach(k => { if (objs.has(k)) f(k, objs.get(k)); });
        const wh = s => { const [a, c] = s.split('x').map(Number); return { w: a, h: c }; };
        if (op === 'clear') objs = new Map();
        else if (op === 'box') set(id, { type: 'box', x: n(2), y: n(3), ...wh(w[4]), text: rest(5) });
        else if (op === 'boxes') w.slice(7).forEach((t, j) => set(id + j, { type: 'box', x: n(2) + j * n(5), y: n(3) + j * n(6), ...wh(w[4]), text: t === '_' ? '' : t.replace(/_/g, ' ') }));
        else if (op === 'dot') set(id, { type: 'dot', x: n(2), y: n(3), r: n(4), text: rest(5) });
        else if (op === 'dots') w.slice(7).forEach((t, j) => set(id + j, { type: 'dot', x: n(2) + j * n(5), y: n(3) + j * n(6), r: n(4), text: t === '_' ? '' : t }));
        else if (op === 'text') set(id, { type: 'text', x: n(2), y: n(3), text: rest(4) });
        else if (op === 'icon') set(id, { type: 'icon', x: n(2), y: n(3), text: w[4], r: n(5) || 32 });
        else if (op === 'line') set(id, { type: 'line', x: n(2), y: n(3), x2: n(4), y2: n(5) });
        else if (op === 'link' || op === 'arrow') set(id + '-' + w[2], { type: 'link', a: id, b: w[2], text: rest(3), arrow: op === 'arrow' });
        else if (op === 'move') each((k, o) => set(k, { x: n(2), y: n(3) }));
        else if (op === 'shift') each((k, o) => set(k, { x: o.x + n(2), y: o.y + n(3) }));
        else if (op === 'size') each(k => set(k, wh(w[2])));
        else if (op === 'say') set(id, { text: rest(2) });
        else if (op === 'mark') each((k, o) => {   // a colour keeps the size, a size keeps the colour
        const was = (o.cls || '').split(' '), size = x => x === 'big' || x === 'small', want = w.slice(2);
        const kept = was.filter(x => x && (want.some(size) ? !size(x) && want.every(size) : size(x)));
        set(k, { cls: [...kept, ...want.filter(x => x !== 'plain')].join(' ') });
      });
        else if (op === 'gone') id.split(',').forEach(k => objs.delete(k));
        out[out.length - 1] = { at, objs };
      });
    });
    plans.set(beats, out);
    return out;
  }
  function draw(o, a, x, spot) {
    const put = (k, d) => (a && a[k] !== undefined ? mix(a[k], o[k], x) : o[k] === undefined ? d : o[k]);
    const X = put('x'), Y = put('y'), t = a && a.text !== o.text && x < 0.4 ? a.text : o.text;
    const label = (px, py, cls = '') => (t ? `<text x="${px}" y="${py}" class="${cls}">${esc(t)}</text>` : '');
    if (o.type === 'box') { const w = put('w'), h = put('h'); return `<g class="b-thing ${o.cls}"><rect x="${X - w / 2}" y="${Y - h / 2}" width="${w}" height="${h}" rx="${Math.min(8, h / 4)}"/>${label(X, Y + 5)}</g>`; }
    if (o.type === 'dot') return `<g class="b-thing ${o.cls}"><circle cx="${X}" cy="${Y}" r="${put('r')}"/>${label(X, Y + 5)}</g>`;
    if (o.type === 'text') return `<g class="b-text ${o.cls}">${label(X, Y + 5)}</g>`;
    if (o.type === 'icon') { const r = put('r'); return `<path class="b-icon ${o.cls}" transform="translate(${X - r / 2} ${Y - r / 2}) scale(${r / 24})" d="${ICON[o.text] || ''}"/>`; }
    if (o.type === 'line') return `<path class="b-line ${o.cls}" d="M${X} ${Y}L${put('x2')} ${put('y2')}"/>`;
    const p = spot(o.a), q = spot(o.b);
    if (!p || !q) return '';
    const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
    const edge = s => (s.r ? s.r / (s.type === 'icon' ? 1.6 : 1) : s.w ? Math.min(s.w / 2 / Math.max(Math.abs(ux), 0.001), s.h / 2 / Math.max(Math.abs(uy), 0.001)) : 10) + 2;
    const x1 = p.x + ux * edge(p), y1 = p.y + uy * edge(p), x2 = q.x - ux * edge(q), y2 = q.y - uy * edge(q);
    const side = uy > 0 || (uy === 0 && ux > 0) ? 1 : -1;
    return `<g class="b-link ${o.cls}"><path d="M${x1} ${y1}L${x2} ${y2}${o.arrow ? `M${x2 - ux * 8 - uy * 5} ${y2 - uy * 8 + ux * 5}L${x2} ${y2}L${x2 - ux * 8 + uy * 5} ${y2 - uy * 8 - ux * 5}` : ''}"/>${label((x1 + x2) / 2 + uy * 14 * side, (y1 + y2) / 2 - ux * 14 * side + 5)}</g>`;
  }
  Scenes.add('board', {
    html: () => '<div class="st board"><svg viewBox="0 0 340 420" aria-hidden="true"></svg></div>',
    tick(el, _, s, beat) {
      const list = plan(beat.all, beat.cueOf), t = beat.at + s;
      let k = 0; while (k + 1 < list.length && list[k + 1].at <= t) k++;
      const now = list[k].objs, was = k ? list[k - 1].objs : new Map(), dt = t - list[k].at, x = ease(dt / 0.7);
      const spot = id => { const o = now.get(id) || was.get(id), a = was.get(id); return o && { ...o, x: a ? mix(a.x, o.x, x) : o.x, y: a ? mix(a.y, o.y, x) : o.y }; };
      const back = [], front = [];
      let fresh = 0;
      now.forEach((o, id) => {
        const a = was.get(id), v = a ? 1 : ease((dt - Math.min(fresh++ * 0.06, 0.8)) / 0.4);
        const flies = a && (a.x !== o.x || a.y !== o.y) && x < 1;
        (o.type === 'line' || o.type === 'link' ? back : front).push([flies, `<g opacity="${v}" class="${flies ? 'fly' : ''}">${draw(o, a && a.type === o.type ? a : null, x, spot)}</g>`]);
      });
      was.forEach((a, id) => { if (!now.has(id)) back.push([false, `<g opacity="${1 - ease(dt / 0.35)}">${draw(a, null, 1, spot)}</g>`]); });
      el.querySelector('svg').innerHTML = [...back, ...front.sort((p, q) => p[0] - q[0])].map(p => p[1]).join('');
    },
  });
})();
