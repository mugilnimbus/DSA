/* DSA Explorer app: data loading, routing and pattern pages. The home map is js/map.js.
   Routes: #/ (home map) and #/n/<id> (node page).
   Over http(s) the data comes from data/tree.json, nodes/index.json and nodes/<id>.json.
   Opened as a file (file://), browsers block fetch, so it loads data.js instead (written by pipeline/bundle.py). */
(function () {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const view = $('#view');
  const IS_FILE = location.protocol === 'file:';

  /* ================================================================ data */
  const D = { tree: null, byId: new Map(), written: new Set(), nodeCache: new Map(), leaves: [], narration: {} };

  function loadScript(src) {
    return new Promise((ok, fail) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => fail(new Error(`Could not load ${src}`)); document.head.appendChild(s); });
  }
  async function getJson(url) {
    const r = await fetch(url, { cache: 'no-cache' });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
    return r.json();
  }

  function indexTree(node, parent, depth) {
    const entry = { node, parent, depth, path: parent ? [...D.byId.get(parent.id).path, node.id] : [node.id] };
    D.byId.set(node.id, entry);
    if (node.kind === 'pattern') D.leaves.push(node.id);
    (node.children || []).forEach(c => indexTree(c, node, depth + 1));
  }

  async function loadAll() {
    let tree, written, narration;
    if (IS_FILE) {
      await loadScript('data.js');
      tree = window.DSA_DATA.tree; written = Object.keys(window.DSA_DATA.nodes || {});
      narration = window.DSA_DATA.narration;
    } else {
      tree = await getJson('data/tree.json');
      [written, narration] = await Promise.all(['nodes/index.json', 'data/narration.json'].map(u => getJson(u).catch(() => null)));
    }
    D.tree = tree;
    indexTree(tree, null, 0);
    D.written = new Set(written || []);
    D.narration = narration || {};
  }

  async function loadNode(id) {
    if (D.nodeCache.has(id)) return D.nodeCache.get(id);
    let n = null;
    if (IS_FILE) n = (window.DSA_DATA.nodes || {})[id] || null;
    else if (D.written.has(id)) n = await getJson(`nodes/${encodeURIComponent(id)}.json`);
    D.nodeCache.set(id, n);
    return n;
  }

  const title = id => (D.byId.get(id) ? D.byId.get(id).node.title : id);
  const href = id => `#/n/${id}`;

  /* ================================================================ chrome */
  function setProgress() {
    const total = D.leaves.length, done = D.leaves.filter(id => D.written.has(id)).length;
    const chip = $('#progress');
    chip.innerHTML = `<span class="mark idle"></span><b>${done}</b> of ${total} pages written`;
    chip.hidden = done === total;
  }

  function fillSearch() {
    const box = $('#cmd-entries');
    box.innerHTML = '';
    D.byId.forEach(({ node, path }) => {
      const b = document.createElement('button');
      const where = path.slice(1, -1).map(title).join(' › ') || 'Home';
      const extra = (node.seed_problems || []).join(', ');
      // Hint text is also searched, so problem names find their pattern.
      b.dataset.cmd = `${esc(node.title)}|${esc(where)}${extra ? ' · ' + esc(extra) : ''}|${href(node.id)}`;
      box.appendChild(b);
    });
  }

  /* ================================================================ home: the metro map (js/map.js) */
  const store = {
    get(k, d) { try { return JSON.parse(sessionStorage.getItem('dsa.' + k)) ?? d; } catch { return d; } },
    set(k, v) { try { sessionStorage.setItem('dsa.' + k, JSON.stringify(v)); } catch { /* private mode */ } },
  };
  const seen = new Set((() => { try { return JSON.parse(localStorage.getItem('dsa.seen')) || []; } catch { return []; } })());
  function markSeen(id) { seen.add(id); try { localStorage.setItem('dsa.seen', JSON.stringify([...seen])); } catch { /* private mode */ } }

  function countPatterns(node) { return (node.kind === 'pattern' && D.written.has(node.id) ? 1 : 0) + (node.children || []).reduce((s, c) => s + countPatterns(c), 0); }

  function renderHome() {
    view.className = 'view home';
    view.innerHTML = `<div id="map"></div>
      <section class="home-howto main-inner narrow">
        <div class="part"><h2>Where does a problem belong?</h2>
          <p class="muted">${esc(D.tree.overview)}</p>
          <div class="choose">${D.tree.choose.map(([sig, id]) => `<a class="choose-row" href="${href(id)}"><span>${esc(sig)}</span><span class="choose-to">${esc(title(id))} →</span></a>`).join('')}</div>
        </div>
      </section>`;
    DsaMap.mount($('#map'), { tree: D.tree, written: D.written, seen, store, href, load: loadNode, seconds: id => (D.narration[id] || {}).seconds, watch: id => Reel.open(id, reels) });
  }

  /* ================================================================ node pages */
  function crumbs(id) {
    const path = D.byId.get(id).path;
    return `<nav class="crumb" aria-label="Breadcrumbs">${path.slice(0, -1).map(p => `<a href="${p === D.tree.id ? '#/' : href(p)}">${esc(title(p))}</a>`).join('<span aria-hidden="true"> › </span>')}</nav>`;
  }

  function siblingsNav(id) {
    const i = D.leaves.indexOf(id); if (i < 0) return '';
    const prev = D.leaves[i - 1], next = D.leaves[i + 1];
    return `<nav class="pn" aria-label="Previous and next pattern">
      ${prev ? `<a href="${href(prev)}"><span class="pn-dir">Previous</span>← ${esc(title(prev))}</a>` : '<span></span>'}
      ${next ? `<a class="pn-next" href="${href(next)}"><span class="pn-dir">Next</span>${esc(title(next))} →</a>` : ''}</nav>`;
  }

  const PY_KW = new Set('False None True and as assert break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield'.split(' '));
  const PY_BI = new Set('len range enumerate zip min max sum sorted list dict set tuple int str float abs map filter any all reversed print isinstance'.split(' '));
  function highlightPy(code) {
    const re = /(#[^\n]*)|("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(\b\d+(?:\.\d+)?\b)|([A-Za-z_]\w*)|([\s\S])/g;
    let out = '', m, prevDef = false;
    while ((m = re.exec(code))) {
      if (m[1]) out += `<span class="c">${esc(m[1])}</span>`;
      else if (m[2]) out += `<span class="s">${esc(m[2])}</span>`;
      else if (m[3]) out += `<span class="n">${m[3]}</span>`;
      else if (m[4]) {
        const w = m[4];
        if (prevDef) { out += `<span class="f">${w}</span>`; prevDef = false; }
        else if (PY_KW.has(w)) { out += `<span class="k">${w}</span>`; prevDef = w === 'def' || w === 'class'; }
        else if (PY_BI.has(w)) out += `<span class="b">${w}</span>`;
        else out += w;
      } else out += esc(m[5]);
    }
    return out;
  }

  function linkChips(ids) {
    return ids.filter(id => D.byId.has(id)).map(id => `<a href="${href(id)}" data-hint="${esc(D.byId.get(id).node.summary)}">${esc(title(id))}</a>`).join('<span class="sep" aria-hidden="true">·</span>');
  }

  function renderGroup(entry) {
    const n = entry.node;
    view.className = 'view';
    view.innerHTML = `<div class="main-inner narrow">
      <header class="doc-head">${crumbs(n.id)}<h1>${esc(n.title)}</h1><p class="meta-line">${countPatterns(n)} patterns in this branch</p></header>
      <p class="lead">${esc(n.overview || n.summary)}</p>
      <section class="part"><h2>Which one fits your problem?</h2>
        <div class="choose">${(n.choose || []).map(([sig, id]) => `<a class="choose-row" href="${href(id)}"><span>${esc(sig)}</span><span class="choose-to">${esc(title(id))} →</span></a>`).join('')}</div>
      </section>
      <section class="part"><h2>In this branch</h2>
        <div class="toc-list">${(n.children || []).map(c => childItem(c)).join('')}</div>
      </section>
    </div>`;
  }

  function childItem(c) {
    const kidCount = c.kind === 'group' ? `${countPatterns(c)} patterns` : (c.children ? `+ ${c.children.length} deeper` : '');
    const mark = c.kind === 'pattern' && !D.written.has(c.id) ? ' <span class="muted small">(not written yet)</span>' : '';
    return `<a class="toc-row" href="${href(c.id)}"><span class="toc-name">${esc(c.title)}${mark}</span><span class="toc-sum">${esc(c.summary)}</span>${kidCount ? `<span class="toc-end">${kidCount}</span>` : ''}</a>`;
  }

  function renderUnwritten(entry) {
    const n = entry.node;
    view.className = 'view';
    view.innerHTML = `<div class="main-inner narrow">
      <header class="doc-head">${crumbs(n.id)}<h1>${esc(n.title)}</h1></header>
      <p class="lead">${esc(n.summary)}</p>
      <div class="card empty-card">
        <span class="mark idle"></span>
        <div><h4>This page has not been written yet</h4>
        <p class="muted small">It will show the core problem, the general solution with a step-by-step animation, and the classic problems. It appears once the generator writes <code>nodes/${esc(n.id)}.json</code> and it passes the checker.</p></div>
      </div>
      ${n.seed_problems ? `<section class="part"><h2>Problems it will cover</h2><ul class="plain">${n.seed_problems.map(p => `<li>${esc(p)}</li>`).join('')}</ul></section>` : ''}
      ${n.children ? `<section class="part"><h2>Deeper in this pattern</h2><div class="toc-list">${n.children.map(childItem).join('')}</div></section>` : ''}
      ${siblingsNav(n.id)}
    </div>`;
  }

  /* What the reel player needs to move from one pattern to the next. */
  const reels = {
    get ids() { return D.leaves.filter(id => D.written.has(id) && D.narration[id]); },
    title,
    async load(id) {
      const d = await loadNode(id), g = d.general_solution;
      return { id, title: d.title, anim: g.animation, reel: D.narration[id], time: g.complexity.time, space: g.complexity.space };
    },
    onclose(id) { if (location.hash !== href(id)) location.hash = href(id); }, // land on the page of the last video
  };

  function renderPattern(entry, d) {
    const n = entry.node, cp = d.core_problem, gs = d.general_solution, t = gs.template, cx = gs.complexity;
    const told = D.narration[n.id];
    markSeen(n.id);
    view.className = 'view';
    view.innerHTML = `<div class="main-inner narrow">
      <header class="doc-head">${crumbs(n.id)}<h1>${esc(d.title)}</h1>
        <p class="meta-line"><span data-hint="Time cost of the template, n = input size."><code>${esc(cx.time)}</code> time</span><span aria-hidden="true">·</span><span data-hint="Extra memory the template uses, beyond the input."><code>${esc(cx.space)}</code> extra space</span></p></header>
      <p class="lead">${esc(d.summary)}</p>
      ${told ? `<button class="watch" data-watch><span class="watch-play"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l11 7-11 7z"/></svg></span><span><b>Watch the explanation</b><span class="watch-time">${Math.floor(told.seconds / 60)}:${String(Math.round(told.seconds % 60)).padStart(2, '0')} · with voice</span></span></button>` : ''}
      <nav class="toc" aria-label="On this page"><a href="#s1" data-jump><span>I</span>Core problem</a><a href="#s2" data-jump><span>II</span>General solution</a><a href="#s3" data-jump><span>III</span>Classic problems</a></nav>

      <section class="part" id="s1"><p class="part-no">Part I</p><h2>Core problem</h2>
        <p>${esc(cp.what_it_solves)}</p>
        ${cp.used_in ? `<h4>Where it is used</h4>
        <ul class="signals">${cp.used_in.map(u => `<li><b>${esc(u.where)}.</b> ${esc(u.how)}</li>`).join('')}</ul>` : ''}
        <h4>Signals in the problem statement</h4>
        <ul class="signals">${cp.signals.map(s => `<li>${esc(s)}</li>`).join('')}</ul>
        <h4>Without this pattern</h4>
        <p class="muted">${esc(cp.brute_force)}</p>
      </section>

      <section class="part" id="s2"><p class="part-no">Part II</p><h2>General solution</h2>
        <p>${esc(gs.idea)}</p>
        <h4>What the code keeps</h4><dl class="state">${gs.state.map(s => `<dt><code>${esc(s.name)}</code></dt><dd>${esc(s.meaning)}</dd>`).join('')}</dl>
        <h4>Steps</h4><ol class="steps">${gs.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
        <h4>Code template</h4>
        <div class="code"><div class="code-head"><span class="small muted">Python</span><button class="btn sm ghost" data-copy-code>Copy</button></div>
          <pre><code>${highlightPy(t.code)}</code></pre>
          <div class="code-foot small"><code>${esc(t.sample_call)}</code> <span class="muted">returns</span> <code>${esc(JSON.stringify(t.expected))}</code></div></div>
        ${t.walkthrough ? `<h4>What each part does</h4>
        <dl class="walk">${t.walkthrough.map(w => `<dt><code>${highlightPy(w.code)}</code></dt><dd>${esc(w.why)}</dd>`).join('')}</dl>` : ''}
        <h4>Complexity</h4>
        <dl class="cx"><dt>Time</dt><dd><code>${esc(cx.time)}</code></dd><dt>Extra space</dt><dd><code>${esc(cx.space)}</code></dd></dl>
        <p class="muted why">${esc(cx.why)}</p>
        <h4>Pitfalls</h4>
        <ul class="pitfalls">${gs.pitfalls.map(p => `<li>${esc(p)}</li>`).join('')}</ul>
      </section>

      <section class="part" id="s3"><p class="part-no">Part III</p><h2>Classic problems</h2>
        <ol class="probs">${d.problems.map(p => `<li><p class="prob-name">${esc(p.name)} <span class="muted small">${esc(p.source)}</span></p><p class="prob-how">${esc(p.how)}</p></li>`).join('')}</ol>
      </section>

      ${n.children ? `<section class="part"><h2>Deeper in this pattern</h2><div class="toc-list">${n.children.map(childItem).join('')}</div></section>` : ''}
      <section class="part related"><h2>Related patterns</h2><p class="rel-links">${linkChips(d.related)}</p></section>
      ${siblingsNav(n.id)}
    </div>`;
    if (told) {
      Reel.warm(told.audio);
      $('[data-watch]', view).addEventListener('click', () => Reel.open(n.id, reels));
    }
    $('[data-copy-code]', view).addEventListener('click', () => {
      navigator.clipboard.writeText(t.code).then(() => Kit.toast('Code copied'), () => Kit.toast('Copy failed: select the code and copy it by hand'));
    });
  }

  function renderError(msg) {
    view.className = 'view';
    view.innerHTML = `<div class="main-inner"><div class="card empty-card"><span class="mark bad"></span><div><h4>Could not show this page</h4><p class="muted small">${esc(msg)}</p>
      <p class="small">${IS_FILE ? 'Opened as a file: run <code>uv run python pipeline/bundle.py</code> to write <code>data.js</code>, then reload.' : 'Check that the server runs from the project folder, then'} <button class="link" onclick="location.reload()">reload</button>.</p></div></div></div>`;
  }

  /* ================================================================ router */
  let renderSeq = 0;
  async function route() {
    const seq = ++renderSeq;
    Reel.close();
    const m = location.hash.match(/^#\/n\/([a-z0-9-]+)/);
    if (!m) { document.title = 'DSA Explorer'; renderHome(); toTop(); return; }
    const entry = D.byId.get(m[1]);
    if (!entry) { renderError(`There is no pattern called "${m[1]}". Use search (Ctrl K) to find one.`); return; }
    document.title = `${entry.node.title} · DSA Explorer`;
    if (entry.node.kind === 'group') renderGroup(entry);
    else if (!D.written.has(entry.node.id)) renderUnwritten(entry);
    else {
      view.className = 'view';
      view.innerHTML = `<div class="main-inner narrow"><div class="skel" style="height:28px;width:40%"></div><div class="skel" style="height:220px"></div><div class="skel" style="height:420px"></div></div>`;
      try {
        const d = await loadNode(entry.node.id);
        if (seq !== renderSeq) return;
        d ? renderPattern(entry, d) : renderUnwritten(entry);
      } catch (err) { if (seq === renderSeq) renderError(err.message); }
    }
    toTop();
  }
  function toTop() { view.scrollTop = 0; window.scrollTo(0, 0); }

  view.addEventListener('click', e => {
    const j = e.target.closest('[data-jump]'); if (!j) return;
    e.preventDefault(); const t = document.getElementById(j.getAttribute('href').slice(1)); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  (async function start() {
    try { await loadAll(); } catch (err) { renderError(err.message); return; }
    setProgress(); fillSearch();
    window.addEventListener('hashchange', route);
    route();
  })();
})();
