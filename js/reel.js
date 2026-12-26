/* The reel: one continuous spoken explanation, shown full screen in a tall frame like a phone video.
   The recorded track (audio/<id>.mp3) is the clock. On every screen refresh the player asks "what is
   being said now?" and shows the matching picture and caption, so sound and picture cannot drift.
   Nothing is generated here: tracks and word times are files made once by pipeline/voice.py.
   Exposes window.Reel = { open(id, source), close() } where source is
     { ids: [id...], load(id) -> Promise<{ id, title, anim, reel, time, space }>, onclose(id) }. */
(function () {
  'use strict';
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const ICON = {
    close: icon('M6 6l12 12M18 6L6 18'), play: icon('M8 5l11 7-11 7z'), up: icon('M6 15l6-6 6 6'), down: icon('M6 9l6 6 6-6'),
    voice: icon('M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11'),
    mute: icon('M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5'),
  };
  const PIECES = '.a-row:not(.a-aux .a-row) .a-cell, .g-cell, .dp td, .b-row, .l-node, .t-node, .iv-bar';
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* One audio element for every reel: a phone lets it keep playing once the first tap has started it. */
  const audio = new Audio();
  audio.preload = 'auto';
  const tracks = new Map(); // url -> Promise<playable url>
  function track(url) {
    // Held in memory, so jumping works even when the server cannot send parts of a file.
    if (!tracks.has(url)) {
      tracks.set(url, location.protocol === 'file:' ? Promise.resolve(url.split('?')[0])
        : fetch(url).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.blob(); }).then(b => URL.createObjectURL(b)).catch(e => { tracks.delete(url); throw e; }));
    }
    return tracks.get(url);
  }

  /* Captions of a few words each. A caption ends at a full stop, or when it gets long. */
  function captions(beats) {
    const out = [];
    beats.forEach((b, beat) => {
      let cur = null;
      b.words.forEach(([at, w], i) => {
        if (!cur) out.push(cur = { at, beat, words: [], size: 0 });
        cur.words.push([at, w]); cur.size += w.length + 1;
        const after = b.words[i + 1], lonely = after && /[.?!:]$/.test(after[1]); // never leave one word for the next caption
        if (/[.?!:]$/.test(w) || (!lonely && (cur.size > 26 || (/,$/.test(w) && cur.size > 14)))) cur = null;
      });
    });
    return out;
  }
  const lastBefore = (list, t) => { let k = 0; while (k + 1 < list.length && list[k + 1].at <= t) k++; return k; };

  let box = null, ui = {}, src = null, item = null, caps = [], fs = [], at = -1, capAt = -1, wordAt = -1, raf = 0, seq = 0, mark = -1, returnTo = null;

  function build() {
    box = document.createElement('div');
    box.className = 'reel';
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.tabIndex = -1;
    box.innerHTML = `<div class="reel-frame">
      <header class="reel-head"><div><p class="reel-chapter"></p><h2></h2></div>
        <button class="reel-btn" data-r="mute" aria-label="Sound"></button><button class="reel-btn" data-r="close" aria-label="Close">${ICON.close}</button></header>
      <div class="reel-scene"><div class="reel-stage"></div><div class="reel-cost" hidden></div><div class="reel-live" hidden></div></div>
      <div class="reel-side"><div></div></div>
      <p class="reel-cap"></p>
      <div class="reel-bar" role="slider" tabindex="0" aria-label="Position in the video" aria-valuemin="0"><i></i></div>
      <div class="reel-big" hidden>${ICON.play}</div>
      <div class="reel-end" hidden><button class="btn" data-r="again">Watch again</button><button class="btn primary" data-r="next"></button></div>
      </div>
      <nav class="reel-nav" aria-label="Other videos"><button class="reel-btn" data-r="prev" aria-label="Previous video">${ICON.up}</button><button class="reel-btn" data-r="next2" aria-label="Next video">${ICON.down}</button></nav>`;
    const $ = s => box.querySelector(s);
    ui = { frame: $('.reel-frame'), bar: $('.reel-bar'), fill: $('.reel-bar i'), chapter: $('.reel-chapter'), title: $('h2'), scene: $('.reel-scene'), stage: $('.reel-stage'),
      cost: $('.reel-cost'), live: $('.reel-live'), side: $('.reel-side > div'), cap: $('.reel-cap'), big: $('.reel-big'), end: $('.reel-end'), next: $('[data-r="next"]'), mute: $('[data-r="mute"]') };
    wire();
    document.body.appendChild(box);
  }

  /* ---------- picture ---------- */
  // Drawings keep their natural size; the whole scene is scaled to fit the frame.
  const html = f => Anim.render(f, item.anim).replace(/style="max-width:([\d.]+)px"/g, 'style="width:$1px;max-width:none"');
  function opening(f) { // before the first move: just the data, no pointers or marks
    return { ...f, pointers: null, highlight: null, window: null, done: null, cells: null, cell: null, deps: null, edges: null, aux_highlight: null, visited: null };
  }
  function fit() {
    if (!item) return;
    const m = document.createElement('div');
    m.className = 'reel-stage'; m.style.cssText = 'position:absolute;visibility:hidden;zoom:1';
    ui.scene.appendChild(m);
    let w = 1, h = 1;
    fs.forEach(f => { m.innerHTML = html(f); w = Math.max(w, m.scrollWidth); h = Math.max(h, m.scrollHeight); });
    m.remove();
    ui.stage.style.zoom = Math.max(0.45, Math.min(1.9, (ui.scene.clientWidth - 8) / w, (ui.scene.clientHeight - 8) / h)).toFixed(3);
  }
  function picture(k, animate) {
    const b = item.reel.beats[k], early = k < item.reel.beats.findIndex(x => !x.stage), f = early ? opening(fs[b.step]) : fs[b.step];
    Anim.update(ui.stage, html(f), animate);
    const side = early ? '' : Anim.sidePanels(f);
    Anim.update(ui.side, side, animate);
    for (let z = 1; z >= 0.6; z -= 0.08) { ui.side.style.zoom = z; if (ui.side.parentNode.scrollHeight <= ui.side.parentNode.clientHeight) break; }
    ui.chapter.textContent = /^uses /.test(b.scene) ? 'Where it is used' : b.stage || 'How it works';
    ui.frame.dataset.stage = (b.stage || 'steps').toLowerCase().replace(/\s+/g, '-');
    ui.live.hidden = !b.scene; ui.side.parentNode.hidden = !!b.scene;
    ui.cost.hidden = !!b.scene || b.stage !== 'The cost'; ui.stage.hidden = !!b.scene || !ui.cost.hidden;
    if (b.scene) {
      ui.live.innerHTML = Scenes.html(b.scene);
      ui.live.style.zoom = Math.max(0.5, Math.min(1.3, ui.scene.clientWidth / 350, ui.scene.clientHeight / (/^memory /.test(b.scene) ? 532 : 470))).toFixed(3);
    }
    mark = -1;
    if (animate && !calm() && !b.scene && (k === 0 || b.stage === 'The trick')) {
      ui.stage.querySelectorAll(PIECES).forEach((p, i) => p.animate(k === 0
        ? [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }]
        : [{ transform: 'none' }, { transform: 'translateY(-7px)' }, { transform: 'none' }], { duration: k === 0 ? 380 : 520, delay: i * 55, fill: 'backwards', easing: 'ease-out' }));
    }
  }
  /* "The slow way": one mark passes over the data again and again, a little faster each time. It shows
     repeated work and claims no number, because each pattern's slow way does a different thing. */
  function slowWay(t, b) {
    const parts = [...ui.stage.querySelectorAll(PIECES)];
    if (parts.length < 2) return;
    const s = Math.max(0, t - b.at), now = Math.floor(5 * s + 0.3 * s * s) % parts.length;
    if (now === mark) return;
    mark = now;
    parts.forEach((p, k) => p.classList.toggle('scan', k === now));
  }

  /* When the n-th "word" of a line is said, in seconds from the start of the line. */
  function cue(b, word, n) {
    const hits = b.words.filter(([, w]) => w.toLowerCase().replace(/[^a-z0-9]/g, '') === word);
    const hit = hits[(n || 1) - 1] || b.words[Math.floor(b.words.length * 0.6)];
    return Math.max(0, hit[0] - b.at);
  }

  /* What a scene may ask about its line. */
  function about(k) {
    const all = item.reel.beats;
    return { all, at: all[k].at, cue: (w, n) => cue(all[k], w, n), cueOf: (i, w, n) => cue(all[i], w, n) };
  }

  /* ---------- clock ---------- */
  function draw(t, animate) {
    const { beats, seconds } = item.reel;
    const k = lastBefore(beats, t), jump = Math.abs(k - at) > 1;
    if (k !== at) { at = k; picture(k, animate && !jump); }
    if (beats[k].scene) Scenes.tick(ui.live, beats[k].scene, calm() ? 60 : Math.max(0, t - beats[k].at), about(k));
    else if (beats[k].stage === 'The slow way' && !calm()) slowWay(t, beats[k]);
    const c = lastBefore(caps, t);
    if (c !== capAt) {
      capAt = c; wordAt = -1;
      ui.cap.innerHTML = caps[c].words.map(([, w]) => `<span>${esc(w)}</span>`).join(' ');
      if (animate && !calm()) ui.cap.animate([{ opacity: 0.2, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], 160);
    }
    let w = -1; caps[c].words.forEach(([s], i) => { if (s <= t + 0.03) w = i; });
    if (w !== wordAt) { wordAt = w; [...ui.cap.children].forEach((x, i) => { x.className = i === w ? 'now' : i < w ? 'said' : ''; }); }
    ui.fill.style.width = `${Math.min(100, (t / seconds) * 100)}%`;
    ui.bar.setAttribute('aria-valuenow', Math.round(t)); ui.bar.setAttribute('aria-valuemax', Math.round(seconds));
    ui.bar.setAttribute('aria-valuetext', `${Math.round(t)} of ${Math.round(seconds)} seconds`);
  }
  function tick() { if (!item) return; draw(audio.currentTime, true); raf = audio.paused ? 0 : requestAnimationFrame(tick); }
  function state() {
    ui.big.hidden = !audio.paused || audio.ended;
    ui.end.hidden = !audio.ended;
    ui.mute.innerHTML = audio.muted ? ICON.mute : ICON.voice;
    ui.mute.setAttribute('aria-pressed', String(!audio.muted));
    if (!audio.paused && !raf) raf = requestAnimationFrame(tick);
  }
  ['play', 'pause', 'ended', 'volumechange'].forEach(e => audio.addEventListener(e, () => { if (item) state(); }));
  audio.addEventListener('seeked', () => { if (item && audio.paused) { draw(audio.currentTime, false); state(); } });

  const play = () => audio.play().catch(() => { if (item) state(); }); // refused: the big play button shows
  const toggle = () => { if (audio.paused) play(); else audio.pause(); };
  const seek = t => { audio.currentTime = Math.max(0, Math.min(item.reel.seconds - 0.05, t)); if (!audio.paused) return; draw(audio.currentTime, false); };

  /* ---------- open, move, close ---------- */
  async function show(id) {
    const mine = ++seq;
    cancelAnimationFrame(raf); raf = 0;
    audio.pause();
    try {
      const next = await src.load(id);
      const url = await track(next.reel.audio);
      if (mine !== seq || !box) return;
      item = next; fs = Anim.frames(item.anim); caps = captions(item.reel.beats); at = capAt = wordAt = -1;
      box.setAttribute('aria-label', `${item.title}: video explanation`);
      ui.title.textContent = item.title;
      ui.cost.innerHTML = `<div><b>${esc(item.time)}</b><span>time</span></div><div><b>${esc(item.space)}</b><span>extra space</span></div>`;
      const n = src.ids.indexOf(id), after = src.ids[(n + 1) % src.ids.length];
      ui.next.textContent = `Next: ${src.title(after)}`;
      ui.end.hidden = true; ui.stage.innerHTML = ''; ui.side.innerHTML = '';
      fit();
      audio.src = url;
      draw(0, true);
      play();
      src.load(after).then(x => track(x.reel.audio)).catch(() => {}); // the next video starts without a wait
    } catch (e) {
      if (mine === seq && box) { ui.title.textContent = src.title(id); ui.cap.textContent = 'This video could not be loaded. Close it and try again.'; }
    }
  }
  function move(d) {
    const n = src.ids.indexOf(item.id);
    ui.frame.animate(calm() ? [] : [{ transform: 'none', opacity: 1 }, { transform: `translateY(${-d * 60}px)`, opacity: 0 }, { transform: `translateY(${d * 60}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], 380);
    show(src.ids[(n + d + src.ids.length) % src.ids.length]);
  }
  function open(id, source) {
    close(true);
    src = source; returnTo = document.activeElement;
    build(); document.documentElement.classList.add('reel-open');
    box.focus({ preventScroll: true });
    show(id);
  }
  function close(silent) {
    if (!box) return;
    seq++; cancelAnimationFrame(raf); raf = 0; audio.pause();
    const id = item && item.id, done = src.onclose;
    box.remove(); box = null; item = null; removeEventListener('resize', fit);
    document.documentElement.classList.remove('reel-open');
    if (returnTo && returnTo.isConnected) returnTo.focus({ preventScroll: true });
    if (silent !== true && id && done) done(id);
  }

  function wire() {
    const act = { mute: () => { audio.muted = !audio.muted; }, close: () => close(), again: () => { audio.currentTime = 0; play(); }, next: () => move(1), next2: () => move(1), prev: () => move(-1) };
    let from = null, swiped = false;
    box.addEventListener('click', e => {
      if (swiped) { swiped = false; return; }
      const b = e.target.closest('[data-r]');
      if (b && (item || b.dataset.r === 'close')) { act[b.dataset.r](); return; }
      if (item && !audio.ended && e.target.closest('.reel-frame') && !e.target.closest('.reel-bar')) toggle();
    });
    box.addEventListener('touchstart', e => { swiped = false; from = e.target.closest('.reel-bar') ? null : e.touches[0].clientY; }, { passive: true });
    box.addEventListener('touchend', e => {
      if (from === null || !item) return;
      const d = from - e.changedTouches[0].clientY; from = null;
      if (Math.abs(d) > 60) { swiped = true; setTimeout(() => { swiped = false; }, 400); move(d > 0 ? 1 : -1); }
    });
    let rolled = 0;
    box.addEventListener('wheel', e => { e.preventDefault(); if (item && Math.abs(e.deltaY) > 20 && Date.now() - rolled > 900) { rolled = Date.now(); move(e.deltaY > 0 ? 1 : -1); } }, { passive: false });
    const jump = e => { const r = ui.bar.getBoundingClientRect(); seek(((e.clientX - r.left) / r.width) * item.reel.seconds); };
    ui.bar.addEventListener('pointerdown', e => { if (!item) return; ui.bar.setPointerCapture(e.pointerId); jump(e); });
    ui.bar.addEventListener('pointermove', e => { if (item && ui.bar.hasPointerCapture(e.pointerId)) jump(e); });
    box.addEventListener('keydown', e => {
      const k = e.key;
      if (k === 'Escape') close();
      else if (k === 'Tab') { // keep focus inside the video
        const f = [...box.querySelectorAll('button, [tabindex="0"]')].filter(x => x.offsetParent), n = f.indexOf(document.activeElement);
        f[(n + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
      } else if (!item) return;
      else if (k === ' ' && !e.target.closest('button')) toggle();
      else if (k === 'ArrowRight') seek(audio.currentTime + 5);
      else if (k === 'ArrowLeft') seek(audio.currentTime - 5);
      else if (k === 'ArrowDown') move(1);
      else if (k === 'ArrowUp') move(-1);
      else if (k === 'm') act.mute();
      else return;
      e.preventDefault(); e.stopPropagation();
    });
    addEventListener('resize', fit);
  }

  window.Reel = { open, close: () => close(true), warm: url => track(url).catch(() => {}) };
})();
