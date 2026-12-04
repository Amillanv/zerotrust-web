/* ZEROTRUST — zerotrust-cli.com
   No dependencies, no network calls. Everything here runs locally. */
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const root = document.documentElement;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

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
    new IntersectionObserver(([entry]) => {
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
    const packets = [];
    let phase = 'waiting';               // waiting -> typing -> done
    let skip = false;
    let onScreen = true;
    let lastMove = 0;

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
      live.clear();
      ripples.length = 0;
      packets.length = 0;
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

    // When nobody is tracing, a light runs a short route through the field by
    // itself: six marks along a row (the evidence chain), a turn, a few rows, a turn.
    function send() {
      for (let tries = 0; tries < 16; tries++) {
        // From under the pointer if it is resting on the field, otherwise from anywhere.
        const here = probe.on && tries === 0;
        const c = here ? Math.floor(probe.x / cellW) : Math.floor(Math.random() * cols);
        const r = here ? Math.floor(probe.y / cellH) : Math.floor(Math.random() * rows);
        if (!inGrid(c, r) || gone[r * cols + c] || near[r * cols + c] < 0.6) continue;
        packets.push({ c, r, dc: Math.random() < 0.5 ? 1 : -1, dr: 0, run: 6, turns: 2, wait: 0 });
        wake();
        return;
      }
    }

    function route(dt) {
      for (let n = packets.length - 1; n >= 0; n--) {
        const p = packets[n];
        p.wait -= dt;
        while (p.wait <= 0) {
          if (!inGrid(p.c, p.r) || gone[p.r * cols + p.c]) { packets.splice(n, 1); break; }
          glow(p.r * cols + p.c, 1, 0.42);
          if (--p.run <= 0) {
            if (--p.turns < 0) { packets.splice(n, 1); break; }
            if (p.dc) { p.dc = 0; p.dr = Math.random() < 0.5 ? 1 : -1; p.run = 3 + Math.floor(Math.random() * 4); }
            else { p.dr = 0; p.dc = Math.random() < 0.5 ? 1 : -1; p.run = 6; }
          }
          p.c += p.dc;
          p.r += p.dr;
          p.wait += p.dc ? 0.05 : 0.036;            // the same speed on screen along a row or a column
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
      route(dt);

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
        if (level < 0.01) {
          fast[i] = slow[i] = ring[i] = shown[i] = 0;
          live.delete(i);
          paint(i);
        } else if (Math.abs(level - shown[i]) > 0.004) {
          shown[i] = level;
          paint(i, level);
        }
      }

      const busy = live.size || probe.on || ripples.length || packets.length || opening < 1;
      raf = busy && onScreen ? requestAnimationFrame(frame) : 0;
    }

    /* The entrance */

    // Wrap every character in a span so it can appear on its own. Returns a
    // function that puts the original text nodes back, untouched.
    function split(block) {
      const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      const nodes = [];
      while (walker.nextNode()) if (!walker.currentNode.parentElement.closest('button')) nodes.push(walker.currentNode);
      const undo = [];
      for (const node of nodes) {
        const holder = document.createElement('span');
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
      lastMove = performance.now();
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

    setInterval(() => {
      if (phase !== 'done' || reduceMotion.matches || document.hidden || !onScreen || !cols) return;
      if (packets.length || performance.now() - lastMove < 2200) return;
      send();
    }, 3200);

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([entry]) => {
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

  /* ── Demo: a real check, in the browser ────────────────── */
  const lab = $('#lab');
  if (lab) initDemo(lab);

  async function initDemo(lab) {
    const CLASSES = ['data', 'code', 'execution', 'evaluation'];
    const PASS = {
      data: 'digest matches authenticated manifest',
      code: 'source revision matches manifest',
      execution: 'signed run record authenticated',
      evaluation: 'evaluation record authenticated',
    };
    const COMMAND = 'zerotrust verify ./result.zt';

    const files = Object.fromEntries($$('textarea[data-file]', lab).map((t) => [t.dataset.file, t]));
    const tabs = $$('[role="tab"]', lab);
    const term = $('#term');
    const coach = $('#coach');
    const nameOf = (tab) => tab.id.replace('tab-', '');

    /* Tabs */
    function select(name, focus = false) {
      for (const tab of tabs) {
        const on = nameOf(tab) === name;
        tab.setAttribute('aria-selected', String(on));
        tab.tabIndex = on ? 0 : -1;
        document.getElementById(tab.getAttribute('aria-controls')).hidden = !on;
        if (on && focus) tab.focus();
        if (on) reveal(tab);
      }
    }
    // Scroll the tab strip sideways only; never move the page.
    function reveal(tab) {
      const strip = tab.parentElement;
      const a = tab.getBoundingClientRect();
      const b = strip.getBoundingClientRect();
      if (a.left < b.left || a.right > b.right) strip.scrollLeft += a.left - b.left - (b.width - a.width) / 2;
    }
    tabs.forEach((tab, i) => {
      tab.addEventListener('click', () => select(nameOf(tab)));
      tab.addEventListener('keydown', (e) => {
        const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
        if (to === undefined) return;
        e.preventDefault();
        select(nameOf(tabs[(to + tabs.length) % tabs.length]), true);
      });
    });
    for (const tab of tabs.slice(1)) document.getElementById(tab.getAttribute('aria-controls')).hidden = true;

    if (!window.crypto?.subtle) {
      coach.textContent = 'The live check needs a secure context (https). The transcript shows a successful verification.';
      $$('.cheats, .rerun', lab).forEach((el) => { el.hidden = true; });
      return;
    }

    /* Hashing and signing: WebCrypto, nothing simulated */
    const encoder = new TextEncoder();
    const sha256 = async (text) => {
      const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(text)));
      return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    };
    const digestAll = async () => Object.fromEntries(
      await Promise.all(CLASSES.map(async (k) => [k, await sha256(files[k].value)])),
    );
    const manifestFor = (digests) =>
      `{\n${CLASSES.map((k) => `  "${k}": "sha256:${digests[k]}"`).join(',\n')}\n}\n`;
    const short = (hex) => (hex ? `${hex.slice(0, 10)}…${hex.slice(-6)}` : 'missing');

    let keys, signAlg, algName;
    try {
      signAlg = { name: 'Ed25519' };
      algName = 'ed25519';
      keys = await crypto.subtle.generateKey(signAlg, false, ['sign', 'verify']);
    } catch {
      signAlg = { name: 'ECDSA', hash: 'SHA-256' };
      algName = 'ecdsa-p256';
      keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
    }

    const original = Object.fromEntries(CLASSES.map((k) => [k, files[k].value]));
    original.manifest = manifestFor(await digestAll());
    files.manifest.value = original.manifest;

    // Seal the bundle, then drop the only reference to the private key.
    // From here on nothing, including this page, can re-sign the manifest.
    const signature = await crypto.subtle.sign(signAlg, keys.privateKey, encoder.encode(original.manifest));
    const publicKey = keys.publicKey;
    keys = null;
    $('#sig-note').textContent = `signed · ${algName}`;

    async function check() {
      const manifest = files.manifest.value;
      const authentic = await crypto.subtle.verify(signAlg, publicKey, signature, encoder.encode(manifest));
      if (!authentic) {
        return {
          ok: false,
          forged: true,
          changed: [],
          rows: [
            { st: 'fail', cls: 'manifest', msg: 'signature does not match signer key' },
            ...CLASSES.map((cls) => ({ st: 'skip', cls, msg: 'manifest not authenticated' })),
          ],
        };
      }
      const actual = await digestAll();
      const changed = [];
      const rows = CLASSES.map((cls) => {
        const expected = manifest.match(new RegExp(`"${cls}":\\s*"sha256:([0-9a-f]{64})"`))?.[1];
        if (expected === actual[cls]) return { st: 'ok', cls, msg: PASS[cls] };
        changed.push(cls);
        return { st: 'fail', cls, msg: 'digest mismatch', expected, actual: actual[cls] };
      });
      return { ok: changed.length === 0, forged: false, changed, rows };
    }

    /* Transcript */
    function el(tag, className, ...children) {
      const node = document.createElement(tag);
      if (className) node.className = className;
      node.append(...children);
      return node;
    }
    const status = (st) => el('span', `st st-${st}`, `[${st}]`);
    const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

    function transcript(result) {
      const prompt = el('span', 'prompt', '$ ');
      prompt.setAttribute('aria-hidden', 'true');
      const lines = [
        el('div', 'tl cmd', prompt, COMMAND),
        el('div', 'tl mark', '[0] ZEROTRUST'),
        el('div', 'tl sub', 'Independent provenance verification.'),
      ];
      result.rows.forEach((row, i) => {
        lines.push(el('div', `tl chk${i ? '' : ' first'}`,
          status(row.st), el('span', 'cls', row.cls), el('span', 'msg', row.msg)));
        if (row.st === 'fail' && row.actual) {
          lines.push(
            el('div', 'tl detail', `expected  sha256:${short(row.expected)}`),
            el('div', 'tl detail', `actual    sha256:${short(row.actual)}`),
          );
        }
      });
      if (result.ok) {
        lines.push(
          el('div', 'tl verdict', '[0] Provenance verified for 4 artifact classes.'),
          el('div', 'tl sub', 'This does not establish scientific validity.'),
        );
      } else {
        lines.push(
          el('div', 'tl verdict', status('fail'), 'Provenance not verified.'),
          el('div', 'tl sub', result.forged
            ? 'The manifest was rewritten without the signing key.'
            : `${list(result.changed)} changed after the manifest was signed.`),
        );
      }
      return lines;
    }

    function advise(result) {
      if (result.forged) {
        return 'Nice try. Anyone can rewrite a manifest, but nobody can re-sign it: the signing key was discarded the moment this bundle was sealed. Not even this page can forge it.';
      }
      if (!result.ok) {
        return `Caught: ${list(result.changed)} no longer ${result.changed.length > 1 ? 'match' : 'matches'} what was signed. Want to cover your tracks? Try forging the manifest.`;
      }
      return everFailed
        ? 'Verified again. Put the bytes back exactly and the verdict comes back with them. That is what deterministic means.'
        : 'All four classes check out. Now change something.';
    }

    let runId = 0;
    let everFailed = false;

    async function run({ quick = false } = {}) {
      const id = ++runId;
      const result = await check();
      if (id !== runId) return;

      if (!result.ok) everFailed = true;
      coach.textContent = advise(result);
      for (const tab of tabs) {
        const name = nameOf(tab);
        tab.classList.toggle('dirty', files[name].value !== original[name]);
      }

      const lines = transcript(result);
      const animate = !reduceMotion.matches;
      term.replaceChildren();

      // First line: the command, typed out on a full run.
      const [cmd, ...rest] = lines;
      term.append(cmd);
      if (animate && !quick) {
        const text = cmd.lastChild;
        text.textContent = '';
        for (const char of COMMAND) {
          text.textContent += char;
          await sleep(16);
          if (id !== runId) return;
        }
        await sleep(160);
      }
      for (const line of rest) {
        if (id !== runId) return;
        if (animate) line.classList.add('in');
        term.append(line);
        if (animate) await sleep(quick ? 16 : 60);
      }
    }

    /* Editing by hand */
    let debounce;
    Object.values(files).forEach((area) => {
      area.addEventListener('input', () => {
        clearTimeout(debounce);
        debounce = setTimeout(() => run({ quick: true }), 180);
      });
    });

    /* Or let the page cheat for you */
    const CHEATS = {
      evaluation: (text) => text.replace('-0.97', '-1.53'),
      data: (text) => text.replace('005,treatment,8.0,7.9\n', ''),
      code: (text) => text.includes('df = df[')
        ? text
        : text.replace('df.baseline\n', 'df.baseline\ndf = df[df.change < -0.15]  # "outliers"\n'),
    };

    $$('[data-cheat]', lab).forEach((btn) => {
      btn.addEventListener('click', async () => {
        const kind = btn.dataset.cheat;
        if (kind === 'reset') {
          for (const [name, area] of Object.entries(files)) area.value = original[name];
        } else if (kind === 'manifest') {
          const forged = manifestFor(await digestAll());
          select('manifest');
          if (forged === original.manifest && files.manifest.value === original.manifest) {
            coach.textContent = 'Nothing to forge yet: every digest already matches. Change a file first, then try to cover it up.';
            return;
          }
          files.manifest.value = forged;
        } else {
          files[kind].value = CHEATS[kind](files[kind].value);
          select(kind);
        }
        run();
      });
    });

    $('#rerun').addEventListener('click', () => run());

    // Replay the session the first time the terminal scrolls into view.
    if ('IntersectionObserver' in window) {
      const once = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        once.disconnect();
        run();
      }, { threshold: 0.35 });
      once.observe(term);
    } else {
      run({ quick: true });
    }
  }

  /* ── For whoever opens the console ─────────────────────── */
  console.log('%c[0] ZEROTRUST', 'font: 500 18px ui-monospace, Menlo, monospace');
  console.log('Nothing assumed. Everything traceable.\n0 trackers. 0 cookies. 0 third-party requests. Check the Network tab.');
})();
