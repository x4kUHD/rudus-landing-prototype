// Job-site pictures: gray 3D renders (ascii/site.py) dithered to five tones in small square cells.
(() => {
  const TONES = [7, 24, 49, 88, 138], CUTS = 4;
  const image = {};
  const load = name => image[name] ??= new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = SITE[name]; });

  async function paint(el) {
    const img = await load(el.dataset.scene), dpr = devicePixelRatio || 1;
    const W = Math.round(el.clientWidth * dpr), H = Math.round(el.clientHeight * dpr);
    if (!W || !H) return;
    const cell = Math.max(2, Math.round((innerWidth > 900 ? 3 : 2) * dpr)), line = cell > 2 ? Math.max(1, Math.round(cell / 6)) : 0;
    const cols = Math.ceil(W / cell), rows = Math.ceil(H / cell);

    // cover crop; data-x picks the part of the picture that stays when it is cut at the sides
    const small = document.createElement('canvas'); small.width = cols; small.height = rows;
    const s = small.getContext('2d', { willReadFrequently: true }), k = Math.max(cols / img.width, rows / img.height);
    const at = innerWidth > 900 ? .5 : +(el.dataset.x ?? .5);
    s.imageSmoothingQuality = 'high';
    s.drawImage(img, (cols - img.width * k) * at, (rows - img.height * k) / 2, img.width * k, img.height * k);
    const px = s.getImageData(0, 0, cols, rows).data, v = new Float32Array(cols * rows);
    for (let i = 0; i < v.length; i++) v[i] = px[i * 4] / 255 * CUTS;

    // error diffusion, back and forth, with a little noise so flat areas get grain and not patterns
    let seed = 7; const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647 - .5;
    const out = new Uint8Array(cols * rows);
    for (let r = 0; r < rows; r++) {
      const d = r % 2 ? -1 : 1;
      for (let n = 0, c = d > 0 ? 0 : cols - 1; n < cols; n++, c += d) {
        const i = r * cols + c, q = Math.max(0, Math.min(CUTS, Math.round(v[i] + rand() * .45))), e = (v[i] - q) * .92;
        out[i] = q;
        const ahead = c + d >= 0 && c + d < cols, behind = c - d >= 0 && c - d < cols;
        if (ahead) v[i + d] += e * 7 / 16;
        if (r + 1 < rows) { v[i + cols] += e * 5 / 16; if (behind) v[i + cols - d] += e * 3 / 16; if (ahead) v[i + cols + d] += e / 16; }
      }
    }

    // whole device pixels per cell, so the grid lines stay even
    el.width = W; el.height = H;
    const x = el.getContext('2d'), pic = x.createImageData(W, H), dot = new Uint32Array(pic.data.buffer);
    const ink = g => 255 << 24 | g << 16 | g << 8 | g, on = TONES.map(ink), gap = TONES.map(g => ink(Math.round(g * .45 + 5)));
    for (let y = 0; y < H; y++) {
      const row = (y / cell | 0) * cols, edge = y % cell < line;
      for (let i = 0; i < W; i++) dot[y * W + i] = (edge || i % cell < line ? gap : on)[out[row + (i / cell | 0)]];
    }
    x.putImageData(pic, 0, 0);
  }

  // Paint when a picture comes near the screen, and again when its size changes.
  const wait = new WeakMap(), shown = new WeakSet();
  const redraw = new ResizeObserver(list => list.forEach(({ target }) => {
    clearTimeout(wait.get(target)); wait.set(target, setTimeout(() => paint(target), shown.has(target) ? 150 : 0)); shown.add(target);
  }));
  const near = new IntersectionObserver(list => list.forEach(e => {
    if (e.isIntersecting) { near.unobserve(e.target); redraw.observe(e.target); }
  }), { rootMargin: '600px' });
  document.querySelectorAll('.art').forEach(el => near.observe(el));

  // Each recording plays only while it is on screen. With reduced motion it waits for the visitor.
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const seen = new IntersectionObserver(list => list.forEach(({ target: v, isIntersecting }) =>
    isIntersecting ? v.play().catch(() => { v.controls = true; }) : v.pause()), { threshold: .35 });
  document.querySelectorAll('.v video').forEach(v => calm ? v.controls = true : seen.observe(v));

  // Light flows from the water into the grid with the scroll. It enters high on the screen, sinks to
  // four fifths of the way down, and from there leads the reader through the sections. Scrolling up takes it back.
  if (calm) return;
  const parts = [...document.querySelectorAll('.v')];
  let front = null, raf = 0;
  function flow() {
    const vh = innerHeight, tops = parts.map(v => v.getBoundingClientRect().top + scrollY);
    const start = tops[0] - .6 * vh;                              // scroll position where the light leaves the water
    const goal = scrollY + vh * Math.min(.8, .4 + .6 * (scrollY - start) / vh);
    front = front === null ? goal : front + (goal - front) * .16;   // trails the scroll a little, like water
    if (Math.abs(goal - front) < .5) front = goal;
    parts.forEach((v, i) => {
      const y = front - tops[i];
      v.style.setProperty('--y', y.toFixed(1) + 'px');
      v.style.setProperty('--hit', (y < -110 ? 0 : y < 0 ? 1 + y / 110 : 1 - .8 * Math.min(1, y / (.75 * vh))).toFixed(3));
    });
    pour(front - tops[0], (scrollY - start) / vh);
    raf = front === goal ? 0 : requestAnimationFrame(flow);
  }
  // The water drains into the grid. Characters leave the surface, sweep out along the first rule to the nearer outer
  // line and drop down it. The scroll sets how many are moving; below the rule, streaks run as far as the light has come.
  const next = document.querySelector('.next'), sheet = document.createElement('canvas'), x = sheet.getContext('2d');
  const runs = [0, 1].map(() => { const d = document.createElement('i'); d.className = 'run'; next.append(d); return d; });
  sheet.className = 'drain'; sheet.setAttribute('aria-hidden', 'true'); next.querySelector('.water').after(sheet);
  const CW = 7, LH = 11, DROP = 150, GREEN = '122 232 168';
  let drops = [], rule = 0, sides = [0, 0], amount = 0, seenDrain = false, tick = 0, last = 0;
  function measure() {
    const dpr = Math.min(2, devicePixelRatio || 1), w = next.clientWidth;
    rule = parts[0].offsetTop; sides = [parts[0].offsetLeft, parts[0].offsetLeft + parts[0].offsetWidth - 1];
    sheet.width = w * dpr; sheet.height = (rule + DROP) * dpr; sheet.style.height = rule + DROP + 'px';
    x.setTransform(dpr, 0, 0, dpr, 0, 0); x.font = `${CW / .6}px "Geist Mono", monospace`; x.textAlign = 'center'; x.textBaseline = 'middle';
    drops = Array.from({ length: Math.round(w / 7.5) }, () => spawn({}, w, true));
    runs.forEach((d, i) => { d.style.left = sides[i] + 'px'; d.style.top = rule + 'px'; });
  }
  function spawn(d, w, anywhere) {
    d.x = Math.random() * w; d.y = rule * (.12 + .75 * Math.random()); d.to = sides[+(d.x > w / 2)];
    d.time = 2600 + Math.abs(d.x - d.to) * 6 + Math.random() * 3200; d.at = anywhere ? Math.random() * 1.3 : 0;
    d.green = Math.random() < .1; d.lane = Math.floor(Math.random() ** 2 * 4); d.ink = .14 + Math.random() ** 2 * .36;
    return d;
  }
  // s from 0 to 1 is the way to the outer line, beyond 1 the fall down it
  function where(d, s) {
    if (s >= 1) return [d.to, rule + (s - 1) / .3 * DROP];
    // drift sideways with the surface first, sink gradually, and sway with the neighbours; the sway dies out at the line
    const px = d.x + (d.to - d.x) * s ** 1.25, py = d.y + (rule - 6 - d.lane * LH * (1 - s) - d.y) * s ** 1.15;
    const calm = Math.min(1, s * 4) * (1 - s);
    return [px + Math.sin(py * .035 + last * .0007) * 16 * calm, py + Math.sin(px * .018 - last * .0009) * 9 * calm];
  }
  function stream(now) {
    tick = seenDrain && amount > 0 ? requestAnimationFrame(stream) : 0;
    if (now - last < 33) return;
    const dt = Math.min(80, now - last); last = now;
    const w = next.clientWidth; x.clearRect(0, 0, w, rule + DROP);
    const live = Math.ceil(drops.length * amount);
    for (let i = 0; i < live; i++) {
      const d = drops[i]; d.at += dt / d.time * (.55 + .8 * d.at);         // slow off the surface, quicker toward the line
      if (d.at > 1.3) spawn(d, w);
      for (let k = 0; k < 4; k++) {                                          // a head and a fading tail
        const s = d.at - k * .011; if (s < 0) break;
        const [px, py] = where(d, s), [qx, qy] = where(d, s + .01), dx = qx - px, dy = qy - py;
        const slope = Math.abs(dx) / (Math.abs(dy) + .01);
        const ch = s >= 1 ? (k ? ':' : '|') : slope > .8 ? (k > 1 ? '-' : '~') : slope > .3 ? (dx < 0 ? '/' : '\\') : ':';
        const fade = Math.min(1, s * 3) * (s > 1 ? .5 * (1 - (s - 1) / .3) : 1) * (1 - k * .24);
        x.fillStyle = `rgb(${d.green ? GREEN : '255 255 255'} / ${(d.ink * fade).toFixed(3)})`;
        x.fillText(ch, s >= 1 ? px + .5 : Math.round(px / CW) * CW, s >= 1 ? py : rule - 6 - Math.round((rule - 6 - py) / LH) * LH);
      }
    }
  }
  const pump = () => { if (seenDrain && amount > 0) tick ||= requestAnimationFrame(stream); };
  function pour(below, p) {
    amount = Math.max(0, Math.min(1, (p + .45) / .5));                       // starts as the water comes up, full when the light leaves it
    if (!amount) x.clearRect(0, 0, next.clientWidth, rule + DROP);
    runs.forEach(d => { d.style.height = Math.max(0, below + 60) + 'px'; });
    pump();
  }
  document.fonts.load('10px "Geist Mono"').finally(measure); measure();
  let wide = innerWidth;                                                      // a phone's address bar changes only the height
  addEventListener('resize', () => { if (innerWidth !== wide) { wide = innerWidth; measure(); } });
  new IntersectionObserver(([e]) => { seenDrain = e.isIntersecting; pump(); }).observe(sheet);

  const go = () => { raf ||= requestAnimationFrame(flow); };
  addEventListener('scroll', go, { passive: true }); addEventListener('resize', go); go();
})();
