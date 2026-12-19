// RUSHIT – Effekt-Kern. EINE Zeichenschleife für alles:
//   Musikanalyse (Bass/Mitten/Höhen + Spektrum), Polarlicht, schwebende Motive in drei Tiefenebenen,
//   Funken/Konfetti, Lichtwellen, Equalizer und Kreis-Visualizer.
// Stärke: Animationsstufe (Dezent/Normal/Party) × automatische Qualität (passt sich der Geräteleistung an).
(function () {
  const COLORS = window.RUSHIT_COLORS, KEYS = window.RUSHIT_COLOR_KEYS;
  const hex2rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const ease = (dt, rate) => 1 - Math.exp(-dt * rate); // gleich schnell bei 60 und 120 Hz
  const TAU = Math.PI * 2;

  // Polarlicht-Farben: Grün, Türkis, Blau, Violett, Magenta
  const PALETTE = [[0, 230, 150], [40, 200, 220], [120, 70, 255], [0, 180, 130], [63, 164, 255], [180, 92, 255], [79, 224, 207], [200, 60, 190]];
  const GOLD = ['#ffd866', '#f2b632', '#fff1b0', '#ffb12b'];

  // ================= Animationsstufen =================
  // amp: Stärke der Musikreaktion, parts: Teilchenmenge, disco: Scheinwerfer, speed: Tempo des Hintergrunds
  const LEVELS = {
    soft: { amp: 0.5, parts: 0.55, disco: 0.3, confetti: 0.5, speed: 0.65, lasers: false },
    normal: { amp: 1, parts: 1, disco: 0.65, confetti: 1, speed: 1, lasers: false },
    party: { amp: 1.4, parts: 1.6, disco: 1, confetti: 1.5, speed: 1.3, lasers: true }
  };

  const state = {
    reduced: false, level_: 'normal', fx: LEVELS.normal,
    mode: 'idle',          // idle | party | calm | win
    calmColor: null,       // Farbfamilie nach dem Aufdecken
    accent: null,          // Farbe des Spielers, der dran ist
    tension: 0,            // 0..1 in den letzten fünf Sekunden
    level: 0, pulse: 0,    // Gesamtlautstärke (0..1) und Bass-Schlag (springt auf 1, klingt ab)
    bass: 0, mid: 0, high: 0,
    hat: 0,                // Höhen-Impuls (springt auf 1, klingt schnell ab)
    beats: 0,              // Zähler aller erkannten Schläge
    spec: new Float32Array(32), // Spektrum, tief -> hoch, je 0..1
    t: 0
  };
  const amp = () => (state.reduced ? 0 : state.fx.amp);

  // ================= Automatische Qualität =================
  const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4;
  const Q = { v: cores <= 2 || mem <= 2 ? 0.5 : coarse && (cores <= 4 || mem <= 3) ? 0.8 : 1, acc: 0, n: 0, good: 0, ups: 0 };
  function setQuality(v) {
    const before = dpr();
    Q.v = clamp(v, 0.3, 1);
    document.body.classList.toggle('lowq', Q.v <= 0.5); // schaltet teure CSS-Weichzeichner ab
    if (before !== dpr()) sizeAll();
  }
  const dpr = () => Math.min(Q.v < 0.65 ? 1 : 2, window.devicePixelRatio || 1);
  function measure(raw) {
    if (raw > 0.2) { Q.acc = Q.n = 0; return; } // Tab war im Hintergrund
    Q.acc += raw; Q.n++;
    if (Q.acc < 1.5) return;
    const avg = Q.acc / Q.n; Q.acc = Q.n = 0;
    if (avg > 1 / 48) { Q.good = 0; if (Q.v > 0.3) setQuality(Q.v - 0.2); }
    else if (avg < 1 / 56) { if (++Q.good >= 6 && Q.ups < 2 && Q.v < 1) { Q.ups++; Q.good = 0; setQuality(Q.v + 0.2); } }
    else Q.good = 0;
  }

  // ================= Musikanalyse =================
  // Echte Frequenzen per Web Audio. Geht das nicht (kopiergeschützte ganze Lieder),
  // läuft ein gleichmäßiger Ersatzrhythmus mit 120 BPM.
  const band = (d, from, to) => { let s = 0; for (let i = from; i < to; i++) s += d[i]; return s / (to - from); };
  const NB = state.spec.length;
  const EDGES = Array.from({ length: NB + 1 }, (_, i) => Math.round(1 + Math.pow(i / NB, 2.1) * 149)); // log-ähnlich bis ~13 kHz
  for (let i = 1; i <= NB; i++) EDGES[i] = Math.max(EDGES[i], EDGES[i - 1] + 1);
  const specPeak = new Float32Array(NB).fill(60);
  const Beat = {
    analyser: null, data: null, playing: false, fake: false, silentFor: 0,
    avgBass: 0, avgHigh: 0, lastBeat: 0, lastHat: 0,
    peak: { bass: 1, mid: 1, high: 1, all: 1 },
    use(analyser) { this.analyser = analyser; this.data = analyser ? new Uint8Array(analyser.frequencyBinCount) : null; this.silentFor = 0; this.fake = !analyser; },
    update(dt, now) {
      if (!this.playing) {
        const k = ease(dt, 4);
        state.level = lerp(state.level, 0, k); state.bass = lerp(state.bass, 0, k);
        state.mid = lerp(state.mid, 0, k); state.high = lerp(state.high, 0, k);
        for (let i = 0; i < NB; i++) state.spec[i] = lerp(state.spec[i], 0, k);
        state.pulse *= Math.exp(-dt * 6); state.hat *= Math.exp(-dt * 12); return;
      }
      let bass, mid, high, all, beat = false, hat = false;
      const spec = state.spec, up = ease(dt, 28), down = ease(dt, 9);
      const setSpec = (i, v) => { spec[i] = lerp(spec[i], v, v > spec[i] ? up : down); };
      if (this.analyser && !this.fake) {
        const d = this.data;
        this.analyser.getByteFrequencyData(d);
        // fftSize 512 bei 44,1 kHz: 1 Bin ≈ 86 Hz
        const rb = band(d, 1, 4), rm = band(d, 4, 30), rh = band(d, 30, 100), ra = band(d, 0, 128);
        if (ra < 1) { this.silentFor += dt; if (this.silentFor > 1.5) this.fake = true; } else this.silentFor = 0;
        const P = this.peak, f = Math.exp(-dt * 0.24);
        P.bass = Math.max(P.bass * f, rb, 1); P.mid = Math.max(P.mid * f, rm, 1);
        P.high = Math.max(P.high * f, rh, 1); P.all = Math.max(P.all * f, ra, 1);
        bass = rb / P.bass; mid = rm / P.mid; high = rh / P.high; all = ra / P.all;
        this.avgBass = lerp(this.avgBass, rb, ease(dt, 3)); this.avgHigh = lerp(this.avgHigh, rh, ease(dt, 5));
        if (rb > this.avgBass * 1.15 && rb > 80 && now - this.lastBeat > 250) { beat = true; this.lastBeat = now; }
        if (rh > this.avgHigh * 1.25 && rh > 20 && now - this.lastHat > 110) { hat = true; this.lastHat = now; }
        for (let i = 0; i < NB; i++) {
          const v = band(d, EDGES[i], EDGES[i + 1]);
          specPeak[i] = Math.max(specPeak[i] * f, v, 40);
          setSpec(i, Math.pow(v / specPeak[i], 1.8)); // Kontrast: leise Bänder bleiben unten
        }
      }
      if (this.fake || !this.analyser) {
        const ph = (now % 500) / 500, bar = Math.floor(now / 500) % 4; // Vierertakt: Schlag 1 und 3 betont
        const kick = Math.max(0, 1 - ph * 2.5) * (bar % 2 ? 0.75 : 1);
        bass = kick; mid = 0.5 + 0.3 * Math.sin(now / 900); high = 0.4 + 0.4 * Math.max(0, Math.cos(ph * Math.PI * 4));
        all = 0.55 + 0.35 * Math.cos(ph * TAU);
        if (now - this.lastBeat >= 500) { beat = true; this.lastBeat = now - (now % 500); }
        if (now - this.lastHat >= 250) { hat = true; this.lastHat = now - (now % 250); }
        for (let i = 0; i < NB; i++) {
          const x = i / NB;
          setSpec(i, clamp(kick * Math.max(0, 1 - x * 3) + (0.3 + 0.25 * Math.sin(now / 340 + i * 0.9) + 0.2 * Math.sin(now / 190 - i * 1.7)) * (1 - x * 0.5) + high * x * 0.3, 0.04, 1));
        }
      }
      state.level = lerp(state.level, all, ease(dt, 17));
      state.bass = lerp(state.bass, bass, ease(dt, 26));
      state.mid = lerp(state.mid, mid, ease(dt, 13));
      state.high = lerp(state.high, high, ease(dt, 21));
      if (beat) { state.pulse = 1; state.beats++; onBeat(now); } else state.pulse *= Math.exp(-dt * 7.5);
      if (hat) { state.hat = 1; onHat(); } else state.hat *= Math.exp(-dt * 15);
    }
  };

  // Mittelpunkt der Lichteffekte (die Karte); wird vom Spiel gesetzt
  const focus = { x: 0.5, y: 0.42, r: 90 };
  let lastWave = 0;
  function onBeat(now) { // Bass: weiche, große Lichtwelle (höchstens etwa zwei pro Sekunde)
    if (state.mode !== 'party' || !amp() || state.bass < 0.6 || now - lastWave < 480) return;
    lastWave = now;
    wave(focus.x * innerWidth, focus.y * innerHeight, blobs[state.beats % blobs.length].col, 0.3 * Math.min(1.2, amp()));
  }
  function onHat() { // Höhen: kleine Funkelpunkte rund um die Karte
    if (state.mode !== 'party' || !amp() || back.length > 60) return;
    const n = Math.round(rnd(0.4, 2) * amp() * Q.v);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, r = focus.r * rnd(1.05, 1.9);
      add(back, { x: focus.x * innerWidth + Math.cos(a) * r, y: focus.y * innerHeight + Math.sin(a) * r * 1.2, vx: 0, vy: -rnd(8, 30), life: rnd(0.35, 0.8), size: rnd(3, 8), kind: 'glint', col: pick(['#ffffff', '#fff1b0', '#ffd866']) });
    }
  }

  // ================= Vorgezeichnete Bilder (Sprites) =================
  // SVG-Motive einmal als Bild ablegen: in Safari kostet jedes drawImage mit SVG sonst viel Zeit
  const cache = new Map();
  function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function cached(key, make) { let s = cache.get(key); if (!s) { s = make(); if (s) cache.set(key, s); } return s; }
  const motif = (key, gold) => cached(`m${key}${gold ? 'g' : ''}`, () => {
    const img = window.Chochloma && window.Chochloma.motifs[key];
    if (!img || !img.complete || !img.naturalWidth) return null;
    const k = 3, c = canvas(img.naturalWidth * k, img.naturalHeight * k), x = c.getContext('2d');
    x.drawImage(img, 0, 0, c.width, c.height);
    if (gold) { // vergolden: Farbe ersetzen, Schattierung behalten
      x.globalCompositeOperation = 'color'; x.fillStyle = '#ffc13a'; x.fillRect(0, 0, c.width, c.height);
      x.globalCompositeOperation = 'soft-light'; x.fillStyle = '#ffe9a0'; x.fillRect(0, 0, c.width, c.height);
      x.globalCompositeOperation = 'destination-in'; x.drawImage(img, 0, 0, c.width, c.height);
    }
    return { c, w: img.naturalWidth, h: img.naturalHeight };
  });
  const glowDot = (hex) => cached('d' + hex, () => {
    const c = canvas(64, 64), x = c.getContext('2d'), [r, g, b] = hex2rgb(hex);
    const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.16, `rgba(${r},${g},${b},.95)`);
    gr.addColorStop(0.4, `rgba(${r},${g},${b},.28)`); gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return { c, w: 64, h: 64 };
  });
  const starShape = (hex, points) => cached(`s${points}${hex}`, () => {
    const c = canvas(64, 64), x = c.getContext('2d');
    x.translate(32, 32); x.beginPath();
    for (let i = 0; i < points * 2; i++) { const r = i % 2 ? (points === 4 ? 5 : 12) : 29, a = (i / (points * 2)) * TAU - Math.PI / 2; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    x.closePath(); x.fillStyle = hex; x.fill(); return { c, w: 64, h: 64 };
  });

  // ================= Funken und Konfetti =================
  // back: hinter dem Spiel (auf der Motiv-Leinwand), front: darüber (Leinwand nur sichtbar, solange etwas fliegt)
  const back = [], front = [];
  const pc = document.getElementById('particles'), pctx = pc.getContext('2d');
  const fc = document.getElementById('sparks'), fctx = fc.getContext('2d');
  function add(pool, p) {
    if (pool.length > 460 * Q.v) return;
    p.age = 0; p.vx = p.vx || 0; p.vy = p.vy || 0; p.g = p.g || 0; p.drag = p.drag || 0;
    p.rot = p.rot === undefined ? Math.random() * TAU : p.rot; p.vr = p.vr || 0; p.ph = Math.random() * TAU;
    pool.push(p);
  }
  function drawPool(pool, ctx, dt) {
    for (let i = pool.length - 1; i >= 0; i--) {
      const p = pool[i];
      p.age += dt;
      if (p.age < 0) continue; // startet verzögert
      if (p.age >= p.life || p.y > innerHeight + 50) { pool[i] = pool[pool.length - 1]; pool.pop(); continue; }
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vy = p.vy * k + p.g * dt;
      p.x += (p.vx + (p.sway ? Math.sin(p.ph + p.age * 2.4) * p.sway : 0)) * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      const q = p.age / p.life;
      let a = Math.min(1, (1 - q) * 2.5) * (p.alpha || 1), s = p.size;
      if (p.kind === 'dot') { ctx.globalCompositeOperation = 'lighter'; blit(ctx, glowDot(p.col), p.x, p.y, s * 3 * (1 - q * 0.5), 0, 1, a); ctx.globalCompositeOperation = 'source-over'; }
      else if (p.kind === 'glint') { const b = Math.sin(q * Math.PI); ctx.globalCompositeOperation = 'lighter'; blit(ctx, starShape(p.col, 4), p.x, p.y, s * 2.4 * b, 0, 1, b); ctx.globalCompositeOperation = 'source-over'; }
      else if (p.kind === 'star') blit(ctx, starShape(p.col, 5), p.x, p.y, s * 2.2, p.rot, Math.cos(p.ph + p.age * 5), a);
      else if (p.kind === 'rect') { // Papierschnipsel, der sich beim Fallen dreht
        ctx.globalAlpha = a; ctx.fillStyle = p.col; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.scale(1, Math.cos(p.ph + p.age * 8));
        ctx.fillRect(-s / 2, -s * 0.35, s, s * 0.7); ctx.restore();
      } else { const m = motif(p.kind, p.gold); if (m) blit(ctx, m, p.x, p.y, s * 3.2, p.rot, 1, a); }
    }
    ctx.globalAlpha = 1;
  }
  function blit(ctx, sp, x, y, size, rot, flip, alpha) {
    if (!sp || alpha <= 0.01 || size < 0.3) return;
    const w = size, h = size * sp.h / sp.w;
    ctx.globalAlpha = Math.min(1, alpha);
    if (!rot && flip === 1) { ctx.drawImage(sp.c, x - w / 2, y - h / 2, w, h); return; }
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(flip, 1);
    ctx.drawImage(sp.c, -w / 2, -h / 2, w, h); ctx.restore();
  }
  let frontOn = false, rainLeft = 0, rainAcc = 0;
  function drawFront(dt) {
    if (rainLeft > 0) {
      rainLeft -= dt; rainAcc += dt * 46 * state.fx.confetti * Q.v;
      while (rainAcc > 1) { rainAcc--; confettiPiece({ x: Math.random() * innerWidth, y: -20, vx: rnd(-20, 20), vy: rnd(110, 210), sway: rnd(20, 60), g: 0, drag: 0, life: 9 }); }
    }
    if (!front.length) { if (frontOn) { frontOn = false; fc.style.display = 'none'; } return; }
    if (!frontOn) { frontOn = true; fc.style.display = 'block'; }
    const d = dpr();
    fctx.setTransform(d, 0, 0, d, 0, 0); fctx.clearRect(0, 0, innerWidth, innerHeight);
    drawPool(front, fctx, dt);
  }

  // Funkenstoß: o = { n, cols, speed, size, g, life, angle, spread, kinds, back }
  function burst(x, y, o = {}) {
    if (state.reduced) return;
    const n = Math.max(1, Math.round((o.n || 10) * state.fx.parts * Q.v)), cols = o.cols || GOLD;
    for (let i = 0; i < n; i++) {
      const a = o.angle === undefined ? Math.random() * TAU : o.angle + rnd(-1, 1) * (o.spread || 0.6), v = (o.speed || 160) * rnd(0.35, 1);
      add(o.back ? back : front, { x: x + rnd(-1, 1) * (o.area || 0), y: y + rnd(-1, 1) * (o.area || 0), vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: o.g === undefined ? 260 : o.g, drag: 2.6,
        life: (o.life || 0.7) * rnd(0.6, 1.1), size: (o.size || 5) * rnd(0.6, 1.3), kind: pick(o.kinds || ['dot', 'dot', 'glint']), col: pick(cols), gold: true, vr: rnd(-5, 5) });
    }
  }
  const edgePoint = (r) => { // zufälliger Punkt auf dem Kartenrand
    const t = Math.random() * 2 * (r.width + r.height);
    if (t < r.width) return [r.left + t, r.top];
    if (t < r.width + r.height) return [r.right, r.top + t - r.width];
    if (t < 2 * r.width + r.height) return [r.left + t - r.width - r.height, r.bottom];
    return [r.left, r.top + t - 2 * r.width - r.height];
  };
  // Goldene Lichtpunkte sammeln sich an den Kartenkanten
  function gather(rect, cols = GOLD, n = 34) {
    if (state.reduced) return;
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    for (let i = Math.round(n * state.fx.parts * Q.v); i > 0; i--) {
      const [x, y] = edgePoint(rect), life = rnd(0.28, 0.48), f = rnd(0.45, 1);
      const ox = (x - cx) * f, oy = (y - cy) * f;
      add(front, { x: x + ox, y: y + oy, vx: -ox / life, vy: -oy / life, life, size: rnd(3, 6), kind: 'dot', col: pick(cols) });
    }
  }
  // Funken sprühen von den Kartenkanten weg
  function edgeSparks(rect, cols = GOLD, n = 30, speed = 170) {
    if (state.reduced) return;
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    for (let i = Math.round(n * state.fx.parts * Q.v); i > 0; i--) {
      const [x, y] = edgePoint(rect), a = Math.atan2(y - cy, x - cx) + rnd(-0.5, 0.5), v = speed * rnd(0.3, 1);
      add(front, { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 240, drag: 2.4, life: rnd(0.4, 0.9), size: rnd(3, 7), kind: pick(['dot', 'dot', 'glint']), col: pick(cols) });
    }
  }

  const MOTIFS = ['cherry', 'leaf', 'flower', 'berries', 'curl'];
  const CONFETTI = KEYS.map((k) => COLORS[k].glow);
  function confettiPiece(o) {
    const r = Math.random();
    const kind = r < 0.42 ? 'rect' : r < 0.62 ? 'dot' : r < 0.8 ? 'star' : pick(MOTIFS);
    add(front, { vr: rnd(-4, 4), kind, gold: kind !== 'berries' && Math.random() < 0.35, size: kind === 'rect' ? rnd(7, 12) : kind === 'dot' ? rnd(4, 7) : rnd(7, 11),
      col: kind === 'rect' ? pick(CONFETTI) : pick(GOLD), ...o });
  }
  // Konfetti-Explosion: goldene Punkte, Sterne und Chochloma-Motive. power steigt mit der Serie richtiger Antworten.
  function confettiBurst(colorKey, power = 1, at) {
    const c = COLORS[colorKey] || COLORS.rot, main = [c.light, c.glow, c.dark];
    const many = (state.reduced ? 0.25 : state.fx.confetti) * Q.v * power * (coarse ? 0.8 : 1);
    const x = at ? at.x : innerWidth / 2, y = at ? at.y : innerHeight * 0.45, v = Math.min(1.25, Math.max(0.8, innerHeight / 800));
    const shot = (n, px, py, ang, spread, speed, delay) => {
      for (let i = 0; i < n; i++) {
        const a = ang + rnd(-spread, spread), s = speed * v * rnd(0.35, 1);
        confettiPiece({ x: px, y: py, vx: Math.cos(a) * s, vy: Math.sin(a) * s, g: 460, drag: 2.5, sway: rnd(0, 30), life: rnd(2, 3.6), ...(Math.random() < 0.3 ? { col: pick(main) } : {}) });
        front.length && (front[front.length - 1].age = -delay);
      }
    };
    shot(Math.round(90 * many), x, y, -Math.PI / 2, 1.1, 1250, 0);
    if (state.reduced || power < 0.9) return;
    shot(Math.round(30 * many), 0, innerHeight * 0.72, -1.05, 0.5, 1300, 0.16);
    shot(Math.round(30 * many), innerWidth, innerHeight * 0.72, -2.09, 0.5, 1300, 0.16);
  }
  function rain(seconds) {
    rainLeft = state.reduced ? 0 : seconds;
    if (!rainLeft) front.forEach((p) => { p.life = Math.min(p.life, Math.max(0, p.age) + 0.5); }); // Rest schnell ausblenden
  }

  // ================= Polarlicht, Lavalampe, Lichtwellen =================
  const aur = document.getElementById('aurora'), actx = aur.getContext('2d');
  const bg = document.getElementById('bgPattern');
  const blobs = Array.from({ length: 8 }, (_, i) => ({
    ci: i * 3, col: PALETTE[(i * 3) % PALETTE.length].slice(),
    ax: rnd(0.22, 0.5), ay: rnd(0.18, 0.5), fx: rnd(0.3, 0.75), fy: rnd(0.25, 0.65), ph: Math.random() * TAU, r: rnd(0.26, 0.44), change: rnd(0, 4)
  }));
  const ribbons = [0.2, 0.46, 0.78].map((y, i) => ({ y, i, ph: i * 2.1, strip: canvas(1, 48) }));
  const waves = [];
  let aurDt = 0, frame = 0;
  // Weiche Lichtwelle von (x, y) aus, in CSS-Pixeln
  function wave(x, y, col, strength = 0.5, size = 0.75) {
    if (state.reduced || waves.length > 5) return;
    waves.push({ x, y, col: typeof col === 'string' ? hex2rgb(col) : col.slice(), a: strength, age: 0, size });
  }
  const calmCols = (k) => [hex2rgb(COLORS[k].glow), hex2rgb(COLORS[k].dark), hex2rgb(COLORS[k].light)];
  const HOT = [[255, 130, 20], [255, 60, 30], [220, 20, 40]], WIN = [[255, 190, 50], [255, 140, 20], [255, 64, 88], [255, 216, 102]];
  function drawAurora(dtFrame) {
    // Im Ruhezustand reicht die halbe Bildrate, auf schwachen Geräten ein Drittel
    aurDt += dtFrame; frame++;
    const skip = Q.v < 0.5 ? 3 : state.mode === 'party' || waves.length ? 1 : 2;
    if (frame % skip) return;
    const dt = aurDt; aurDt = 0;
    const w = aur.width, h = aur.height, m = Math.max(w, h), A = amp(), party = state.mode === 'party';
    const speed = state.reduced ? 0.2 : (party ? 1 + state.level * 0.9 * A : state.mode === 'calm' ? 0.4 : 0.55) * state.fx.speed;
    const base = party ? 0.46 : state.mode === 'calm' ? 0.46 : state.mode === 'win' ? 0.4 : 0.36;
    const alpha = Math.min(0.8, (base + (party ? state.level * 0.16 * A + state.pulse * 0.1 * A : 0)) * 0.55); // nur ein Hauch: das Hintergrundbild bleibt erkennbar
    const calm = state.mode === 'calm' && state.calmColor ? calmCols(state.calmColor) : null;
    const acc = !calm && state.accent ? calmCols(state.accent) : null;
    const target = (i, ci) => {
      let c = state.mode === 'win' ? WIN[i % 4] : calm ? calm[i % 3] : acc && (state.mode === 'idle' ? i % 4 !== 3 : i % 3 === 0) ? acc[i % 2] : PALETTE[ci % PALETTE.length];
      if (state.tension > 0) { const k = state.tension * 0.75, t = HOT[i % 3]; c = c.map((v, n) => lerp(v, t[n], k)); }
      return c;
    };
    const mix = ease(dt, 1.8);
    actx.setTransform(1, 0, 0, 1, 0, 0);
    actx.globalCompositeOperation = 'source-over';
    actx.clearRect(0, 0, w, h);
    actx.globalCompositeOperation = 'lighter';
    blobs.forEach((b, i) => {
      b.ph += dt * speed; b.change -= dt * speed;
      if (b.change <= 0) { b.ci += 1 + Math.floor(Math.random() * 5); b.change = rnd(4, 8); }
      const tc = target(i, b.ci);
      for (let k = 0; k < 3; k++) b.col[k] = lerp(b.col[k], tc[k], mix);
      const x = w * (0.5 + b.ax * Math.sin(b.ph * b.fx + i)) + par.x * 0.25, y = h * (0.5 + b.ay * Math.cos(b.ph * b.fy + i * 1.7)) + par.y * 0.25;
      const r = m * b.r * (1 + (party ? state.pulse * 0.08 * A : 0));
      const [cr, cg, cb] = b.col.map(Math.round), g = actx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${cr},${cg},${cb},${alpha * 0.8})`); g.addColorStop(0.5, `rgba(${cr},${cg},${cb},${alpha * 0.28})`); g.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
      actx.fillStyle = g; actx.fillRect(x - r, y - r, r * 2, r * 2);
    });
    // Polarlicht-Vorhänge: schmale Säulen mit weichem Verlauf, die in Wellen wandern
    const step = Q.v < 0.5 ? 3 : 2;
    ribbons.forEach((rb) => {
      rb.ph += dt * speed * (0.35 + rb.i * 0.12);
      const [cr, cg, cb] = blobs[rb.i * 2 + 1].col.map(Math.round), sx = rb.strip.getContext('2d');
      const g = sx.createLinearGradient(0, 0, 0, 48);
      g.addColorStop(0, `rgba(${cr},${cg},${cb},0)`); g.addColorStop(0.72, `rgba(${cr},${cg},${cb},.75)`); g.addColorStop(0.82, `rgba(${cr},${cg},${cb},.9)`); g.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
      sx.clearRect(0, 0, 1, 48); sx.fillStyle = g; sx.fillRect(0, 0, 1, 48);
      const len = h * (0.26 + (party ? state.mid * 0.08 * A : 0));
      for (let x = 0; x < w; x += step) {
        const u = x / w;
        const y = h * rb.y + Math.sin(u * 4.2 + rb.ph) * h * 0.06 + Math.sin(u * 9 - rb.ph * 1.6) * h * 0.022;
        actx.globalAlpha = alpha * (0.34 + 0.3 * Math.sin(u * 7 + rb.ph * 2.2 + rb.i));
        actx.drawImage(rb.strip, x, y - len * 0.8, step, len);
      }
    });
    actx.globalAlpha = 1;
    // Bildmitte ruhig halten
    actx.globalCompositeOperation = 'destination-out';
    const cg = actx.createRadialGradient(w / 2, h * 0.45, 0, w / 2, h * 0.45, m * 0.42);
    cg.addColorStop(0, `rgba(0,0,0,${state.mode === 'calm' || state.mode === 'win' ? 0.2 : 0.62})`); cg.addColorStop(1, 'rgba(0,0,0,0)');
    actx.fillStyle = cg; actx.fillRect(0, 0, w, h);
    // Lichtwellen
    actx.globalCompositeOperation = 'lighter';
    const sx = w / innerWidth;
    for (let i = waves.length - 1; i >= 0; i--) {
      const v = waves[i]; v.age += dt;
      const q = v.age / 1.15; if (q >= 1) { waves.splice(i, 1); continue; }
      const r = Math.max(1, m * v.size * (1 - Math.pow(1 - q, 2.2))), a = v.a * (1 - q) * Math.min(1, q * 8), [r0, g0, b0] = v.col.map(Math.round);
      const g = actx.createRadialGradient(v.x * sx, v.y * sx, r * 0.35, v.x * sx, v.y * sx, r);
      g.addColorStop(0, `rgba(${r0},${g0},${b0},0)`); g.addColorStop(0.72, `rgba(${r0},${g0},${b0},${a})`); g.addColorStop(1, `rgba(${r0},${g0},${b0},0)`);
      actx.fillStyle = g; actx.fillRect(0, 0, w, h);
    }
  }

  // ================= Parallaxe =================
  // Sanftes Eigenschweben + Finger/Maus (+ Neigung des Handys, wo der Browser sie ohne Nachfrage liefert)
  const par = { x: 0, y: 0, tx: 0, ty: 0, push: 0 };
  addEventListener('pointermove', (e) => { par.tx = (e.clientX / innerWidth - 0.5) * -16; par.ty = (e.clientY / innerHeight - 0.5) * -12; }, { passive: true });
  if (coarse) addEventListener('deviceorientation', (e) => { if (e.gamma == null) return; par.tx = clamp(e.gamma, -30, 30) * -0.6; par.ty = clamp((e.beta || 45) - 45, -30, 30) * -0.4; });
  function updateParallax(dt) {
    if (state.reduced) { par.x = par.y = 0; bg.style.transform = 'scale(1.06)'; return; }
    par.push *= Math.exp(-dt * 2.6);
    const k = ease(dt, 3);
    par.x = lerp(par.x, par.tx + Math.sin(state.t * 0.16) * 7 + par.push, k);
    par.y = lerp(par.y, par.ty + Math.cos(state.t * 0.13) * 6, k);
    const s = 1.07 + (state.mode === 'party' ? state.bass * 0.012 * amp() : 0);
    bg.style.transform = `translate3d(${(par.x * 0.5).toFixed(2)}px,${(par.y * 0.5).toFixed(2)}px,0) scale(${s.toFixed(4)})`;
  }

  // ================= Schwebende Motive in drei Tiefenebenen =================
  const DEPTHS = [{ z: 0.45, a: 0.4 }, { z: 0.8, a: 0.65 }, { z: 1.35, a: 0.8 }];
  const MOTIF_KEYS = ['cherry', 'leaf', 'curl', 'flower', 'berries', 'cherry', 'leaf', 'curl', 'note1', 'note2', 'note3'];
  const WIN_KEYS = ['cherry', 'leaf', 'star', 'note1', 'note2', 'star', 'flower'];
  let parts = [];
  function spawn(anywhere) {
    const win = state.mode === 'win', r = Math.random(), d = DEPTHS[r < 0.45 ? 0 : r < 0.8 ? 1 : 2];
    const isDot = !win && Math.random() < 0.5;
    // Motive eher an den Rändern, die Mitte gehört der Karte
    const side = Math.random() < 0.72, x = side ? (Math.random() < 0.5 ? rnd(-0.02, 0.24) : rnd(0.76, 1.02)) : Math.random();
    return { d, isDot, win, key: pick(win ? WIN_KEYS : MOTIF_KEYS), gold: win || Math.random() < 0.4, x: x * innerWidth, y: anywhere ? Math.random() * innerHeight : innerHeight + 40,
      vx: rnd(-7, 7), vy: -rnd(14, 34) * d.z, rot: rnd(-0.6, 0.6), vr: rnd(-0.5, 0.5), s: isDot ? rnd(2, 4.5) * d.z : rnd(24, 36) * d.z, tw: Math.random() * TAU, life: 0, col: pick(GOLD) };
  }
  function drawParticles(dt) {
    const base = state.reduced ? 0 : state.mode === 'party' ? 26 : state.mode === 'win' ? 34 : state.mode === 'calm' ? 18 : 16;
    const want = Math.round(base * state.fx.parts * Q.v);
    while (parts.length < want) parts.push(spawn(state.t < 1 || state.mode === 'win'));
    if (!parts.length && !back.length) { if (!pc.dataset.clear) { pctx.setTransform(1, 0, 0, 1, 0, 0); pctx.clearRect(0, 0, pc.width, pc.height); pc.dataset.clear = '1'; } return; }
    delete pc.dataset.clear;
    const d = dpr(), A = amp(), party = state.mode === 'party';
    pctx.setTransform(d, 0, 0, d, 0, 0); pctx.clearRect(0, 0, innerWidth, innerHeight);
    const boost = (party ? 1 + (state.level * 1.1 + state.pulse * 0.6) * A : 0.8) * state.fx.speed;
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.x += (p.vx + Math.sin(p.tw * 0.35) * 8 * p.d.z) * dt * boost; p.y += p.vy * dt * boost; p.rot += p.vr * dt; p.tw += dt * 2.2; p.life += dt;
      if (p.y < -70 || p.x < -90 || p.x > innerWidth + 90) { if (parts.length > want) parts.splice(i, 1); else parts[i] = spawn(false); continue; }
      if ((parts.length > want || p.win !== (state.mode === 'win')) && !p.out) p.out = p.life; // überzählige Teilchen weich ausblenden
      const fade = Math.min(1, p.life / 1.2) * (p.out ? Math.max(0, 1 - (p.life - p.out) / 0.8) : 1);
      if (p.out && fade <= 0) { parts.splice(i, 1); continue; }
      const x = p.x + par.x * p.d.z * 1.6, y = p.y + par.y * p.d.z * 1.6;
      const mid = Math.min(1, Math.abs(x / innerWidth - 0.5) / 0.3), calm = 0.3 + 0.7 * mid; // zur Mitte hin zurückhaltender
      const tw = 0.6 + 0.4 * Math.sin(p.tw);
      if (p.isDot) { pctx.globalCompositeOperation = 'lighter'; blit(pctx, glowDot(p.col), x, y, p.s * 4.4 * (1 + state.pulse * 0.4 * A), 0, 1, fade * tw * p.d.a * calm); pctx.globalCompositeOperation = 'source-over'; }
      else blit(pctx, p.key === 'star' ? starShape(p.col, 5) : motif(p.key, p.gold), x, y, (p.key === 'star' ? 0.7 : 1) * p.s * (1 + state.pulse * 0.1 * A), p.rot, 1, fade * p.d.a * (0.75 + 0.25 * tw) * calm);
    }
    drawPool(back, pctx, dt);
    pctx.globalAlpha = 1;
  }

  // ================= Puls auf Elementen =================
  // Nutzt die Einzel-Eigenschaften scale/rotate, damit GSAP (transform) nicht überschrieben wird
  const glow = document.getElementById('beatGlow');
  const pulseTargets = [];
  let wasParty = false;
  function applyPulse() {
    const party = state.mode === 'party';
    if (!party && !wasParty) return;
    wasParty = party;
    const A = amp(), k = party ? (state.level * 0.4 + state.pulse * 0.6) * A : 0;
    glow.style.opacity = party ? (0.18 + k * 0.4).toFixed(3) : '0';
    glow.style.scale = (1 + k * 0.12).toFixed(3);
    pulseTargets.forEach(({ el, amount, tilt }) => {
      el.style.scale = (1 + k * amount).toFixed(3);
      if (tilt) { el.style.rotate = `${(state.beats % 2 ? 1 : -1) * state.pulse * tilt * Math.min(1, A)}deg`; el.style.translate = `0 ${(-state.pulse * 3 * A).toFixed(1)}px`; }
    });
  }

  // ================= Equalizer (Balken) =================
  let bars = [];
  function buildEqualizer(container) {
    container.innerHTML = KEYS.concat(KEYS.slice(0, 4)).map((k) => `<i style="background:linear-gradient(0deg,${COLORS[k].dark},${COLORS[k].glow} 45%,${COLORS[k].light})"></i>`).join('');
    bars = [...container.children];
  }
  let barsOn = false;
  function drawBars() {
    const on = Beat.playing || state.level > 0.02;
    if (!on && !barsOn) return;
    barsOn = on;
    const k = state.reduced ? 0.5 : 1;
    bars.forEach((b, i) => { b.style.transform = `scaleY(${on ? (0.08 + state.spec[Math.floor(i * NB / bars.length)] * 0.9 * k).toFixed(3) : 0.08})`; });
  }

  // ================= Kreis-Visualizer um das Fragezeichen =================
  let viz = null;
  function setViz(cv, active) { viz = { cv, ctx: cv.getContext('2d'), active, clear: true }; }
  function drawViz() {
    if (!viz) return;
    const { cv, ctx } = viz;
    if (!viz.active() || state.reduced) { if (!viz.clear) { ctx.clearRect(0, 0, cv.width, cv.height); viz.clear = true; } return; }
    viz.clear = false;
    const S = cv.width, c = S / 2, r0 = S * 0.383, max = S * 0.115, N = 56;
    ctx.clearRect(0, 0, S, S);
    ctx.lineCap = 'round'; ctx.lineWidth = S * 0.0135;
    const hue = state.t * 24, T = state.tension;
    for (let i = 0; i < N; i++) {
      // gespiegelt: Bass unten, Höhen oben
      const half = i < N / 2 ? i : N - 1 - i, v = state.spec[Math.min(NB - 1, Math.floor(half / (N / 2) * NB))];
      const a = Math.PI / 2 + (i + 0.5) / N * TAU, len = S * 0.006 + max * Math.min(1, v * (0.55 + 0.45 * Math.min(1.2, amp())));
      const h = T > 0.02 ? lerp(40, 2, T) : (hue + half * 9) % 360;
      ctx.strokeStyle = `hsla(${h},100%,${62 + v * 14}%,${0.5 + v * 0.5})`;
      ctx.beginPath(); ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0); ctx.lineTo(c + Math.cos(a) * (r0 + len), c + Math.sin(a) * (r0 + len)); ctx.stroke();
    }
  }

  // ================= Hauptschleife =================
  const frameHooks = [];
  let last = performance.now();
  function loop(now) {
    requestAnimationFrame(loop); // zuerst: ein Fehler in einem Effekt darf Uhr und Animationen nicht anhalten
    const raw = (now - last) / 1000, dt = Math.min(0.05, raw); last = now;
    measure(raw);
    if (!state.frozen) { // Pause: das Bild bleibt stehen, nur Funken (Knöpfe) und die Uhr laufen weiter
      state.t += dt;
      Beat.update(dt, now);
      updateParallax(dt);
      drawAurora(dt);
      drawParticles(dt);
      applyPulse();
      drawBars();
      drawViz();
    }
    drawFront(dt);
    frameHooks.forEach((f) => f(dt, now));
  }

  function sizeAll() {
    const d = dpr();
    aur.width = Math.ceil(innerWidth / 6); aur.height = Math.ceil(innerHeight / 6);
    [pc, fc].forEach((c) => { c.width = Math.round(innerWidth * d); c.height = Math.round(innerHeight * d); });
  }
  let sizeTimer = 0;
  addEventListener('resize', () => { clearTimeout(sizeTimer); sizeTimer = setTimeout(sizeAll, 120); }); // Adressleiste/Drehen
  sizeAll(); setQuality(Q.v);
  requestAnimationFrame(loop);

  window.Fx = {
    state, Beat, GOLD, focus,
    freeze(v) { state.frozen = v; },
    setMode(mode, colorKey) { state.mode = mode; if (colorKey) state.calmColor = colorKey; if (mode !== 'party') state.tension = 0; },
    setAccent(key) { state.accent = key || null; },
    setReduced(v) { state.reduced = v; if (v) { parts.length = front.length = back.length = waves.length = 0; rainLeft = 0; } },
    setLevel(name) { state.level_ = LEVELS[name] ? name : 'normal'; state.fx = LEVELS[state.level_]; document.body.dataset.fx = state.level_; },
    quality: () => Q.v, setQuality,
    nudge(px) { par.push += px; },           // Hintergrund gleitet beim Bildschirmwechsel mit
    addPulse(el, amount, tilt) { pulseTargets.push({ el, amount, tilt }); },
    onFrame(f) { frameHooks.push(f); },
    buildEqualizer, setViz, burst, gather, edgeSparks, wave, confettiBurst, rain, PALETTE
  };
})();
