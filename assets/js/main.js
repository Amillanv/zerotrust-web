/* ZEROTRUST — zerotrust-cli.com
   No dependencies, no network calls. Everything here runs locally. */
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const root = document.documentElement;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
  // An observer can report several changes at once, oldest first. Only the newest is true now.
  const latest = (entries) => entries[entries.length - 1];

  /* ── Theme: the brand's two swatches ───────────────────── */
  // Follows the system unless a swatch is picked; picking the system's own
  // scheme clears the override again.
  const THEME_KEY = 'zt-theme';
  const token = (name) => getComputedStyle(root).getPropertyValue(name).trim();   // a color from main.css
  const systemDark = matchMedia('(prefers-color-scheme: dark)');
  const activeTheme = () => root.dataset.theme || (systemDark.matches ? 'carbon' : 'chalk');
  const hero = $('#hero');
  let overHero = Boolean(hero);

  function paintChrome() {
    const theme = activeTheme();
    $$('[data-set-theme]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.setTheme === theme));
    });
    // Browser chrome matches whatever is under the bar: the hero, then the page.
    const meta = $('meta[name="theme-color"]');
    if (meta) meta.content = token(overHero ? '--hero-bg' : '--bg');
  }

  $$('[data-set-theme]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const theme = btn.dataset.setTheme;
      const matchesSystem = (theme === 'carbon') === systemDark.matches;
      try {
        if (matchesSystem) localStorage.removeItem(THEME_KEY);
        else localStorage.setItem(THEME_KEY, theme);
      } catch { /* storage unavailable: the choice lasts for this visit */ }
      if (matchesSystem) delete root.dataset.theme;
      else root.dataset.theme = theme;
      paintChrome();
    });
  });
  systemDark.addEventListener('change', paintChrome);

  /* ── Header: wears the hero's colors while the hero is on screen ── */
  const bar = $('.site-header');
  if (hero && bar && 'IntersectionObserver' in window) {
    new IntersectionObserver((entries) => {
      const entry = latest(entries);
      overHero = entry.isIntersecting;
      root.classList.toggle('past-hero', !overHero);
      paintChrome();
    }, { rootMargin: `-${bar.offsetHeight}px 0px 0px 0px` }).observe(hero);
  } else {
    overHero = false;
    root.classList.add('past-hero');
  }
  paintChrome();

  /* ── Copy buttons: status is a text label ──────────────── */
  const live = document.createElement('p');
  live.className = 'vh';
  live.setAttribute('role', 'status');
  document.body.append(live);

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      area.className = 'vh';
      document.body.append(area);
      area.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch { /* not supported */ }
      area.remove();
      return ok;
    }
  }

  $$('.copy').forEach((btn) => {
    const idle = btn.textContent;
    let timer;
    btn.addEventListener('click', async () => {
      const ok = await copyText(btn.dataset.copy);
      btn.textContent = ok ? '[ok]' : '[fail]';
      live.textContent = ok ? 'Copied to clipboard.' : 'Copy failed.';
      clearTimeout(timer);
      timer = setTimeout(() => { btn.textContent = idle; live.textContent = ''; }, 1500);
    });
  });

  /* ── Nav: mark the section in view ─────────────────────── */
  const navLinks = new Map($$('.nav a').map((a) => [a.hash.slice(1), a]));
  if ('IntersectionObserver' in window) {
    const spy = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        navLinks.forEach((a, id) => {
          if (id === entry.target.id) a.setAttribute('aria-current', 'true');
          else a.removeAttribute('aria-current');
        });
      }
    }, { rootMargin: '-40% 0px -59% 0px' });
    navLinks.forEach((_, id) => {
      const section = document.getElementById(id);
      if (section) spy.observe(section);
    });
  }

  /* ── Hero: a field of [0] that resolves into the text, then follows the pointer ── */
  if (hero) initHero(hero);

  function initHero(hero) {
    let rest = 0.03;                     // resting opacity of a mark; read from .field i in main.css
    const grid = document.createElement('div');
    grid.className = 'field-grid';
    $('.field', hero).append(grid);

    const REACH = 3;                     // rows over which the resting field thins out toward the text block
    const EDGE = 3;                      // rows over which a light dims as it reaches a line of text
    const OPEN = 0.9;                    // seconds the clearing takes to open after the entrance
    const blocks = $$('[data-type]', hero);   // text typed out of the field, top to bottom
    const type = $('.hero-type', hero);
    const foot = $('.props', hero);

    let cols = 0, rows = 0, cellW = 0, cellH = 0;
    let cells = [];
    let fast = new Float32Array(0);      // the light itself: bright, gone in a third of a second
    let slow = new Float32Array(0);      // the trace it leaves: faint, lingers for seconds
    let ring = new Float32Array(0);      // a passing ripple: over in a tenth of a second
    let shown = new Float32Array(0);     // what is painted right now
    let gone = new Uint8Array(0);        // cells the text has replaced
    let near = new Float32Array(0);      // how much of its resting brightness a cell keeps: 0 at the text, 1 away from it
    let aim = new Float32Array(0);       // where `near` is heading while the clearing opens
    let gain = new Float32Array(0);      // how bright a light can make a cell: lower right beside a line of text
    let soft = [];                       // the cells inside the clearing
    let opening = 1;                     // 0 -> 1 as the clearing opens
    const live = new Set();              // cells currently lit

    const probe = { x: 0, y: 0, tx: 0, ty: 0, on: false };   // the light; it glides after the pointer
    const ripples = [];
    let phase = 'waiting';               // waiting -> typing -> done
    let skip = false;
    let onScreen = true;

    // Each mark is an eye, and it shuts when it is seen: a mark that a light reaches turns
    // from [0] to [-], and opens again as the light leaves it.
    const SHUT_AT = 0.16;                // how lit a mark must be to shut
    const OPEN_AT = 0.12;                // ...and how dim before it opens again
    let closed = new Uint8Array(0);

    /* Geometry */

    function build() {
      const sample = document.createElement('i');
      grid.style.transform = '';
      grid.replaceChildren(sample);
      const size = sample.getBoundingClientRect();
      cellW = size.width;
      cellH = size.height;
      if (!cellW || !cellH || !blocks.length) return false;
      rest = parseFloat(getComputedStyle(sample).opacity) || rest;

      // A cell edge on the text's centre line keeps the carved space symmetrical;
      // a row edge on its first line puts every line of text on a row.
      const box = hero.getBoundingClientRect();
      const text = type.getBoundingClientRect();
      const first = blocks[0].getBoundingClientRect();
      const ox = ((text.left + text.width / 2 - box.left) % cellW) - cellW;
      const oy = ((first.top - box.top) % cellH) - cellH;
      cols = Math.ceil((box.width - ox) / cellW);
      rows = Math.ceil((box.height - oy) / cellH);
      grid.style.setProperty('--cols', cols);
      grid.style.transform = `translate(${ox}px, ${oy}px)`;

      const count = cols * rows;
      cells = Array.from({ length: count }, () => document.createElement('i'));
      fast = new Float32Array(count);
      slow = new Float32Array(count);
      ring = new Float32Array(count);
      shown = new Float32Array(count);
      gone = new Uint8Array(count);
      near = new Float32Array(count).fill(1);
      aim = new Float32Array(count).fill(1);
      gain = new Float32Array(count).fill(1);
      soft = [];
      opening = 1;
      closed = new Uint8Array(count);
      live.clear();
      ripples.length = 0;
      grid.replaceChildren(...cells);
      return true;
    }

    const inGrid = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows;

    function hide(c, r) {
      if (!inGrid(c, r)) return;
      const i = r * cols + c;
      if (gone[i]) return;
      gone[i] = 1;
      fast[i] = slow[i] = ring[i] = 0;
      live.delete(i);
      cells[i].classList.add('x');
    }

    // Rows behind the header bar and behind the properties stay empty.
    function clearEdges() {
      const origin = grid.getBoundingClientRect().top;
      const top = hero.getBoundingClientRect().top + parseFloat(getComputedStyle(hero).paddingTop);
      const bottom = foot ? foot.getBoundingClientRect().top - cellH * 0.5 : Infinity;
      for (let r = 0; r < rows; r++) {
        const y = origin + r * cellH;
        if (y < top - 1 || y + cellH > bottom) for (let c = 0; c < cols; c++) hide(c, r);
      }
    }

    // Where each line of text sits on the grid: its rows, and the cells it
    // needs cleared (the text plus at least half a cell of air either side).
    function measure() {
      const origin = grid.getBoundingClientRect();
      const lines = [];
      for (const block of blocks) {
        const box = block.getBoundingClientRect();
        const span = Math.round(parseFloat(getComputedStyle(block).lineHeight) / cellH) || 1;
        const range = document.createRange();
        range.selectNodeContents(block);
        const found = new Map();
        for (const rect of range.getClientRects()) {
          if (!rect.width) continue;
          const n = Math.floor(((rect.top + rect.bottom) / 2 - box.top) / (cellH * span));
          const line = found.get(n) ?? { left: Infinity, right: -Infinity };
          line.left = Math.min(line.left, rect.left);
          line.right = Math.max(line.right, rect.right);
          found.set(n, line);
        }
        const own = [...found].sort((a, b) => a[0] - b[0]).map(([n, { left, right }]) => {
          const from = Math.floor((left - origin.left) / cellW - 0.5);
          const to = Math.floor((right - origin.left) / cellW + 0.5);
          return { block, span, n, row: Math.round((box.top - origin.top) / cellH) + n * span, from, to, inkFrom: from, inkTo: to };
        });
        // A headline's lines keep their own widths; a paragraph clears as one shape.
        if (block.dataset.type === 'block' && own.length) {
          const from = Math.min(...own.map((line) => line.from));
          const to = Math.max(...own.map((line) => line.to));
          for (const line of own) { line.from = from; line.to = to; }
        }
        lines.push(...own);
      }
      return lines;
    }

    // The clear space follows the text, row by row. Blank rows between two
    // lines take the wider of the two, and there is a row of air above and below.
    function contour(lines) {
      const space = new Map();
      const widen = (r, from, to) => {
        const now = space.get(r);
        space.set(r, now ? [Math.min(now[0], from), Math.max(now[1], to)] : [from, to]);
      };
      lines.forEach((line, i) => {
        const next = lines[i + 1];
        const end = line.row + line.span;
        for (let r = line.row; r < end; r++) widen(r, line.from, line.to);
        const from = next ? Math.min(line.from, next.from) : line.from;
        const to = next ? Math.max(line.to, next.to) : line.to;
        for (let r = end; r < (next ? next.row : end + 1); r++) widen(r, from, to);
      });
      if (lines.length) widen(lines[0].row - 1, lines[0].from, lines[0].to);
      return space;
    }

    function carve(lines) {
      for (const [r, [from, to]] of contour(lines)) for (let c = from; c <= to; c++) hide(c, r);
    }

    // No edge around the text. At rest the marks thin out toward the text block
    // as a whole, so the words sit in one soft clearing rather than a cut-out.
    // Under a light they show right up to the lines themselves, dimming only
    // at the last step, so the pointer still finds marks inside the clearing.
    function soften(lines, animate) {
      if (!lines.length) return;
      const boxes = lines.map((line) => [line.from * cellW, line.row * cellH, (line.to + 1) * cellW, (line.row + line.span) * cellH]);
      const block = [
        Math.min(...boxes.map((box) => box[0])), Math.min(...boxes.map((box) => box[1])),
        Math.max(...boxes.map((box) => box[2])), Math.max(...boxes.map((box) => box[3])),
      ];
      const away = ([x0, y0, x1, y1], x, y) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1));
      const fade = (d, rowsOut) => {
        const t = Math.min(1, d / (cellH * rowsOut));
        return t * t * (3 - 2 * t);
      };
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const i = r * cols + c;
          if (gone[i]) continue;
          const x = (c + 0.375) * cellW, y = (r + 0.5) * cellH;   // the centre of the mark's ink
          let d = Infinity;
          for (const box of boxes) d = Math.min(d, away(box, x, y));
          gain[i] = 0.3 + 0.7 * fade(d, EDGE);
          aim[i] = fade(away(block, x, y), REACH);
          if (aim[i] < 1) soft.push(i);
        }
      }
      if (animate && onScreen && !reduceMotion.matches) {
        opening = 0;
        wake();
      } else {
        for (const i of soft) { near[i] = aim[i]; paint(i); }
      }
    }

    // A mark's brightness: its resting level, plus whatever light is on it.
    function paint(i, level = 0) {
      const base = rest * near[i];
      cells[i].style.opacity = level || near[i] < 1 ? (base + (gain[i] - base) * level).toFixed(4) : '';
    }

    /* Light */

    function glow(i, bright, trace = 0, flash = 0) {
      if (gone[i]) return;
      if (bright > fast[i]) fast[i] = bright;
      if (trace > slow[i]) slow[i] = trace;
      if (flash > ring[i]) ring[i] = flash;
      live.add(i);
    }

    // A small soft light centred on a point: one bright mark, a dim halo.
    function shine(x, y) {
      const reach = cellH * 3.5;
      const c0 = Math.max(0, Math.floor((x - reach) / cellW));
      const c1 = Math.min(cols - 1, Math.floor((x + reach) / cellW));
      const r0 = Math.max(0, Math.floor((y - reach) / cellH));
      const r1 = Math.min(rows - 1, Math.floor((y + reach) / cellH));
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const dx = (c + 0.375) * cellW - x;       // a mark's ink sits in the first 3 of its 4 characters
          const dy = (r + 0.5) * cellH - y;
          const q = (dx * dx + dy * dy) / (reach * reach);
          if (q < 1) glow(r * cols + c, (1 - q) ** 2.5);
        }
      }
    }

    // The light eases toward the pointer, so its motion is smooth however the
    // mouse moves, and marks every cell it passes through with a lasting trace.
    function follow(dt) {
      if (!probe.on) return;
      const ease = reduceMotion.matches ? 1 : 1 - Math.exp(-dt / 0.07);
      const x0 = probe.x, y0 = probe.y;
      probe.x += (probe.tx - x0) * ease;
      probe.y += (probe.ty - y0) * ease;
      const steps = Math.max(1, Math.ceil(Math.hypot(probe.x - x0, probe.y - y0) / (cellH * 0.5)));
      for (let n = 1; n <= steps; n++) {
        const x = x0 + ((probe.x - x0) * n) / steps;
        const y = y0 + ((probe.y - y0) * n) / steps;
        shine(x, y);
        const c = Math.floor(x / cellW), r = Math.floor(y / cellH);
        if (inGrid(c, r)) glow(r * cols + c, 0, 0.42);
      }
    }

    // A click sends a ring of light out through the field.
    function ripple(x, y) {
      if (reduceMotion.matches || !cellW) return;
      ripples.push({ x, y, r: 0, reach: Math.hypot(cols * cellW, rows * cellH) * 0.55 });
      wake();
    }

    function spread(dt) {
      const band = cellH * 1.4;
      for (let n = ripples.length - 1; n >= 0; n--) {
        const wave = ripples[n];
        wave.r += dt * 1000;
        const power = 1 - wave.r / wave.reach;
        if (power <= 0) { ripples.splice(n, 1); continue; }
        const outer = wave.r + band;
        const c0 = Math.max(0, Math.floor((wave.x - outer) / cellW));
        const c1 = Math.min(cols - 1, Math.floor((wave.x + outer) / cellW));
        const r0 = Math.max(0, Math.floor((wave.y - outer) / cellH));
        const r1 = Math.min(rows - 1, Math.floor((wave.y + outer) / cellH));
        for (let r = r0; r <= r1; r++) {
          for (let c = c0; c <= c1; c++) {
            const q = Math.abs(Math.hypot((c + 0.375) * cellW - wave.x, (r + 0.5) * cellH - wave.y) - wave.r) / band;
            if (q < 1) glow(r * cols + c, 0, 0, power ** 1.3 * (1 - q * q));
          }
        }
      }
    }

    // One loop drives every light. It only runs while something is lit.
    let raf = 0, then = 0;

    function wake() {
      if (raf || !onScreen) return;
      then = performance.now();
      raf = requestAnimationFrame(frame);
    }

    function frame(now) {
      const dt = Math.min(0.05, (now - then) / 1000);
      then = now;

      const fadeFast = Math.exp(-dt / 0.3), fadeSlow = Math.exp(-dt / 2.8), fadeRing = Math.exp(-dt / 0.085);
      for (const i of live) { fast[i] *= fadeFast; slow[i] *= fadeSlow; ring[i] *= fadeRing; }

      follow(dt);
      spread(dt);

      // The clearing around the text opens once, as the entrance finishes.
      if (opening < 1) {
        opening = Math.min(1, opening + dt / OPEN);
        const k = 1 - (1 - opening) ** 3;
        for (const i of soft) {
          near[i] = 1 + (aim[i] - 1) * k;
          if (live.has(i)) shown[i] = -1; else paint(i);
        }
      }

      for (const i of live) {
        const level = Math.max(fast[i], slow[i], ring[i]);
        // Seen, the eye shuts. Not during the entrance: there the marks are turning into text.
        if (closed[i] ? level < OPEN_AT : phase === 'done' && level > SHUT_AT) {
          closed[i] ^= 1;
          cells[i].classList.toggle('shut', Boolean(closed[i]));
        }
        if (level < 0.01) {
          fast[i] = slow[i] = ring[i] = shown[i] = 0;
          live.delete(i);
          paint(i);
        } else if (Math.abs(level - shown[i]) > 0.004) {
          shown[i] = level;
          paint(i, level);
        }
      }

      const busy = live.size || probe.on || ripples.length || opening < 1;
      raf = busy && onScreen ? requestAnimationFrame(frame) : 0;
    }

    /* The entrance */

    // Wrap every character in a span so it can appear on its own. Returns a
    // function that puts the original text nodes back, untouched.
    function split(block) {
      const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      const nodes = [];
      // Blank text between elements stays as it is: it shows nothing, and wrapped in a span
      // it would count as an item of a flex or grid container and move the layout.
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (node.data.trim() && !node.parentElement.closest('button')) nodes.push(node);
      }
      const undo = [];
      // A heading that types itself must not be "Y", then "Yo", for a screen reader. Its name
      // is the full sentence from the start, and the letters that appear are for the eye only.
      const heading = block.matches('h1, h2, h3');
      if (heading) {
        block.setAttribute('aria-label', block.textContent.replace(/\s+/g, ' ').trim());
        undo.push(() => block.removeAttribute('aria-label'));
      }
      for (const node of nodes) {
        const holder = document.createElement('span');
        if (heading) holder.setAttribute('aria-hidden', 'true');
        for (const char of node.data) {
          const ch = document.createElement('span');
          ch.className = 'ch';
          ch.textContent = char;
          holder.append(ch);
        }
        node.replaceWith(holder);
        undo.push(() => holder.replaceWith(node));
      }
      for (const btn of $$('button', block)) {
        btn.classList.add('ch');
        undo.push(() => btn.classList.remove('ch', 'v'));
      }
      return () => undo.forEach((fn) => fn());
    }

    // Which cell each character falls in, per line of its block.
    function mapChars(block) {
      const origin = grid.getBoundingClientRect();
      const top = block.getBoundingClientRect().top;
      const span = Math.round(parseFloat(getComputedStyle(block).lineHeight) / cellH) || 1;
      const byCell = new Map();
      for (const ch of $$('.ch', block)) {
        const rect = ch.getBoundingClientRect();
        if (!rect.width) continue;
        const n = Math.floor(((rect.top + rect.bottom) / 2 - top) / (cellH * span));
        const c = Math.floor((rect.left + rect.width / 2 - origin.left) / cellW);
        const key = `${n}:${c}`;
        if (!byCell.has(key)) byCell.set(key, []);
        byCell.get(key).push(ch);
      }
      return byCell;
    }

    async function play() {
      phase = 'typing';
      const undo = blocks.map(split);
      hero.classList.add('typing');

      const lines = measure();
      const space = contour(lines);
      const chars = new Map(blocks.map((block) => [block, mapChars(block)]));
      let cleared = lines.length ? lines[0].row - 1 : 0;      // first row not yet handled

      for (const [i, line] of lines.entries()) {
        // Each line clears its own rows and the blank rows above it; the last
        // one also takes the row of air underneath.
        const end = line.row + line.span;
        const band = [];
        for (let r = cleared; r < (i === lines.length - 1 ? end + 1 : end); r++) if (space.has(r)) band.push(r);
        cleared = end;

        const from = Math.min(...band.map((r) => space.get(r)[0]));
        const to = Math.max(...band.map((r) => space.get(r)[1]));
        const tick = line.span > 1 ? 26 : 12;
        const head = 3;                                        // how far the lit marks run ahead of the text

        for (let c = from; c <= to + 1; c++) {
          // The cell one step behind the cursor becomes text...
          const done = c - 1;
          if (done >= from) {
            for (const r of band) {
              const [a, b] = space.get(r);
              if (done >= a && done <= b) hide(done, r);
            }
            chars.get(line.block).get(`${line.n}:${done}`)?.forEach((ch) => ch.classList.add('v'));
          }
          // ...and the marks just ahead light up, about to turn.
          const lit = c + head - 1;
          if (lit >= line.inkFrom && lit <= line.inkTo) {
            for (let r = line.row; r < end; r++) if (inGrid(lit, r)) glow(r * cols + lit, 1);
            wake();
          }
          if (!skip && done >= line.inkFrom - 1 && done <= line.inkTo) await sleep(tick);
        }
        if (skip) break;
      }

      undo.forEach((fn) => fn());
      settle(!skip);
      // Sign off: a ring of light runs out from the text through the whole field.
      if (!skip) {
        const origin = grid.getBoundingClientRect();
        const text = type.getBoundingClientRect();
        ripple(text.left + text.width / 2 - origin.left, text.top + text.height / 2 - origin.top);
      }
    }

    // Final state: all text shown, the field cleared around it.
    function settle(animate = false) {
      phase = 'done';
      hero.classList.remove('typing');
      hero.classList.add('typed');
      layout(animate);
    }

    function layout(animate = false) {
      if (!build()) return;
      clearEdges();
      if (phase !== 'done') return;
      const lines = measure();
      carve(lines);
      soften(lines, animate);
    }

    /* Input */

    const local = (e) => {
      const origin = grid.getBoundingClientRect();
      return [e.clientX - origin.left, e.clientY - origin.top];
    };

    hero.addEventListener('pointermove', (e) => {
      if (!cellW) return;
      [probe.tx, probe.ty] = local(e);
      if (!probe.on) { probe.x = probe.tx; probe.y = probe.ty; probe.on = true; }
      wake();
    });
    const release = () => { probe.on = false; };
    hero.addEventListener('pointerleave', release);
    hero.addEventListener('pointercancel', release);
    hero.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') release(); });
    hero.addEventListener('pointerdown', (e) => {
      if (phase !== 'done' || e.target.closest('a, button')) return;
      ripple(...local(e));
    });

    if ('IntersectionObserver' in window) {
      new IntersectionObserver((entries) => {
        const entry = latest(entries);
        onScreen = entry.isIntersecting;
        if (onScreen && (live.size || probe.on || opening < 1)) wake();
      }).observe(hero);
    }

    let resizeTimer;
    let lastSize = `${hero.clientWidth}x${hero.clientHeight}`;
    new ResizeObserver(() => {
      const size = `${hero.clientWidth}x${hero.clientHeight}`;
      if (size === lastSize) return;
      lastSize = size;
      if (phase === 'typing') skip = true;   // a resize mid-entrance jumps to the end
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => { if (phase !== 'typing') layout(); }, 120);
    }).observe(hero);

    // Any sign of impatience ends the entrance at once.
    const hurry = () => { skip = true; };
    for (const kind of ['pointerdown', 'keydown', 'wheel', 'touchstart']) {
      addEventListener(kind, hurry, { once: true, passive: true });
    }

    // The field is there from the first frame; the entrance waits for Plex Mono,
    // because the grid is measured in its characters.
    layout();
    Promise.race([document.fonts?.ready, sleep(1500)]).then(() => {
      const away = scrollY > innerHeight * 0.4;
      if (reduceMotion.matches || away) { settle(); return; }
      layout();
      play();
    });
  }

  /* ── Demo: the check of `zerotrust verify`, in the browser ─── */
  // The projects and the wording are in cases.js. This copies the check of the
  // program: hashes of 1 MiB blocks, one signed seal, and the same output lines.
  // `validate` is not copied: its lines are scripted, in the form that the program prints.
  const lab = $('#lab');
  if (lab && window.ZT_DEMO) initDemo(lab, window.ZT_DEMO);

  async function initDemo(lab, { cases, say }) {
    const POLICY = 'zerotrust.yaml';
    const ANCHOR = '../anchor/seals/1/manifest';
    const COMMAND = 'zerotrust verify';
    const VALIDATE = 'zerotrust validate --key owner_key';
    const BLOCK = 1048576;

    const picker = $('#cases');
    const about = $('#case-about');
    const rootName = $('#case-root');
    const strip = $('#file-tabs');
    const panel = $('#file-panel');
    const pathLabel = $('#file-path');
    const kindLabel = $('#file-kind');
    const area = $('#file-area');
    const cheatRow = $('#cheats');
    const term = $('#term');
    const coach = $('#coach');
    let ready = false;                   // true once each project has its seal
    let runId = 0;

    function el(tag, className, ...children) {
      const node = document.createElement(tag);
      if (className) node.className = className;
      node.append(...children);
      return node;
    }

    /* The projects. Each keeps its own edits while you look at another one. */
    const policyOf = (project) => `version: 1\nprotected:\n${project.protected.map((path) => `  ${path}: immutable\n`).join('')}`;
    const projects = cases.map((project) => {
      const policy = policyOf(project);
      const sealed = project.files.filter((file) => file.sealed).map((file) => file.path).sort();
      return {
        ...project,
        sealed,
        first: new Map([[POLICY, policy], ...project.files.map((file) => [file.path, file.text])]),
        now: new Map([[POLICY, policy], ...project.files.map((file) => [file.path, file.text])]),
        open: sealed.length ? project.files.find((file) => file.sealed).path : POLICY,
        failed: false,
      };
    });
    let project = projects[0];

    const kindOf = (path) => {
      if (path === POLICY) return 'the policy';
      if (path === ANCHOR) return 'outside the project · read only';
      return project.sealed.includes(path) ? 'protected · immutable' : 'no rule protects it';
    };

    /* Picker, tabs and the one editor */
    const caseButtons = projects.map((item) => {
      const btn = el('button', '', item.name);
      btn.type = 'button';
      btn.addEventListener('click', () => { choose(item); run({ quick: true }); });
      return btn;
    });
    picker.append(...caseButtons);

    let tabs = [];
    function choose(item) {
      project = item;
      caseButtons.forEach((btn, i) => btn.setAttribute('aria-pressed', String(projects[i] === item)));
      about.textContent = item.about;
      rootName.textContent = `${item.root ?? item.id}/`;
      const paths = [POLICY, ...item.files.map((file) => file.path), ANCHOR];
      tabs = paths.map((path, i) => {
        const tab = el('button', path === ANCHOR ? 'out' : '', path === ANCHOR ? 'anchor' : path);
        tab.type = 'button';
        tab.id = `tab-${i}`;
        tab.dataset.path = path;
        tab.setAttribute('role', 'tab');
        tab.setAttribute('aria-controls', 'file-panel');
        tab.addEventListener('click', () => select(path));
        tab.addEventListener('keydown', (e) => {
          const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: paths.length - 1 }[e.key];
          if (to === undefined) return;
          e.preventDefault();
          select(paths[(to + paths.length) % paths.length], true);
        });
        return tab;
      });
      strip.replaceChildren(...tabs);
      cheatRow.replaceChildren(
        ...item.cheats.map((cheat) => {
          const btn = el('button', '', cheat.label);
          btn.type = 'button';
          btn.addEventListener('click', () => {
            const text = item.now.get(cheat.path);
            if (text.includes(cheat.find)) item.now.set(cheat.path, text.replace(cheat.find, cheat.put));
            select(cheat.path);
            run({ reveal: true });
            show();
          });
          return btn;
        }),
        (() => {
          const btn = el('button', 'reset', 'Restore the project');
          btn.type = 'button';
          btn.addEventListener('click', () => {
            for (const [path, text] of item.first) item.now.set(path, text);
            select(item.open);
            run({ reveal: true });
            show();
          });
          return btn;
        })(),
      );
      select(item.open);
    }

    function select(path, focus = false) {
      project.open = path;
      for (const tab of tabs) {
        const on = tab.dataset.path === path;
        tab.setAttribute('aria-selected', String(on));
        tab.tabIndex = on ? 0 : -1;
        if (!on) continue;
        panel.setAttribute('aria-labelledby', tab.id);
        if (focus) tab.focus();
      }
      pathLabel.textContent = path;
      kindLabel.textContent = kindOf(path);
      area.readOnly = path === ANCHOR;
      area.value = path === ANCHOR ? (project.manifest ?? '') : project.now.get(path);
    }

    // Bring the verdict into view if it is not: only after a button, never while you type.
    const show = () => coach.scrollIntoView({ block: 'nearest', behavior: reduceMotion.matches ? 'auto' : 'smooth' });

    let debounce;
    area.addEventListener('input', () => {
      if (project.open === ANCHOR) return;
      project.now.set(project.open, area.value);
      clearTimeout(debounce);
      debounce = setTimeout(() => run({ quick: true }), 180);
    });

    choose(project);

    if (!window.crypto?.subtle) {
      coach.textContent = say.insecure;
      $$('.cheats, .rerun', lab).forEach((node) => { node.hidden = true; });
      area.readOnly = true;
      return;
    }

    /* Hashes and the seal: WebCrypto, nothing simulated */
    const encoder = new TextEncoder();
    const hex = (bytes) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
    const sha256 = async (bytes) => hex(await crypto.subtle.digest('SHA-256', bytes));

    // One file as the manifest has it: its size, and one hash for each block of 1 MiB.
    async function record(text) {
      const bytes = encoder.encode(text);
      const hashes = [];
      for (let at = 0; at < bytes.length; at += BLOCK) hashes.push(await sha256(bytes.subarray(at, at + BLOCK)));
      return { size: bytes.length, hashes };
    }
    async function manifestOf(item) {
      let text = `zerotrust manifest 1\nblock ${BLOCK}\n`;
      const records = new Map();
      for (const path of item.sealed) {
        const rec = await record(item.now.get(path));
        records.set(path, rec);
        text += `file ${rec.size} ${path}\n${rec.hashes.map((hash) => `${hash}\n`).join('')}`;
      }
      return { text, records };
    }
    // The text that the owner signs: the number, the policy, the manifest, the seal before it.
    const sealText = async (policy, manifest) =>
      `zerotrust seal 1\nnumber 1\npolicy ${await sha256(encoder.encode(policy))}\nmanifest ${await sha256(encoder.encode(manifest))}\nbefore none\n`;

    let keys, signAlg, keyName;
    try {
      signAlg = { name: 'Ed25519' };
      keyName = 'ssh-ed25519';
      keys = await crypto.subtle.generateKey(signAlg, false, ['sign', 'verify']);
    } catch {
      signAlg = { name: 'ECDSA', hash: 'SHA-256' };
      keyName = 'ecdsa-sha2-nistp256';
      keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
    }
    const publicKey = keys.publicKey;

    // The fingerprint that `ssh-keygen -l` shows: SHA-256 of the public key in its SSH form.
    const field = (bytes) => [(bytes.length >>> 24) & 255, (bytes.length >>> 16) & 255, (bytes.length >>> 8) & 255, bytes.length & 255, ...bytes];
    const raw = new Uint8Array(await crypto.subtle.exportKey('raw', publicKey));
    const blob = new Uint8Array([...field(encoder.encode(keyName)), ...field(raw)]);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', blob));
    const fingerprint = `SHA256:${btoa(String.fromCharCode(...digest)).replace(/=+$/, '')}`;

    // Seal each project as it is now, then drop the only reference to the private key.
    // From here on nothing, including this page, can sign a new seal.
    for (const item of projects) {
      const { text, records } = await manifestOf(item);
      item.policy = item.first.get(POLICY);
      item.manifest = text;
      item.records = records;
      item.signature = await crypto.subtle.sign(signAlg, keys.privateKey, encoder.encode(await sealText(item.policy, text)));
    }
    keys = null;

    // The detail of a changed file, as the program gives it: the two sizes if they differ,
    // then the blocks that differ, as ranges (8 at the most).
    function changed(sealed, now) {
      const parts = [];
      if (sealed.size !== now.size) {
        const by = now.size - sealed.size;
        parts.push(`size ${sealed.size} to ${now.size} (${by >= 0 ? '+' : '-'}${Math.abs(by)})`);
      }
      const ranges = [];
      for (let n = 1; n <= Math.max(sealed.hashes.length, now.hashes.length, 1); n++) {
        if (sealed.hashes[n - 1] === now.hashes[n - 1]) continue;
        const last = ranges.at(-1);
        if (last && last[1] + 1 === n) last[1] = n;
        else ranges.push([n, n]);
      }
      const shown = ranges.slice(0, 8).map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`));
      if (ranges.length > 8) shown.push(`and ${ranges.length - 8} more ${ranges.length - 8 === 1 ? 'range' : 'ranges'}`);
      if (shown.length) parts.push(`${ranges.length === 1 && ranges[0][0] === ranges[0][1] ? 'block' : 'blocks'} ${shown.join(', ')}`);
      return parts.join(', ');
    }

    // The same order as `verify`: the seal, then the policy, then each protected file.
    async function check(item) {
      const good = await crypto.subtle.verify(signAlg, publicKey, item.signature, encoder.encode(await sealText(item.policy, item.manifest)));
      if (!good) return { ok: false, lines: ['FAIL seal 1: the signature is not good for the key of the anchor'], sealed: [] };
      const lines = [];
      const policy = item.now.get(POLICY) !== item.policy;
      if (policy) lines.push(`FAIL ${POLICY}: the policy changed`);
      const sealed = [];
      for (const path of item.sealed) {
        const now = await record(item.now.get(path));
        const then = item.records.get(path);
        if (now.size === then.size && now.hashes.join() === then.hashes.join()) continue;
        sealed.push(path);
        lines.push(`FAIL ${path}: changed, ${changed(then, now)}`);
      }
      const free = item.files.filter((file) => !file.sealed && item.now.get(file.path) !== file.text);
      return {
        ok: !lines.length,
        lines: lines.length ? lines : [`PASS seal 1 ${fingerprint}`],
        policy,
        sealed,
        records: item.files.some((file) => file.records && sealed.includes(file.path)),
        work: free.some((file) => !file.result),
        result: free.some((file) => file.result),
      };
    }

    /* Transcript */
    const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
    function command(text, className = 'tl cmd') {
      const prompt = el('span', 'prompt', '$ ');
      prompt.setAttribute('aria-hidden', 'true');
      return el('div', className, prompt, text);
    }
    function verdict(text) {
      const [word, ...rest] = text.split(' ');
      return el('div', 'tl out', el('span', `st st-${word.toLowerCase()}`, word), ` ${rest.join(' ')}`);
    }
    const transcript = (result) => [
      command(COMMAND),
      ...result.lines.map(verdict),
      command('echo $?', 'tl cmd after'),
      el('div', 'tl out', result.ok ? '0' : '1'),
    ];

    // What `validate` prints for a judgment of REJECTED, and its status. Scripted: this page
    // runs no scoring. The measurement is what the sealed scoring prints, with its newline:
    // the program counts that byte, and shows it as the two characters \n.
    function judgment(item) {
      const { metric, value } = item.measured;
      const printed = `${metric}=${value}`;
      return [
        command(VALIDATE, 'tl cmd next'),
        el('div', 'tl out', `Measurement: ${encoder.encode(`${printed}\n`).length} bytes. ${printed}\\n`),
        el('div', 'tl out', 'zerotrust did not examine the box. If the submission can read the labels, this outcome means nothing.'),
        el('div', 'tl out', 'Outcome: REJECTED'),
        verdict(`REJECTED certificate 2 seal 1 ${fingerprint}`),
        command('echo $?', 'tl cmd after'),
        el('div', 'tl out', '10'),
      ];
    }

    function advise(result, item) {
      if (result.sealed.length) return `${say.caught(list(result.sealed))}${result.records ? ` ${say.records}` : ''}`;
      if (result.policy) return say.policy;
      if (result.result) return say.report;
      if (result.work) return say.work;
      return item.failed ? say.again : say.start;
    }

    // The sentence after `validate`: what the report says now, against what the scoring gives.
    function rejected(item) {
      const { value, say: own } = item.measured;
      const report = item.now.get(item.files.find((file) => file.result).path);
      if (own) return own(report);
      const said = /"value":\s*(-?\d+(?:\.\d+)?)\s*(?:[,}]|$)/.exec(report)?.[1];
      return say.rejected(said !== undefined && Number(said) !== Number(value) ? said : '', value);
    }

    // One command and its output. The command is typed out on a full run. Gives false if a
    // newer run started: then this one stops, and no line of it goes into the terminal.
    async function print(lines, typed, { animate, quick, stale }) {
      const [cmd, ...rest] = lines;
      term.append(cmd);
      if (animate && !quick) {
        const text = cmd.lastChild;
        text.textContent = '';
        for (const char of typed) {
          text.textContent += char;
          await sleep(16);
          if (stale()) return false;
        }
        await sleep(160);
      }
      for (const line of rest) {
        if (stale()) return false;
        if (animate) line.classList.add('in');
        term.append(line);
        if (animate) await sleep(quick ? 16 : 90);
      }
      return !stale();
    }

    // `only`: `verify` alone, as the button "verify again" asks. `reveal`: a button started
    // the run, so the last sentence comes into view.
    async function run({ quick = false, only = false, reveal = false } = {}) {
      if (!ready) return;
      const id = ++runId;
      const stale = () => id !== runId;
      const item = project;
      const result = await check(item);
      if (stale()) return;

      // `validate` comes after a PASS only, and only if the report changed: after a FAIL the
      // program stops also.
      const judged = result.ok && result.result && !only;
      const animate = !reduceMotion.matches;
      const paced = animate && !quick;
      const last = judged ? rejected(item) : advise(result, item);
      // With a pause before `validate`, the sentence follows the terminal. With none, the
      // lines are there at once, and so is the last sentence.
      coach.textContent = judged && paced ? advise(result, item) : last;
      if (!result.ok) item.failed = true;
      for (const tab of tabs) {
        const path = tab.dataset.path;
        tab.classList.toggle('dirty', path !== ANCHOR && item.now.get(path) !== item.first.get(path));
      }

      term.replaceChildren();
      if (!(await print(transcript(result), COMMAND, { animate, quick, stale })) || !judged) return;
      if (paced) {
        await sleep(700);
        if (stale()) return;
      }
      if (!(await print(judgment(item), VALIDATE, { animate, quick, stale }))) return;
      if (paced) {
        coach.textContent = last;
        if (reveal) show();
      }
    }

    ready = true;
    if (project.open === ANCHOR) select(ANCHOR);
    $('#rerun').addEventListener('click', () => run({ only: true }));

    // Replay the session the first time the terminal scrolls into view.
    if ('IntersectionObserver' in window) {
      const once = new IntersectionObserver((entries) => {
        const entry = latest(entries);
        if (!entry.isIntersecting) return;
        once.disconnect();
        run();
      }, { threshold: 0.35 });
      once.observe(term);
    } else {
      run({ quick: true });
    }
  }

  /* ── The 0 as an eye: the footer chain and the signature ── */
  // In the footer the six look around on their own when the pointer is still, and they
  // look at a tap. The signature is quieter: it follows the mouse and blinks, and on a
  // phone it only blinks.
  const chain = $('.chain');
  if (chain) initEyes(chain, { wander: true, touch: true, scroll: true, blink: [900, 3300] });
  const signature = $('.site-header .sig');
  if (signature) initEyes(signature, { blink: [2600, 7000] });

  function initEyes(root, { wander = false, touch = false, scroll = false, blink = [900, 3300] } = {}) {
    const eyes = $$('.eye i', root).map((el) => ({ el, cell: el.parentElement, x: 0, y: 0 }));
    if (!eyes.length || reduceMotion.matches) return;

    const REACH_X = 0.07;                // how far a 0 can move inside its brackets, in ems: it never touches them
    const REACH_Y = 0.07;
    const gaze = { x: 0, y: 0, rest: true };   // the point they look at, in the window; rest: straight ahead
    let size = 16;
    let onScreen = false;
    let lastPointer = -Infinity;
    let raf = 0, then = 0, wanderTimer, blinkTimer;

    function frame(now) {
      const ease = 1 - Math.exp(-Math.min(0.05, (now - then) / 1000) / 0.09);
      then = now;
      let moving = false;
      for (const eye of eyes) {
        let tx = 0, ty = 0;
        if (!gaze.rest) {
          const box = eye.cell.getBoundingClientRect();
          const dx = gaze.x - (box.left + box.width / 2);
          const dy = gaze.y - (box.top + box.height / 2);
          const far = Math.hypot(dx, dy) || 1;
          const pull = Math.min(1, far / (size * 2.5));     // something close is looked at gently
          tx = (dx / far) * pull * size * REACH_X;
          ty = (dy / far) * pull * size * REACH_Y;
        }
        eye.x += (tx - eye.x) * ease;
        eye.y += (ty - eye.y) * ease;
        if (Math.abs(tx - eye.x) + Math.abs(ty - eye.y) > 0.04) moving = true;
        eye.el.style.transform = `translate(${eye.x.toFixed(2)}px, ${eye.y.toFixed(2)}px)`;
      }
      raf = moving && onScreen ? requestAnimationFrame(frame) : 0;
    }
    function wake() {
      if (raf || !onScreen) return;
      size = parseFloat(getComputedStyle(root).fontSize);
      then = performance.now();
      raf = requestAnimationFrame(frame);
    }

    // The pointer is the most interesting thing on the page.
    const watch = (e) => {
      if (!touch && e.pointerType !== 'mouse') return;
      gaze.x = e.clientX;
      gaze.y = e.clientY;
      gaze.rest = false;
      lastPointer = performance.now();
      wake();
    };
    addEventListener('pointermove', watch, { passive: true });
    addEventListener('pointerdown', watch, { passive: true });
    // The mouse left the window: straight ahead again.
    document.documentElement.addEventListener('mouseleave', () => { gaze.rest = true; wake(); });
    if (scroll) addEventListener('scroll', wake, { passive: true });    // the page moved under a still pointer

    // With nothing to follow, they look around on their own, and now and then straight ahead.
    function lookAround() {
      clearTimeout(wanderTimer);
      if (!onScreen) return;
      if (!document.hidden && performance.now() - lastPointer > 2600) {
        // Somewhere around the marks: mostly above them, where the page is.
        const first = eyes[0].cell.getBoundingClientRect();
        const last = eyes.at(-1).cell.getBoundingClientRect();
        gaze.rest = Math.random() < 0.3;
        gaze.x = first.left + (last.right - first.left) * (Math.random() * 1.8 - 0.4);
        gaze.y = first.top - size * (Math.random() * 5 - 1);
        wake();
      }
      wanderTimer = setTimeout(lookAround, 1300 + Math.random() * 2200);
    }

    // One of them blinks, at its own moment. Rarely, all of them.
    function doBlink() {
      clearTimeout(blinkTimer);
      if (!onScreen) return;
      if (!document.hidden) {
        const some = Math.random() < 0.12 ? eyes : [eyes[Math.floor(Math.random() * eyes.length)]];
        for (const eye of some) eye.el.classList.add('shut');
        setTimeout(() => { for (const eye of some) eye.el.classList.remove('shut'); }, 130);
      }
      blinkTimer = setTimeout(doBlink, blink[0] + Math.random() * (blink[1] - blink[0]));
    }

    const start = (visible) => {
      onScreen = visible;
      clearTimeout(wanderTimer);
      clearTimeout(blinkTimer);
      if (!visible) return;
      wake();
      if (wander) wanderTimer = setTimeout(lookAround, 1200);
      blinkTimer = setTimeout(doBlink, blink[0] * 0.6 + Math.random() * blink[0]);
    };
    if ('IntersectionObserver' in window) new IntersectionObserver((entries) => start(latest(entries).isIntersecting)).observe(root);
    else start(true);
  }

  /* ── The mark as a cell: an agent in the brackets ──────── */
  // Each frame is the five characters between the walls, and how long it stays (ms).
  // `right` and `left` are the frames where the agent pushes that wall.
  const CELL_REST = '0    ';
  const CELL_FRAMES = [
    [' 0   ', 80], ['  0  ', 460],                                        // the 0 walks to the middle
    [' o_o ', 760], [' -_- ', 110], [' o_o ', 520],                       // ...and wakes up
    [' >_> ', 540], [' <_< ', 540], [' o_o ', 300],                       // is anyone looking?
    ['  o_o', 320], ['  >_<', 700, 'right'], ['  o_o', 380],              // the right wall
    [' o_o ', 150], ['o_o  ', 320], ['>_<  ', 700, 'left'], ['o_o  ', 380],   // the left wall
    [' o_o ', 420], [' ._. ', 900], [' -_- ', 150], [' o_o ', 480],       // no way out
    ['  0  ', 320], [' 0   ', 80],                                        // back to a 0
  ];
  $$('.cell-mark').forEach(initCell);

  function initCell(mark) {
    const inner = $('.cell-in', mark);
    if (!inner) return;
    if (reduceMotion.matches) {          // no motion: the agent is simply there
      mark.classList.add('open');
      inner.textContent = ' o_o ';
      return;
    }
    let playing = false;
    let onScreen = false;
    let timer;

    async function play() {
      if (playing) return;
      playing = true;
      clearTimeout(timer);
      mark.classList.add('open');
      await sleep(260);
      for (const [text, ms, act] of CELL_FRAMES) {
        inner.textContent = text;
        if (act) mark.dataset.act = act; else delete mark.dataset.act;
        await sleep(ms);
      }
      inner.textContent = CELL_REST;
      mark.classList.remove('open');
      await sleep(500);
      playing = false;
      again(5200);
    }
    // It plays only while it is on screen and the tab is in front.
    function again(wait) {
      clearTimeout(timer);
      if (onScreen && !document.hidden) timer = setTimeout(play, wait);
    }

    mark.addEventListener('pointerenter', play);
    document.addEventListener('visibilitychange', () => again(1200));
    if ('IntersectionObserver' in window) {
      new IntersectionObserver((entries) => {
        const entry = latest(entries);
        onScreen = entry.isIntersecting;
        if (onScreen) { if (!playing) again(900); } else clearTimeout(timer);
      }, { threshold: 0.6 }).observe(mark);
    } else {
      onScreen = true;
      again(900);
    }
  }

  /* ── For whoever opens the console ─────────────────────── */
  console.log('%c[0] ZEROTRUST', 'font: 500 18px ui-monospace, Menlo, monospace');
  console.log('Nothing assumed. Everything traceable.\n0 trackers. 0 cookies. 0 third-party requests. Check the Network tab.');
})();
