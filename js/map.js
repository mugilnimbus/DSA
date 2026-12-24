/* The home page: DSA drawn as a metro map. Each branch of the tree is a numbered line, each pattern a stop.
   A wide screen folds a line back and forth like a snake, so nothing needs dragging or zooming. A phone
   shows each line as a list that opens. Choosing a stop fills the card and draws its transfers: dashed
   links to the related patterns nearby.
   Exposes window.DsaMap = { mount(el, ctx) } where ctx is
     { tree, written, seconds(id), load(id) -> Promise<page>, watch(id), href(id), seen:Set, store }. */
(function () {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const LEVELS = { 1: 'Core', 2: 'Useful', 3: 'Advanced' };
  const DOT = { 1: 10, 2: 7.5, 3: 5.5 };
  const ROW = 108, DOT_Y = 40, MIN_COL = 138, PHONE = 620;

  /* Branch -> its stops in reading order. A stop inside a sub-branch carries that sub-branch as its zone. */
  function toLines(tree, written) {
    return tree.children.map((branch, i) => {
      const stops = [];
      (function walk(n, zone) {
        if (n.kind === 'pattern' && written.has(n.id)) stops.push({ id: n.id, title: n.title, summary: n.summary, level: n.level || 2, zone, words: [n.title, n.summary, ...(n.seed_problems || [])].join(' ').toLowerCase() });
        (n.children || []).forEach(c => walk(c, n === branch ? null : n.title));
      })(branch, null);
      return { id: branch.id, no: i + 1, title: branch.title, summary: branch.summary, stops };
    }).filter(l => l.stops.length);
  }

  function mount(el, ctx) {
    const lines = toLines(ctx.tree, ctx.written), at = new Map();
    lines.forEach(l => l.stops.forEach(s => at.set(s.id, { ...s, line: l })));
    const total = at.size, seen = [...ctx.seen].filter(id => at.has(id)).length;
    let level = ctx.store.get('level', 0), query = '', chosen = null, links = [];
    const open = new Set(ctx.store.get('open', [lines[0].id]));

    el.innerHTML = `
      <section class="map" aria-label="Map of data structures and algorithms">
        <header class="map-head">
          <h1>The pattern map</h1>
          <p>Each line is a topic. Each stop is a pattern. Choose a stop to see what it does and where it connects.</p>
          <div class="map-tools">
            <input class="map-find" type="search" placeholder="Filter: window, cycle, coins…" aria-label="Filter the stops" autocomplete="off">
            <div class="map-levels" role="group" aria-label="Show">
              <button data-level="0">All ${total}</button>
              ${[1, 2, 3].map(n => `<button data-level="${n}"><i class="lv lv${n}"></i>${LEVELS[n]}</button>`).join('')}
            </div>
            <span class="map-seen">${seen ? `<i class="lv lv1 full"></i>${seen} of ${total} visited` : ''}</span>
          </div>
        </header>
        <nav class="map-index" aria-label="Lines">${lines.map(l => `<button data-go="${l.id}" class="ln${l.no}" aria-label="Line ${l.no}: ${esc(l.title)}"><b class="badge">${l.no}</b><span>${esc(l.title)}</span></button>`).join('')}</nav>
        <div class="map-lines">
          <svg class="map-transfers" aria-hidden="true"></svg>
          ${lines.map(lineHtml).join('')}
          <p class="map-none" hidden>No stop matches. Try another word, or show all levels.</p>
        </div>
        <aside class="map-card" aria-live="polite"></aside>
      </section>`;
    const $ = s => el.querySelector(s), $$ = s => [...el.querySelectorAll(s)];
    const board = $('.map-lines'), card = $('.map-card'), over = $('.map-transfers');

    function lineHtml(l) {
      return `<section class="line ln${l.no}${open.has(l.id) ? ' open' : ''}" data-line="${l.id}">
        <h2><button class="line-fold" aria-expanded="${open.has(l.id)}"><b class="badge">${l.no}</b><span>${esc(l.title)}</span><small>${l.stops.length} stop${l.stops.length === 1 ? '' : 's'}</small></button><a class="line-about" href="${ctx.href(l.id)}" aria-label="About ${esc(l.title)}">About this line</a></h2>
        <div class="way"><svg class="way-line" aria-hidden="true"><path/></svg>
          ${l.stops.map((s, i) => `<button class="stop lv-${s.level}${ctx.seen.has(s.id) ? ' seen' : ''}" data-id="${s.id}" aria-label="${esc(s.title)}, ${LEVELS[s.level]}"><span class="zone">${s.zone && (i === 0 || l.stops[i - 1].zone !== s.zone) ? esc(s.zone) : ''}</span><i class="dot"></i><span class="name">${esc(s.title)}</span></button>`).join('')}
        </div></section>`;
    }

    /* Put the visible stops of every line on its track and draw the rail through them. */
    function layout() {
      const phone = board.clientWidth < PHONE;
      el.firstElementChild.classList.toggle('phone', phone);
      let any = false;
      $$('.line').forEach(sec => {
        const track = sec.querySelector('.way'), path = sec.querySelector('.way-line path');
        const stops = [...sec.querySelectorAll('.stop')], shown = stops.filter(s => !s.hidden);
        sec.hidden = !shown.length; any = any || shown.length > 0;
        if (!shown.length) return;
        if (phone) {
          track.style.height = '';
          stops.forEach(s => { s.style.cssText = ''; });
          const n = shown.length; // the rail runs from the first dot to the last
          path.setAttribute('d', `M18 24 V${24 + (n - 1) * 48}`);
          return;
        }
        const w = track.clientWidth, cols = Math.max(2, Math.floor(w / MIN_COL)), cw = w / cols, rows = Math.ceil(shown.length / cols);
        track.style.height = `${rows * ROW}px`;
        const x = c => cw * (c + 0.5), y = r => r * ROW + DOT_Y;
        shown.forEach((s, i) => {
          const r = Math.floor(i / cols), c = r % 2 ? cols - 1 - (i % cols) : i % cols;
          s.style.cssText = `left:${x(c) - cw / 2}px;top:${r * ROW}px;width:${cw}px;height:${ROW}px`;
        });
        let d = `M${x(0)} ${y(0)}`;
        for (let r = 0; r < rows; r++) {
          const last = r === rows - 1, inRow = last ? shown.length - r * cols : cols, right = r % 2 === 0;
          const end = right ? x(inRow - 1) : x(cols - inRow);
          d += ` H${end}`;
          if (!last) { // turn round at the edge and come back on the next row
            const e = right ? x(cols - 1) + cw / 2 - 6 : x(0) - cw / 2 + 6, s = right ? 1 : -1, q = 22;
            d += ` H${e - s * q} Q${e} ${y(r)} ${e} ${y(r) + q} V${y(r + 1) - q} Q${e} ${y(r + 1)} ${e - s * q} ${y(r + 1)}`;
          }
        }
        path.setAttribute('d', d);
      });
      $('.map-none').hidden = any;
      drawTransfers();
    }

    // Only to stops nearby: a long link would cross the names of other lines. The card lists all of them.
    function drawTransfers() {
      over.innerHTML = '';
      if (!chosen || el.firstElementChild.classList.contains('phone')) return;
      const base = board.getBoundingClientRect();
      const spot = id => { const d = el.querySelector(`.stop[data-id="${id}"]:not([hidden]) .dot`); if (!d) return null; const r = d.getBoundingClientRect(); return [r.left + r.width / 2 - base.left, r.top + r.height / 2 - base.top]; };
      const from = spot(chosen); if (!from) return;
      over.innerHTML = links.map(spot).filter(p => p && Math.abs(p[1] - from[1]) < 360).map(([x, y]) => {
        const [a, b] = from, bend = Math.abs(y - b) < 30 ? -56 : 0, my = (b + y) / 2 + bend;
        return `<path d="M${a} ${b} C${a} ${my} ${x} ${my} ${x} ${y}"/>`;
      }).join('');
    }

    function filter() {
      const words = query.toLowerCase().split(/\s+/).filter(Boolean);
      $$('.stop').forEach(b => { const s = at.get(b.dataset.id); b.hidden = (level && s.level !== level) || !words.every(w => s.words.includes(w) || s.line.title.toLowerCase().includes(w)); });
      el.firstElementChild.classList.toggle('filtering', words.length > 0);
      $$('[data-level]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.level === level)));
      layout();
    }

    /* ---------- the card ---------- */
    const lineTag = l => `<span class="card-line ln${l.no}"><b class="badge">${l.no}</b>${esc(l.title)}</span>`;
    function welcome() {
      const first = ['two-pointers', 'sliding-window-fixed', 'prefix-sums', 'hashing', 'binary-search-index'].filter(id => at.has(id));
      card.classList.remove('up');
      card.innerHTML = `<h3>New here?</h3><p>Ride these stops first, in this order.</p><ol class="card-route">${first.map(id => `<li><button data-id="${id}" class="ln${at.get(id).line.no}"><b class="badge">${at.get(id).line.no}</b>${esc(at.get(id).title)}</button></li>`).join('')}</ol>
        <p class="card-key"><span><i class="lv lv1"></i>Core</span><span><i class="lv lv2"></i>Useful</span><span><i class="lv lv3"></i>Advanced</span><span><i class="lv lv1 full"></i>Visited</span></p>`;
    }
    async function choose(id, move) {
      const s = at.get(id); if (!s) return;
      chosen = id; links = []; ctx.store.set('stop', id);
      const b = el.querySelector(`.stop[data-id="${id}"]`);
      if (b.hidden) { level = 0; query = ''; $('.map-find').value = ''; filter(); }
      if (!open.has(s.line.id)) fold(s.line.id, true);
      $$('.stop').forEach(x => { x.classList.toggle('on', x === b); x.classList.remove('near'); });
      board.classList.add('choosing');
      const t = ctx.seconds(id);
      card.innerHTML = `<button class="card-close" aria-label="Close">✕</button>${lineTag(s.line)}<h3>${esc(s.title)}</h3><p class="card-meta"><i class="lv lv${s.level}"></i>${LEVELS[s.level]}<span class="card-cost"></span></p><p>${esc(s.summary)}</p>
        <div class="card-go">${t ? `<button class="btn primary" data-watch="${id}">▶ Watch ${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}</button>` : ''}<a class="btn" href="${ctx.href(id)}">Read the page</a></div><div class="card-links"></div>`;
      card.classList.add('up');
      if (move) b.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      drawTransfers();
      const d = await ctx.load(id).catch(() => null);
      if (chosen !== id || !d || !card.isConnected) return;
      links = d.related.filter(r => at.has(r));
      card.querySelector('.card-cost').innerHTML = `<code>${esc(d.general_solution.complexity.time)}</code> time`;
      card.querySelector('.card-links').innerHTML = links.length ? `<h4>Change here for</h4>${links.map(r => `<button data-id="${r}" class="ln${at.get(r).line.no}"><b class="badge">${at.get(r).line.no}</b>${esc(at.get(r).title)}</button>`).join('')}` : '';
      links.forEach(r => el.querySelector(`.stop[data-id="${r}"]`).classList.add('near'));
      drawTransfers();
    }
    function clear() {
      chosen = null; links = []; ctx.store.set('stop', null);
      board.classList.remove('choosing'); $$('.stop').forEach(x => x.classList.remove('on', 'near'));
      welcome(); drawTransfers();
    }
    function fold(id, on) {
      const sec = el.querySelector(`[data-line="${id}"]`);
      on ? open.add(id) : open.delete(id);
      sec.classList.toggle('open', on); sec.querySelector('.line-fold').setAttribute('aria-expanded', String(on));
      ctx.store.set('open', [...open]);
    }

    /* ---------- events ---------- */
    el.firstElementChild.addEventListener('click', e => {
      const hit = s => e.target.closest(s); let b;
      if ((b = hit('[data-watch]'))) ctx.watch(b.dataset.watch);
      else if (hit('.card-close')) clear();
      else if ((b = hit('[data-id]'))) b.dataset.id === chosen && b.classList.contains('stop') ? clear() : choose(b.dataset.id, !b.classList.contains('stop'));
      else if ((b = hit('[data-level]'))) { level = +b.dataset.level; ctx.store.set('level', level); filter(); }
      else if ((b = hit('[data-go]'))) { if (!open.has(b.dataset.go)) fold(b.dataset.go, true); el.querySelector(`[data-line="${b.dataset.go}"]`).scrollIntoView({ block: 'start', behavior: 'smooth' }); }
      else if ((b = hit('.line-fold')) && el.firstElementChild.classList.contains('phone')) { const id = b.closest('.line').dataset.line; fold(id, !open.has(id)); }
    });
    $('.map-find').addEventListener('input', e => { query = e.target.value; filter(); });
    board.addEventListener('keydown', e => { // arrow keys ride along the line
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key], here = e.target.closest('.stop');
      if (!d || !here) return;
      const all = $$('.stop:not([hidden])').filter(s => s.offsetParent), next = all[all.indexOf(here) + d];
      if (next) { e.preventDefault(); next.focus(); }
    });
    el.addEventListener('keydown', e => { if (e.key === 'Escape' && chosen) clear(); });
    const watcher = new ResizeObserver(() => { if (!board.isConnected) { watcher.disconnect(); return; } layout(); });

    welcome(); filter();
    const last = ctx.store.get('stop', null);
    if (last && at.has(last) && board.clientWidth >= PHONE) choose(last, true); // back from a page: same stop
    watcher.observe(board);
  }

  window.DsaMap = { mount };
})();
