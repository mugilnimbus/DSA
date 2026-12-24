/* Draws the pictures of the reels. A node's JSON holds only data:
     animation = { kind, caption?, names?, input, steps: [step, ...] }; names renames side panels, e.g. { map: 'Buckets' }
   kinds: array, bits, grid, tree, graph, linked-list, dp, intervals, points.
   Step fields named in CARRY keep their value until a later step changes them;
   the other fields (highlight, done, cells, cell, deps, edges, aux_highlight) show for one step only.
   update() changes a drawing in place, so boxes stay, pointers slide and changed values pop.
   js/reel.js is the player. Exposes window.Anim = { frames, render, sidePanels, update, parseTree }. */
(function () {
  'use strict';
  const CARRY = ['array', 'grid', 'next', 'intervals', 'dp', 'pointers', 'window', 'visited', 'labels', 'aux',
    'vars', 'stack', 'queue', 'heap', 'map', 'output', 'tree', 'graph', 'weights', 'lines', 'sweep'];

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = v => {
    if (v === null || v === undefined) return '·';
    if (typeof v === 'string') return v;
    if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Math.round(v * 1000) / 1000);
    return JSON.stringify(v).replace(/,/g, ', ');
  };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const has = (list, x) => Array.isArray(list) && list.some(y => same(y, x));

  /* ---------- state ---------- */
  function initial(anim) {
    const k = anim.kind, inp = anim.input;
    const s = {};
    if (k === 'array' || k === 'bits') s.array = typeof inp === 'string' ? inp.split('') : (inp || []).slice();
    if (k === 'linked-list') {
      const vals = Array.isArray(inp) ? inp : (inp && inp.values) || [];
      s.array = vals.slice();
      s.next = (inp && inp.next) ? inp.next.slice() : vals.map((_, i) => (i + 1 < vals.length ? i + 1 : null));
    }
    if (k === 'grid') s.grid = (inp || []).map(r => (typeof r === 'string' ? r.split('') : r.slice()));
    if (k === 'tree') s.tree = inp;
    if (k === 'graph') s.graph = inp;
    if (k === 'intervals') s.intervals = (inp || []).map(x => x.slice());
    return s;
  }

  function frames(anim) {
    let cur = initial(anim);
    return (anim.steps || []).map(step => {
      const f = {};
      CARRY.forEach(key => { f[key] = key in step ? step[key] : cur[key]; });
      ['highlight', 'done', 'cells', 'cell', 'deps', 'edges', 'aux_highlight', 'note'].forEach(key => { f[key] = step[key]; });
      f.names = anim.names || {};
      cur = f;
      return f;
    });
  }

  /* ---------- tree from a LeetCode-style level-order list ---------- */
  function parseTree(values) {
    const nodes = []; // {id, value, left, right}
    if (!Array.isArray(values) || !values.length || values[0] === null) return { nodes, root: null };
    nodes[0] = { id: 0, value: values[0], left: null, right: null };
    const q = [0];
    let i = 1;
    while (q.length && i < values.length) {
      const p = q.shift();
      for (const side of ['left', 'right']) {
        if (i >= values.length) break;
        if (values[i] !== null) { nodes[i] = { id: i, value: values[i], left: null, right: null }; nodes[p][side] = i; q.push(i); }
        i++;
      }
    }
    return { nodes, root: 0 };
  }

  /* ---------- renderers: each returns HTML for the stage ---------- */
  function pointerMap(ptrs) {
    const at = new Map();
    Object.entries(ptrs || {}).forEach(([name, idx]) => {
      if (idx === null || idx === undefined) return;
      const key = JSON.stringify(idx);
      if (!at.has(key)) at.set(key, []);
      at.get(key).push(name);
    });
    return at;
  }

  function rowCells(values, f, opts) {
    const ptr = opts.pointers ? pointerMap(f.pointers) : new Map();
    const win = opts.window ? f.window : null;
    return values.map((v, i) => {
      const cls = ['a-cell'];
      if (win && i >= win[0] && i <= win[1]) cls.push('in-win');
      if (has(opts.hl, i)) cls.push('hl');
      if (has(opts.done, i)) cls.push('done');
      const names = ptr.get(JSON.stringify(i)) || [];
      return `<div class="a-col">
        <div class="a-ptrs">${names.map(n => `<span class="a-ptr" data-p="${esc(n)}">${esc(n)}</span>`).join('')}</div>
        <div class="${cls.join(' ')}">${esc(fmt(v))}</div>
        <div class="a-idx">${opts.labels ? esc(opts.labels[i] ?? '') : i}</div>
      </div>`;
    }).join('');
  }

  function auxRow(f) {
    if (!f.aux || !Array.isArray(f.aux.values)) return '';
    return `<div class="a-aux"><span class="a-aux-name">${esc(f.aux.name || '')}</span><div class="a-row">${rowCells(f.aux.values, f, { hl: f.aux_highlight })}</div></div>`;
  }

  function renderArray(f) {
    return `<div class="a-row">${rowCells(f.array || [], f, { pointers: true, window: true, hl: f.highlight, done: f.done })}</div>${auxRow(f)}`;
  }

  function renderBits(f) {
    const nums = (f.array || []).map(n => Number(n) || 0);
    const width = Math.max(4, ...nums.map(n => (n >>> 0).toString(2).length));
    const ptr = pointerMap(f.pointers);
    const rows = nums.map((n, i) => {
      const bits = (n >>> 0).toString(2).padStart(width, '0').split('');
      const cls = has(f.highlight, i) ? ' hl' : (has(f.done, i) ? ' done' : '');
      const names = ptr.get(JSON.stringify(i)) || [];
      return `<div class="b-row${cls}"><span class="b-dec">${esc(fmt(f.array[i]))}</span>
        ${bits.map(b => `<span class="b-bit${b === '1' ? ' on' : ''}">${b}</span>`).join('')}
        <span class="b-ptrs">${names.map(x => `<span class="a-ptr" data-p="${esc(x)}">${esc(x)}</span>`).join('')}</span></div>`;
    });
    return `<div class="b-table">${rows.join('')}</div>${auxRow(f)}`;
  }

  function renderGrid(f) {
    const g = f.grid || [];
    const ptr = pointerMap(f.pointers);
    const cols = Math.max(0, ...g.map(r => r.length));
    const cells = [];
    g.forEach((row, r) => row.forEach((v, c) => {
      const rc = [r, c], cls = ['g-cell'];
      if (has(f.visited, rc)) cls.push('visited');
      if (has(f.cells, rc) || has(f.highlight, rc)) cls.push('hl');
      const names = ptr.get(JSON.stringify(rc)) || [];
      cells.push(`<div class="${cls.join(' ')}">${esc(fmt(v))}${names.length ? `<span class="g-ptr">${esc(names.join(','))}</span>` : ''}</div>`);
    }));
    return `<div class="g-grid" style="--cols:${cols}">${cells.join('')}</div>`;
  }

  function renderDp(f, anim) {
    const dp = f.dp || [];
    const inp = anim.input || {};
    const twoD = dp.length && Array.isArray(dp[0]);
    const isCur = idx => Array.isArray(f.cell) && same(f.cell, idx);
    const isDep = idx => has(f.deps, idx);
    const cellHtml = (v, idx) => `<td class="${isCur(idx) ? 'cur' : isDep(idx) ? 'dep' : v === null || v === undefined ? 'blank' : ''}">${esc(fmt(v))}</td>`;
    const colLabels = inp.cols || [];
    if (!twoD) {
      const head = `<tr><th></th>${dp.map((_, i) => `<th>${esc(colLabels[i] ?? i)}</th>`).join('')}</tr>`;
      return `<table class="dp"><thead>${head}</thead><tbody><tr><th>${esc(inp.name ?? 'dp')}</th>${dp.map((v, i) => cellHtml(v, [i])).join('')}</tr></tbody></table>${auxRow(f)}`;
    }
    const rowLabels = inp.rows || [];
    const width = Math.max(...dp.map(r => r.length));
    const head = `<tr><th></th>${Array.from({ length: width }, (_, j) => `<th>${esc(colLabels[j] ?? j)}</th>`).join('')}</tr>`;
    const body = dp.map((row, i) => `<tr><th>${esc(rowLabels[i] ?? i)}</th>${row.map((v, j) => cellHtml(v, [i, j])).join('')}</tr>`).join('');
    return `<table class="dp"><thead>${head}</thead><tbody>${body}</tbody></table>${auxRow(f)}`;
  }

  function renderList(f) {
    const vals = f.array || [], next = f.next || [];
    const ptr = pointerMap(f.pointers);
    const W = 42, G = 20, H = 40, TOP = 40, n = vals.length;
    const width = n * W + (n - 1) * G + 24, height = TOP + H + 56;
    const x = i => i * (W + G);
    let svg = '';
    next.forEach((j, i) => {
      const x1 = x(i) + W, y = TOP + H / 2;
      if (j === null || j === undefined) {
        if (i === vals.length - 1 || !next.includes(i + 1)) svg += `<text class="l-null" x="${x(i) + W + 6}" y="${y + 4}">∅</text>`;
        return;
      }
      if (j === i + 1) { svg += `<line class="l-arrow" x1="${x1}" y1="${y}" x2="${x(j) - 2}" y2="${y}" marker-end="url(#ah)"/>`; return; }
      const sx = x(i) + W / 2, ex = x(j) + W / 2, below = j < i;
      const by = below ? TOP + H : TOP, cy = below ? TOP + H + 44 : TOP - 30;
      svg += `<path class="l-arrow" d="M${sx},${by} C${sx},${cy} ${ex},${cy} ${ex},${by + (below ? 2 : -2)}" marker-end="url(#ah)"/>`;
    });
    vals.forEach((v, i) => {
      const cls = has(f.highlight, i) ? 'hl' : has(f.done, i) ? 'done' : has(f.visited, i) ? 'visited' : '';
      svg += `<rect class="l-node ${cls}" x="${x(i)}" y="${TOP}" width="${W}" height="${H}" rx="8"/>
        <text class="l-val" x="${x(i) + W / 2}" y="${TOP + H / 2 + 5}">${esc(fmt(v))}</text>`;
      const names = ptr.get(JSON.stringify(i)) || [];
      if (names.length) svg += `<text class="l-ptr" data-p="${esc(names[0])}" x="${x(i) + W / 2}" y="${TOP - 10}">${esc(names.join(', '))}</text>`;
    });
    return `<svg class="l-svg" viewBox="-4 0 ${width} ${height}" style="max-width:${width}px">
      <defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="l-head"/></marker></defs>${svg}</svg>`;
  }

  /* A node is a circle; a long name gets a pill. */
  const wide = v => fmt(v).length > 3;
  function nodeShape(cls, x, y, r, v) {
    const w = Math.max(r * 2, fmt(v).length * 8.6 + 14);
    return `<rect class="t-node ${cls}" x="${x - w / 2}" y="${y - r}" width="${w}" height="${r * 2}" rx="${r}"/><text class="t-val" x="${x}" y="${y + 5}">${esc(fmt(v))}</text>`;
  }

  function renderTree(f) {
    const { nodes, root } = parseTree(f.tree);
    if (root === null) return '<p class="muted">Empty tree</p>';
    const pos = {}; let order = 0, maxDepth = 0;
    (function walk(id, d) {
      if (id === null) return;
      const nd = nodes[id];
      walk(nd.left, d + 1);
      pos[id] = { x: order++, y: d }; maxDepth = Math.max(maxDepth, d);
      walk(nd.right, d + 1);
    })(root, 0);
    const DX = nodes.some(n => n && wide(n.value)) ? 58 : 43, DY = 66, R = 19, PAD = 26;
    const px = id => PAD + pos[id].x * DX, py = id => PAD + 8 + pos[id].y * DY;
    const ptr = pointerMap(f.pointers);
    let edges = '', circles = '';
    nodes.forEach(nd => {
      if (!nd) return;
      [nd.left, nd.right].forEach(c => {
        if (c === null) return;
        const hot = has(f.edges, [nd.id, c]);
        edges += `<line class="t-edge${hot ? ' hot' : ''}" x1="${px(nd.id)}" y1="${py(nd.id)}" x2="${px(c)}" y2="${py(c)}"/>`;
      });
    });
    nodes.forEach(nd => {
      if (!nd) return;
      const id = nd.id;
      const cls = has(f.highlight, id) ? 'hl' : has(f.done, id) ? 'done' : has(f.visited, id) ? 'visited' : '';
      const col = f.labels && f.labels[id]; // red-black trees
      circles += nodeShape(cls + (col === 'red' || col === 'black' ? ` is-${col}` : ''), px(id), py(id), R, nd.value);
      const names = ptr.get(JSON.stringify(id)) || [];
      if (names.length) circles += `<text class="t-ptr" data-p="${esc(names[0])}" x="${px(id) + R + 4}" y="${py(id) - R + 4}">${esc(names.join(', '))}</text>`;
      const lab = f.labels && (f.labels[id] ?? f.labels[String(id)]);
      if (lab !== undefined && lab !== null) circles += `<text class="t-lab" x="${px(id)}" y="${py(id) + R + 14}">${esc(fmt(lab))}</text>`;
    });
    const w = PAD * 2 + (order - 1) * DX + 30, h = PAD * 2 + maxDepth * DY + 24;
    return `<svg class="t-svg" viewBox="0 0 ${w} ${h}" style="max-width:${w}px">${edges}${circles}</svg>`;
  }

  function renderGraph(f) {
    const g = f.graph || {};
    const ids = g.nodes || [];
    const n = ids.length, W = 360, H = 260, R = 18;
    const twin = new Set((g.edges || []).map(([a, b]) => JSON.stringify([a, b])));
    const P = {};
    ids.forEach((id, i) => {
      const given = g.pos && g.pos[id];
      if (given) P[id] = { x: 30 + given[0] * (W - 60), y: 30 + given[1] * (H - 60) };
      else { const a = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(n, 1); P[id] = { x: W / 2 + Math.cos(a) * (W / 2 - 40), y: H / 2 + Math.sin(a) * (H / 2 - 36) }; }
    });
    const ptr = pointerMap(f.pointers);
    let out = '';
    (g.edges || []).forEach((e, i) => {
      const [u, v] = e, w = f.weights ? f.weights[i] : e[2]; if (!P[u] || !P[v]) return;
      if (same(u, v)) { // a loop back to the same node
        const { x, y } = P[u];
        out += `<path class="gr-edge${has(f.edges, [u, v]) ? ' hot' : ''}" fill="none" d="M${x - 8} ${y - R} C${x - 26} ${y - R - 34} ${x + 26} ${y - R - 34} ${x + 8} ${y - R - 3}"${g.directed ? ' marker-end="url(#gah)"' : ''}/>`;
        if (w !== undefined && w !== null) out += `<text class="gr-w" x="${x}" y="${y - R - 28}">${esc(fmt(w))}</text>`;
        return;
      }
      const hot = has(f.edges, [u, v]) || (!g.directed && has(f.edges, [v, u]));
      const dx = P[v].x - P[u].x, dy = P[v].y - P[u].y, len = Math.hypot(dx, dy) || 1;
      const x2 = P[v].x - (dx / len) * (R + 3), y2 = P[v].y - (dy / len) * (R + 3);
      const off = g.directed && twin.has(JSON.stringify([v, u])) ? 6 : 0, ox = (dy / len) * off, oy = (-dx / len) * off; // both directions: two lines side by side
      out += `<line class="gr-edge${hot ? ' hot' : ''}" x1="${P[u].x + ox}" y1="${P[u].y + oy}" x2="${(g.directed ? x2 : P[v].x) + ox}" y2="${(g.directed ? y2 : P[v].y) + oy}"${g.directed ? ' marker-end="url(#gah)"' : ''}/>`;
      if (w !== undefined && w !== null) out += `<text class="gr-w" x="${P[u].x + dx * 0.45 + (dy / len) * (9 + off + fmt(w).length)}" y="${P[u].y + dy * 0.45 - (dx / len) * (9 + off) + 4}">${esc(fmt(w))}</text>`;
    });
    ids.forEach(id => {
      const cls = has(f.highlight, id) ? 'hl' : has(f.done, id) ? 'done' : has(f.visited, id) ? 'visited' : '';
      out += nodeShape(cls, P[id].x, P[id].y, R, id);
      const lab = f.labels && (f.labels[id] ?? f.labels[String(id)]);
      if (lab !== undefined && lab !== null) out += `<text class="t-lab" x="${P[id].x}" y="${P[id].y + R + 14}">${esc(fmt(lab))}</text>`;
      const names = ptr.get(JSON.stringify(id)) || [];
      if (names.length) out += `<text class="t-ptr" data-p="${esc(names[0])}" x="${P[id].x + R + 3}" y="${P[id].y - R + 2}">${esc(names.join(', '))}</text>`;
    });
    return `<svg class="t-svg" viewBox="0 0 ${W} ${H}" style="max-width:${W}px">
      <defs><marker id="gah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,0 L10,5 L0,10 z" class="l-head"/></marker></defs>${out}</svg>`;
  }

  /* Points on a plane, y up. lines join points by index; sweep is the x of a vertical line. */
  function renderPoints(f, anim) {
    const pts = anim.input || [], xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    const x0 = Math.min(...xs), y0 = Math.min(...ys), sx = Math.max(...xs) - x0 || 1, sy = Math.max(...ys) - y0 || 1;
    const K = Math.min(330 / sx, 240 / sy), PAD = 30, W = sx * K + PAD * 2, H = sy * K + PAD * 2;
    const X = v => PAD + (v - x0) * K, Y = v => H - PAD - (v - y0) * K, ptr = pointerMap(f.pointers);
    const seg = (l, c) => `<line class="gr-edge${c}" x1="${X(pts[l[0]][0])}" y1="${Y(pts[l[0]][1])}" x2="${X(pts[l[1]][0])}" y2="${Y(pts[l[1]][1])}"/>`;
    let out = `<rect class="pt-plane" x="2" y="2" width="${W - 4}" height="${H - 4}" rx="10"/>`;
    if (typeof f.sweep === 'number') out += `<line class="pt-sweep" x1="${X(f.sweep)}" y1="6" x2="${X(f.sweep)}" y2="${H - 6}"/>`;
    out += (f.lines || []).map(l => seg(l, '')).join('') + (f.edges || []).map(l => seg(l, ' hot')).join('');
    pts.forEach((p, i) => {
      const cls = has(f.highlight, i) ? 'hl' : has(f.done, i) ? 'done' : has(f.visited, i) ? 'visited' : '';
      const x = X(p[0]), y = Y(p[1]), names = ptr.get(JSON.stringify(i)) || [], lab = f.labels && f.labels[String(i)];
      out += `<circle class="t-node pt ${cls}" cx="${x}" cy="${y}" r="8"/><text class="t-lab" x="${x}" y="${y + 21}">${esc(lab !== undefined && lab !== null ? fmt(lab) : `${p[0]},${p[1]}`)}</text>`;
      if (names.length) out += `<text class="t-ptr" data-p="${esc(names[0])}" x="${x + 11}" y="${y - 7}">${esc(names.join(', '))}</text>`;
    });
    return `<svg class="t-svg" viewBox="0 0 ${W} ${H}" style="max-width:${W}px">${out}</svg>`;
  }

  function renderIntervals(f) {
    const iv = f.intervals || [];
    if (!iv.length) return '<p class="muted">No intervals</p>';
    const lo = Math.min(...iv.map(x => x[0])), hi = Math.max(...iv.map(x => x[1]));
    const span = Math.max(hi - lo, 1), W = 340, ROW = 26, L = 44;
    let out = '';
    iv.forEach((x, i) => {
      const x1 = L + ((x[0] - lo) / span) * W, x2 = L + ((x[1] - lo) / span) * W, y = 10 + i * ROW;
      const cls = has(f.highlight, i) ? 'hl' : has(f.done, i) ? 'done' : '';
      out += `<text class="iv-lab" x="${L - 8}" y="${y + 13}">${i}</text><rect class="iv-bar ${cls}" x="${x1}" y="${y}" width="${Math.max(x2 - x1, 4)}" height="18" rx="5"/>
        <text class="iv-txt" x="${x1 + 4}" y="${y + 13}">${esc(fmt(x[0]))}–${esc(fmt(x[1]))}</text>`;
    });
    const h = 20 + iv.length * ROW;
    return `<svg class="t-svg" viewBox="0 0 ${W + L + 16} ${h}" style="max-width:${W + L + 16}px">${out}</svg>`;
  }

  const RENDER = { array: renderArray, bits: renderBits, grid: renderGrid, dp: renderDp, 'linked-list': renderList, tree: renderTree, graph: renderGraph, intervals: renderIntervals, points: renderPoints };

  /* ---------- side panels ---------- */
  function sidePanels(f) {
    const parts = [], name = (key, usual) => (f.names && f.names[key] ? esc(f.names[key]) : usual);
    if (f.vars && Object.keys(f.vars).length) parts.push(`<div class="s-box"><h5>Variables</h5><div class="s-vars">${Object.entries(f.vars).map(([k, v]) => `<span class="s-var"><b>${esc(k)}</b> = ${esc(fmt(v))}</span>`).join('')}</div></div>`);
    if (Array.isArray(f.stack)) parts.push(`<div class="s-box"><h5>${name('stack', 'Stack <span class="muted">(top first)</span>')}</h5><div class="s-stack">${f.stack.length ? f.stack.slice().reverse().map(v => `<span class="s-item">${esc(fmt(v))}</span>`).join('') : '<span class="muted small">empty</span>'}</div></div>`);
    if (Array.isArray(f.queue)) parts.push(`<div class="s-box"><h5>${name('queue', 'Queue <span class="muted">(front first)</span>')}</h5><div class="s-queue">${f.queue.length ? f.queue.map(v => `<span class="s-item">${esc(fmt(v))}</span>`).join('') : '<span class="muted small">empty</span>'}</div></div>`);
    if (Array.isArray(f.heap)) {
      const sorted = f.heap.slice().sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
      const numeric = f.heap.every(v => typeof v === 'number');
      const items = numeric ? f.heap.slice().sort((a, b) => a - b) : sorted;
      parts.push(`<div class="s-box"><h5>${name('heap', 'Heap <span class="muted">(smallest first)</span>')}</h5><div class="s-queue">${items.length ? items.map(v => `<span class="s-item">${esc(fmt(v))}</span>`).join('') : '<span class="muted small">empty</span>'}</div></div>`);
    }
    if (f.map && typeof f.map === 'object') parts.push(`<div class="s-box"><h5>${name('map', 'Map')}</h5><div class="s-map">${Object.keys(f.map).length ? Object.entries(f.map).map(([k, v]) => `<span class="s-kv"><b>${esc(k)}</b>${v === true ? '' : ` → ${esc(fmt(v))}`}</span>`).join('') : '<span class="muted small">empty</span>'}</div></div>`);
    if (f.output !== undefined && f.output !== null) parts.push(`<div class="s-box"><h5>${name('output', 'Answer so far')}</h5><code class="s-out">${esc(fmt(f.output))}</code></div>`);
    return parts.join('');
  }

  /* ---------- update in place: boxes stay, pointers slide, changed values pop ---------- */
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  function morph(from, to, changed) {
    if (from.nodeType !== to.nodeType || from.nodeName !== to.nodeName) { from.replaceWith(to); return; }
    if (from.nodeType === 3) {
      if (from.nodeValue !== to.nodeValue) { from.nodeValue = to.nodeValue; if (from.parentElement) changed.add(from.parentElement); }
      return;
    }
    if (from.nodeType !== 1) return;
    [...from.attributes].forEach(a => { if (!to.hasAttribute(a.name)) from.removeAttribute(a.name); });
    [...to.attributes].forEach(a => { if (from.getAttribute(a.name) !== a.value) from.setAttribute(a.name, a.value); });
    const old = [...from.childNodes], now = [...to.childNodes];
    now.forEach((n, i) => { if (old[i]) morph(old[i], n, changed); else from.appendChild(n); });
    old.slice(now.length).forEach(n => n.remove());
  }

  function update(box, html, animate) {
    const next = document.createElement('div');
    next.innerHTML = html;
    const where = new Map([...box.querySelectorAll('[data-p]')].map(p => [p.dataset.p, p.getBoundingClientRect()]));
    const target = box.cloneNode(false), changed = new Set();
    target.append(...next.childNodes);
    morph(box, target, changed);
    if (!animate || calm()) return;
    box.querySelectorAll('[data-p]').forEach(p => {
      const was = where.get(p.dataset.p), is = p.getBoundingClientRect();
      if (!was) { p.animate([{ opacity: 0 }, { opacity: 1 }], 220); return; }
      const svg = p.ownerSVGElement;
      const k = (svg ? svg.getBoundingClientRect().width / svg.viewBox.baseVal.width : is.width / p.offsetWidth) || 1;
      const dx = (was.left - is.left) / k, dy = (was.top - is.top) / k;
      if (Math.abs(dx) + Math.abs(dy) > 1) p.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.3,.7,.3,1)' });
    });
    changed.forEach(n => { if (n.matches('.a-cell, .g-cell, .dp td, .s-out')) n.animate([{ transform: 'scale(1.22)' }, { transform: 'none' }], { duration: 320, easing: 'ease-out' }); });
  }

  window.Anim = {
    frames, sidePanels, update, parseTree,
    render: (f, anim) => (RENDER[anim.kind] || renderArray)(f, anim),
  };
})();
