/* Scenes: small moving pictures for the real-life part of a video, where no data structure is on screen yet.
   A scene is written in data/narration.txt as "& kind part | part" above the line it belongs to.
   Every scene is a function of time, so pausing, jumping and replaying always show the right picture.
   Exposes window.Scenes = { add(name, kind), html(scene, beat), tick(box, scene, seconds, beat) } where
     beat.all are all lines of the video, beat.at is the start of this one, and
     beat.cue(word, n) is the second at which the n-th such word of the line is said. */
(function () {
  'use strict';
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = s => parseFloat(String(s).replace(/,/g, ''));
  const show = n => Math.round(n).toLocaleString('en-US');
  const ease = x => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
  const pair = s => { const k = s.lastIndexOf('='); return [s.slice(0, k).trim(), s.slice(k + 1).trim()]; };
  const appear = (box, s, gap) => box.querySelectorAll('[data-in]').forEach((e, i) => {
    const x = ease((s - i * gap) / 0.45);
    e.style.opacity = x; e.style.transform = `translateY(${(1 - x) * 12}px)`;
  });
  const NAMES = 'Ada Ben Carl Dina Emma Finn Gita Hugo Ines Jon Kira Liam Maya Noah Olga Paul Rosa Sam Tara Uma Vera Will Yara Zoe'.split(' ');

  /* One way across the city that only goes right and down. The same n gives the same way. */
  function way(size, n) {
    let x = 0, y = 0, d = 'M10 10', r = (n * 7919 + 17) % 2147483647;
    const at = v => 10 + v * (300 / size);
    while (x < size || y < size) {
      r = (r * 48271) % 2147483647;
      if (y === size || (x < size && r % (2 * size - x - y) < size - x)) x++; else y++;
      d += `L${at(x).toFixed(1)} ${at(y).toFixed(1)}`;
    }
    return d;
  }

  const KINDS = {
    // big 3,000,000,000 | people use Facebook
    big: {
      html: ([n, label]) => `<div class="sc-big"><b style="font-size:${Math.min(42, 560 / n.length)}px"></b><span>${esc(label)}</span></div>`,
      tick(box, [n], s) { box.querySelector('b').textContent = s >= 1.6 ? n : show(num(n) * ease(s / 1.6)); },
    },
    // phone Sign in | Tom | Welcome back, Tom   (typed, then the answer)
    phone: {
      html: ([title]) => `<div class="sc-phone"><h4>${esc(title)}</h4><p class="sc-field"></p><p class="sc-go">Continue</p><p class="sc-ok"></p></div>`,
      tick(box, [, typed, answer], s) {
        const n = Math.floor(s / 0.22), done = s > typed.length * 0.22 + 0.7;
        box.querySelector('.sc-field').textContent = typed.slice(0, n) + (done || Math.floor(s * 3) % 2 ? '' : '|');
        box.querySelector('.sc-go').classList.toggle('on', s > typed.length * 0.22 + 0.35);
        const ok = box.querySelector('.sc-ok');
        ok.textContent = done ? answer : ''; ok.classList.toggle('on', done);
      },
    },
    // scan 1,000,000 | names checked every second | after 50 minutes: 3,000,000,000
    scan: {
      html: ([, label, end]) => `<div class="sc-scan"><ul>${'<li></li>'.repeat(5)}</ul><b></b><span>${esc(label)}</span><em data-end>${esc(end || '')}</em></div>`,
      tick(box, [rate], s) {
        const n = Math.floor(s * 9);
        box.querySelectorAll('li').forEach((e, i) => { e.textContent = NAMES[(n + i) % NAMES.length]; });
        box.querySelector('b').textContent = show(num(rate) * s);
        box.querySelector('[data-end]').style.opacity = ease((s - 3) / 0.5);
      },
    },
    // city 10 | 184,756 | shortest ways across     city 10     (one way, drawn slowly)
    city: {
      html([size, , label]) {
        const n = +size, at = v => 10 + v * (300 / n);
        let lines = '';
        for (let i = 0; i <= n; i++) lines += `M10 ${at(i)}H310M${at(i)} 10V310`;
        return `<div class="sc-city"><svg viewBox="0 0 320 320"><path class="st" d="${lines}"/><path class="wy" pathLength="1" d="${way(n, 3)}"/><circle cx="10" cy="10" r="8"/><circle class="to" cx="310" cy="310" r="8"/></svg>${label ? `<b></b><span>${esc(label)}</span>` : ''}</div>`;
      },
      tick(box, [size, count], s) {
        const w = box.querySelector('.wy');
        if (!count) { w.style.strokeDasharray = '1'; w.style.strokeDashoffset = 1 - ease(s / 2); return; }
        w.setAttribute('d', way(+size, Math.floor(s * 8) + 3));
        box.querySelector('b').textContent = show(num(count) * Math.pow(ease(s / 5), 2));
      },
    },
    // race Check every name = 3,000,000,000 | Compute the place = 1 or 2   (bars show the true proportion)
    race: {
      html: rows => `<div class="sc-race">${rows.map(pair).map(([a, v]) => `<div data-in><span>${esc(a)}</span><b>${esc(v)}</b><i><u></u></i></div>`).join('')}</div>`,
      tick(box, rows, s) {
        const v = rows.map(r => num(pair(r)[1]) || 0), top = Math.max(...v);
        appear(box, s, 0.7);
        box.querySelectorAll('u').forEach((e, i) => { e.style.width = `max(4px, ${(v[i] / top) * 100 * ease((s - i * 0.7) / 1.4)}%)`; });
      },
    },
    // turn Tom | 48 | Shelf 3
    turn: {
      html: parts => `<div class="sc-turn">${parts.map((p, i) => `<b data-in class="${i === parts.length - 1 ? 'last' : ''}">${esc(p)}</b>`).join('')}</div>`,
      tick(box, parts, s) { appear(box, s, 0.9); },
    },
    // bits M 01001101 | I 01001001
    bits: {
      html: rows => `<div class="sc-bits">${rows.map(r => { const [a, b] = r.split(/\s+/); return `<div data-in><b>${esc(a)}</b><span>${[...b].map(x => `<i>${x}</i>`).join('')}</span></div>`; }).join('')}</div>`,
      tick(box, rows, s) { appear(box, s, 0.6); },
    },
    // shrink letters.txt | letters.zip | 100 | 40
    shrink: {
      html: ([a]) => `<div class="sc-shrink"><div><i></i><i></i><i></i><i></i></div><b>${esc(a)}</b></div>`,
      tick(box, [a, b, from, to], s) {
        const x = ease((s - 1) / 1.6), size = +from + (to - from) * x, f = box.querySelector('div > div');
        f.style.transform = `scale(${Math.sqrt(size / from)})`; f.classList.toggle('on', x > 0.05);
        box.querySelector('b').textContent = x > 0.5 ? b : a;
      },
    },
    // uses Zip files | Photos | Web pages
    uses: {
      html: parts => `<div class="sc-uses">${parts.map(p => `<b data-in>${esc(p)}</b>`).join('')}</div>`,
      tick(box, parts, s) { appear(box, s, 0.7); },
    },
  };

  function read(scene) {
    const k = scene.indexOf(' ');
    return [KINDS[scene.slice(0, k)], scene.slice(k + 1).split('|').map(p => p.trim())];
  }
  window.Scenes = {
    add(name, kind) { KINDS[name] = kind; },
    html(scene, beat) { const [kind, parts] = read(scene); return kind.html(parts, beat); },
    tick(box, scene, seconds, beat) { const [kind, parts] = read(scene); kind.tick(box, parts, seconds, beat); },
  };
})();
