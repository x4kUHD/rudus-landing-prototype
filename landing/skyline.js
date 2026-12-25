/* The Rudus skyline as a component.
   const sky = Skyline.mount({ host, sheet, cols: [0, 264], ink: .7 });      art: window.HORIZON draws the wide scene
   sky.play()      build it once (2.5s)       sky.render(t)   draw any moment, forwards or back
   sky.still()     finished art, then night falls and the windows light up
               sky.emphasis(fn) per-building opacity
   layers: [8, 19] splits the city into depth planes: buildings 0-7, 8-18, then the rest, back to front.
               sky.planes holds one element per plane, ready to be moved on its own
   cols can be a function (heights, rows) => [from, to]; slack is the height change in px that a resize ignores */
window.Skyline = (() => {
  const T = { street: 180, front: [160, 28], tower: [200, 380, 25], lead: 225, scramble: 100, settle: 360 };
  let W = 264, MID = 148;          // columns and the visual middle, scaled up for denser art
  const NOISE = '#%&@$*+=/|XZ08';
  const IDS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const hash = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

  // cells of the art, each with its place in the build
  function model({ kinds, gray, text, tone, map, scale = 1, mid: vanish = 154 * scale }, depth) {
    const H = map.length, all = [];
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      const o = IDS.indexOf(map[r][c]), ch = text[r][c];
      if (ch !== ' ' || o >= 0) all.push({ r, c, o, ch, g: ch === ' ' ? 0 : gray[IDS.indexOf(tone[r][c])], blank: ch === ' ' });
    }
    const B = kinds.map(kind => ({ kind, x0: W, x1: 0, top: H, rows: {} }));
    for (const { r, c, o } of all) if (o >= 0) {
      const b = B[o], e = b.rows[r] ??= [c, c];
      e[0] = Math.min(e[0], c); e[1] = Math.max(e[1], c);
      b.x0 = Math.min(b.x0, c); b.x1 = Math.max(b.x1, c); b.top = Math.min(b.top, r);
    }
    for (const b of B) {
      b.h = H - b.top;
      const near = 1 - Math.min(1, Math.abs((b.x0 + b.x1) / 2 - MID) / MID);
      if (b.kind === 'street') { b.t = (1 - near) * 220; b.d = T.street; }
      else if (b.kind === 'front') { b.t = T.front[0] + (1 - near) * 160; b.d = b.h * T.front[1]; }
      else { b.t = T.tower[0] + near * T.tower[1]; b.d = b.h * T.tower[2]; }
    }
    if (depth) solidify(all, B, H, scale, vanish);
    let END = 0; const bay = 4;
    for (const q of all) {
      const b = B[q.o] ?? B[0], up = H - 1 - q.r;
      q.frame = b.t + (1 - Math.pow(1 - up / b.h, 1 / 1.35)) * b.d;
      q.at = q.frame + (b.kind === 'street' ? 60 : T.lead) + (q.c - b.x0) / Math.max(1, b.x1 - b.x0) * 70 + hash(q.r, q.c) * 60;
      const e = b.rows[q.r] ?? [q.c, q.c], post = q.c === e[0] || q.c === e[1], floor = up % bay === bay - 1;
      q.steel = post ? (floor ? '+' : '|') : floor ? '-' : '';
      END = Math.max(END, q.at + T.scramble + T.settle);
    }
    return { all, H, END, B };
  }

  // Depth: each building gets a side wall receding toward the middle of the view, its front is lit from
  // above with a bright corner, and the back towers sit in haze. A building's index is its paint order.
  const FALL = .5;                               // rows dropped per column of depth
  function solidify(all, B, H, k, vanish) {   // vanish: the column sides recede toward
    const at = new Map(all.map(q => [q.r * W + q.c, q])), towers = B.filter(b => b.kind === 'tower').length;
    const own = B.map(() => new Set());
    for (const q of all) if (q.o >= 0) own[q.o].add(q.r * W + q.c);
    let rank = 0;
    const air = B.map(b => b.kind === 'front' ? 1.15 : b.kind === 'street' ? .9 : .55 + .55 * (rank++ / Math.max(1, towers - 1)));
    const side = B.map(b => (b.x0 + b.x1) / 2 < vanish ? 1 : -1);
    

    for (const q of all) {                        // light the fronts
      const b = B[q.o];
      if (!b || q.blank) continue;
      const up = (H - 1 - q.r) / b.h;
      let g = q.g * air[q.o] * (.7 + .55 * up);
      q.g = Math.min(255, Math.round(g));
    }

    // The art lights each building's edges, which reads as an outline: hold edges to the face beside them.
    const rim = Math.max(1, Math.round(k));
    for (const q of all) {
      const b = B[q.o];
      if (!b || q.blank || b.kind === 'street') continue;
      const [l, r] = b.rows[q.r];
      for (const [edge, j] of [[q.c - l < rim, q.r * W + q.c + rim], [r - q.c < rim, q.r * W + q.c - rim],
                               [!own[q.o].has((q.r - rim) * W + q.c), (q.r + rim) * W + q.c]]) {
        const face = edge && own[q.o].has(j) && at.get(j);
        if (face && !face.blank) q.g = Math.min(q.g, face.g);
      }
    }

    B.forEach((b, o) => {                         // extrude the sides, back to front
      if (b.kind === 'street') return;
      const s = side[o], deep = Math.round(k * Math.max(2, Math.min(6, (b.x1 - b.x0 + 1) / k * .32)));
      const wall = new Map();
      for (const i of own[o]) {
        const r = Math.floor(i / W), c = i % W;
        for (let d = 1; d <= deep; d++) {
          const nr = r + Math.round(d * FALL), nc = c + s * d, j = nr * W + nc;
          if (nr >= H || nc < 0 || nc >= W || own[o].has(j)) continue;
          if (!wall.has(j) || d < wall.get(j)) wall.set(j, d);
        }
      }
      for (const [j, d] of wall) {
        const r = Math.floor(j / W), c = j % W, was = at.get(j);
        if (was && was.o > o) continue;           // something nearer stands there
        const roof = !wall.has(j - W) && !own[o].has(j - W);
        const floor = (H - 1 - r + Math.round(d * FALL)) % 4 === 3;
        const slant = s > 0 ? '\\' : '/';                 // hatching that runs with the perspective
        const ch = !roof && floor ? '=' : slant;
        const lum = roof ? 90 : floor ? 85 : 72;
        const cell = { r, c, o, ch, g: Math.round(lum * air[o]), blank: false, side: true };
        if (was) Object.assign(was, cell); else { at.set(j, cell); all.push(cell); }
      }
    });
  }

  // Night lights: windows are pairs of characters on every other row, some of them lit.
  const LIGHT = ['255 255 255', '122 232 168'];
  const NIGHT = { lit: .48, dusk: .8, fade: 500, frame: 50 };   // share of windows, unlit art brightness, ms, ms
  function wire(cells, B) {
    const out = [];
    for (const { q } of cells) {
      const home = B[q.o];
      if (!home || q.blank || q.side) continue;
      const beacon = home.kind === 'tower' && q.r === home.top && q.c === Math.round((home.x0 + home.x1) / 2);
      const dx = q.c - home.x0 + 3000, slot = Math.floor(dx / 3);
      if (!beacon && (dx % 3 === 2 || q.r % 2 || home.kind === 'street' && q.r % 4)) continue;
      const n = k => hash(slot * 3 + q.o * 17 + k, q.r + k * 5);
      if (!beacon && n(1) > NIGHT.lit) continue;
      out.push({ q, beacon, green: beacon || n(2) < .28,
        period: beacon ? 2200 : 5000 + n(3) * 11000, phase: n(4) * 16000,
        duty: beacon ? .3 : n(5) < .75 ? 1 : .45 + n(6) * .4,      // duty 1 never switches off
        level: .45 + n(7) * .2 });
    }
    return out;
  }

  const tile = new Image(); tile.src = 'paper.webp';
  const BUILD = 2500;                      // ms for play() to raise the city, however tall the art is in rows
  const BEAM = 1;                          // steel frames: white at full opacity
  const SHEET = { minor: 7, major: 18, solid: .85 };

  function mount({ art = window.SKYLINE, host, sheet, cols, ink = .7, onLayout, depth = false, slack = 120, layers = [] }) {
    const scale = art.scale || 1;
    W = art.map[0].length; MID = art.mid ?? 148 * scale;
    cols ??= [0, W];
    const { all, H, END, B } = model(art, depth);
    // rows of building standing in each column, so a page can keep its copy clear of them
    const heights = new Array(W).fill(0);
    for (const q of all) if (!q.blank) heights[q.c] = Math.max(heights[q.c], H - q.r);
    // Planes that move apart have to hide what is behind them, so they are opaque and dim by filter instead of opacity.
    const split = layers.length > 0, solidity = split ? 1 : SHEET.solid, sprites = new Map();
    const dim = split ? k => `brightness(${k})` : k => k, how = split ? 'filter' : 'opacity';
    const planeOf = o => layers.filter(from => o >= from).length;
    const planes = [0, ...layers].map(() => {
      const el = document.createElement('div'), canvas = document.createElement('canvas');
      el.style.cssText = 'position:absolute;inset:0';
      canvas.style.cssText = 'position:absolute;left:0;bottom:0'; canvas.setAttribute('aria-hidden', 'true');
      const glow = canvas.cloneNode();
      canvas.style.transition = how + ' 1.2s';
      el.append(canvas, glow); host.append(el);
      return { el, canvas, glow, x: canvas.getContext('2d'), y: glow.getContext('2d'), top: H };
    });
    for (const q of all) { const p = planes[planeOf(q.o)]; p.top = Math.min(p.top, q.r); }
    if (!split) planes[0].top = 0;
    let font;
    let lights = [], lamp = 0, since, seen = true;
    let cells, a, b, cw, lh, base, raf, now = 0, opacity = () => ink;
    const pick = () => (typeof cols === 'function' ? cols(heights, H) : cols);

    function layout() {
      [a, b] = pick();
      // a crop wider than the art wraps around, repeating the buildings from the other edge
      cells = [-W, 0, W].flatMap(o => all.filter(q => q.c + o >= a && q.c + o < b).map(q => ({ q: { ...q, c: q.c + o, p: planes[planeOf(q.o)] }, key: '' })));
      host.style.aspectRatio = `${b - a} / ${H * 2}`;
      const dpr = devicePixelRatio || 1, box = host.getBoundingClientRect();
      cw = box.width * dpr / (b - a);
      lh = cw * 2;
      font = `${cw / .6}px "Geist Mono", monospace`;
      const full = Math.round(lh * H);
      for (const p of planes) {
        p.skip = Math.round(p.top * lh);            // empty rows over the plane's tallest roof are not stored
        for (const c of [p.canvas, p.glow]) {
          c.width = Math.round(cw * (b - a)); c.height = full - p.skip;
          c.style.width = box.width + 'px'; c.style.height = c.height / dpr + 'px';
        }
        p.x.font = font; p.x.translate(0, -p.skip); p.y.translate(0, -p.skip);
      }
      const m = planes[0].x.measureText('M');
      base = (lh - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent;
      if (sheet) blueprint(dpr);
      sprites.clear(); lights = wire(cells, B);
      onLayout?.({ x: c => (c - a) * cw / dpr, y: row => full / dpr - row * lh / dpr, width: box.width, height: full / dpr });
    }

    // one small square = 2 characters x 1 row, so the grid never crosses a glyph
    function blueprint(dpr) {
      const s = sheet.getContext('2d'), sq = lh * scale, at = sheet.getBoundingClientRect(), box = host.getBoundingClientRect();
      const w = sheet.width = Math.round(at.width * dpr), h = sheet.height = Math.round(at.height * dpr);
      const x0 = Math.round((box.left - at.left) * dpr), y0 = Math.round((box.bottom - at.top) * dpr), px = Math.max(1, Math.round(dpr / 2));
      for (const [major, v] of [[false, SHEET.minor], [true, SHEET.major]]) {
        s.fillStyle = `rgb(${v} ${v} ${v})`;
        for (let i = Math.floor(-x0 / sq); x0 + i * sq < w; i++) if ((i % 10 === 0) === major) s.fillRect(x0 + Math.round(i * sq), 0, px, h);
        for (let i = Math.floor((y0 - h) / sq); y0 - i * sq > 0; i++) if ((i % 10 === 0) === major) s.fillRect(0, y0 - Math.round(i * sq), w, px);
      }
      if (!tile.naturalWidth) return;
      const paper = s.createPattern(tile, 'repeat'); paper.setTransform(new DOMMatrix().scale(dpr));
      s.globalCompositeOperation = 'lighter'; s.fillStyle = paper; s.fillRect(0, 0, w, h);
    }

    function draw(q, ch, g, solid, alpha = opacity(q.o)) {
      const x = q.p.x, l = Math.round((q.c - a) * cw), u = Math.round(q.r * lh), w = Math.round((q.c - a + 1) * cw) - l, h = Math.round((q.r + 1) * lh) - u;
      x.clearRect(l, u, w, h);
      if (solid) { x.fillStyle = `rgb(19 18 17 / ${solidity})`; x.fillRect(l, u, w, h); }
      if (ch) { x.fillStyle = `rgb(${g} ${g} ${g} / ${alpha})`; x.fillText(ch, (q.c - a) * cw, q.r * lh + base); }
    }

    // one lit glyph with its halo, drawn once and reused
    function sprite(ch, rgb) {
      let s = sprites.get(ch + rgb);
      if (s) return s;
      s = document.createElement('canvas'); const pad = Math.ceil(cw * 1.5);
      s.width = Math.ceil(cw) + pad * 2; s.height = Math.ceil(lh) + pad * 2; s.pad = pad;
      const z = s.getContext('2d');
      z.font = font; z.fillStyle = `rgb(${rgb})`; z.shadowColor = `rgb(${rgb} / .5)`; z.shadowBlur = cw * .6;
      z.fillText(ch, pad, pad + base);
      sprites.set(ch + rgb, s);
      return s;
    }
    function shine(ms, on) {
      dark();
      for (const l of lights) {
        const q = l.q, y = q.p.y;
        let k = 1;
        if (!Skyline.calm && l.duty < 1) {
          const at = (ms + l.phase) % l.period, end = l.duty * l.period, soft = l.beacon ? 120 : NIGHT.fade;
          k = Math.max(0, Math.min(1, at / soft, (end - at) / soft));
        }
        // windows come on one by one as night falls
        k *= Skyline.calm ? 1 : Math.max(0, Math.min(1, (on - l.phase / 8) / NIGHT.fade));
        if (!k) continue;
        const s = sprite(l.beacon ? '*' : q.ch, LIGHT[+l.green]);
        y.globalAlpha = k * l.level * (l.green ? 1.175 : 1) * Math.min(1, opacity(q.o) / ink);
        y.drawImage(s, Math.round((q.c - a) * cw) - s.pad, Math.round(q.r * lh) - s.pad);
      }
    }
    const dark = () => { for (const { y, glow, skip } of planes) y.clearRect(0, skip, glow.width, glow.height); };
    const daylight = k => { for (const p of planes) p.canvas.style[how] = dim(k); };
    function night() {
      daylight(NIGHT.dusk);
      if (Skyline.calm) return shine(0, 0);
      if (lamp) return;
      let last = 0;
      const tick = n => {
        lamp = requestAnimationFrame(tick);
        since ??= n;
        if (seen && n - last >= NIGHT.frame) { last = n; shine(n, n - since); }
      };
      lamp = requestAnimationFrame(tick);
    }
    function day() {
      cancelAnimationFrame(lamp); lamp = 0; since = undefined;
      daylight(1);
      dark();
    }
    new IntersectionObserver(([e]) => { seen = e.isIntersecting; }).observe(host);

    function render(t) {
      now = t;
      if (t >= END) return still();
      day();
      for (const c of cells) {
        const q = c.q, d = t - q.at;
        let ch = '', g = 0, key = 'off';
        if (t < q.frame) ;
        else if (d < 0) { ch = q.steel; g = 255; key = 'steel'; }
        else if (q.blank) key = 'void';
        else if (d < T.scramble) { const n = Math.floor(d / 44); ch = NOISE[Math.floor(hash(q.r * 9 + n, q.c) * NOISE.length)]; g = Math.min(255, q.g + 110); key = 'n' + n; }
        else { const k = Math.min(1, (d - T.scramble) / T.settle); ch = q.ch; g = Math.round(q.g + (Math.min(255, q.g + 110) - q.g) * Math.pow(1 - k, 3)); key = 'g' + g; }
        if (key !== c.key) { c.key = key; draw(q, ch, g, d >= 0, d < 0 ? BEAM : undefined); }
      }
    }
    function still() {
      now = END;
      for (const c of cells) { c.key = 'g' + c.q.g; draw(c.q, c.q.blank ? '' : c.q.ch, c.q.g, true); }
      night();
    }
    function play(to = END, done) {
      cancelAnimationFrame(raf); let t = 0, last;
      const tick = n => {
        t = Math.min(to, t + Math.min(50, n - (last ?? n)) * END / BUILD); last = n; render(t);
        if (t < to) raf = requestAnimationFrame(tick); else done?.();
      };
      raf = requestAnimationFrame(tick);
    }
    const refresh = () => { for (const c of cells) c.key = ''; render(now); };
    const ready = Promise.allSettled([document.fonts.load('10px "Geist Mono"'), document.fonts.load('500 10px Geist'), document.fonts.load('10px Manrope'), tile.decode()]).then(() => {
      layout(); let w = innerWidth, h = innerHeight;
      addEventListener('resize', () => { if (innerWidth !== w || Math.abs(innerHeight - h) > slack) { w = innerWidth; h = innerHeight; layout(); render(now); } });
    });
    return { planes: planes.map(p => p.el), ready, render, still, play, END, stop: () => { cancelAnimationFrame(raf); cancelAnimationFrame(lamp); lamp = 0; }, emphasis: fn => { opacity = fn; refresh(); }, preset: fn => { opacity = fn; } };
  }
  return { mount, calm: matchMedia('(prefers-reduced-motion: reduce)').matches };
})();
