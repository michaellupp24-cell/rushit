// RUSHIT – Bewegungs-Bausteine: Hauptmenü, Knöpfe, Fenster, Bildschirmwechsel, Spielerwechsel, Siegerehrung.
// Der Spielablauf selbst steht in app.js, gezeichnete Effekte (Funken, Licht) in fx.js.
(function () {
  const $ = (id) => document.getElementById(id);
  const gsap = window.gsap, Fx = window.Fx, S = Fx.state, COLORS = window.RUSHIT_COLORS;
  const off = () => S.reduced;
  const D = (s) => (S.reduced ? s * 0.35 : s);
  const center = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r }; };

  // ================= Licht über dem Hintergrund =================
  const flash = $('flash'), dimEl = $('dim');
  function pulse(color, strength = 0.5) { // weicher Lichtimpuls vom Bildrand
    flash.style.setProperty('--fc', color);
    gsap.killTweensOf(flash);
    gsap.timeline().to(flash, { opacity: off() ? strength * 0.4 : strength, duration: 0.14, ease: 'power2.out' }).to(flash, { opacity: 0, duration: D(0.8), ease: 'power2.inOut' });
  }
  function dim(v, dur = 0.15) { gsap.to(dimEl, { opacity: v, duration: dur, ease: 'power1.inOut', overwrite: true }); }

  // ================= Bildschirmwechsel =================
  // Alter Bildschirm gleitet weg, neuer kommt aus derselben Richtung; der Hintergrund zieht leicht mit.
  function swap(prev, next, dir, stillCurrent) {
    next.classList.add('active');
    Fx.nudge(-dir * 26);
    const x = off() ? 0 : dir * 46, d = D(380);
    const out = prev.animate([{ opacity: 1, translate: '0 0', scale: 1 }, { opacity: 0, translate: `${-x}px 0`, scale: 0.95 }], { duration: d * 0.75, easing: 'cubic-bezier(.5,0,.8,.4)', fill: 'forwards' });
    out.onfinish = () => { if (!stillCurrent(prev)) prev.classList.remove('active'); out.cancel(); };
    next.getAnimations().forEach((a) => a.cancel());
    next.animate([{ opacity: 0, translate: `${x}px 0`, scale: 0.97 }, { opacity: 1, translate: '0 0', scale: 1 }], { duration: d * 1.3, delay: d * 0.35, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' });
  }

  // ================= Knöpfe =================
  // Elastische Verformung + Lichtpunkte in der Knopffarbe. "scale/rotate" statt transform -> kein Streit mit GSAP.
  const SQUASH = { scale: ['1 1', '1.05 .86', '.96 1.07', '1.02 .98', '1 1'] };
  const SPECIAL = { // eigene Handschrift für einzelne Knöpfe
    btnSettings2: { rotate: ['0deg', '-25deg', '190deg', '180deg'], scale: ['1', '.85', '1.1', '1'] },
    btnHome: { rotate: ['0deg', '-18deg', '16deg', '-8deg', '0deg'], scale: ['1', '.85', '1.08', '1', '1'] },
    btnHow: { translate: ['0 0', '0 3px', '0 -9px', '0 0'], rotate: ['0deg', '0deg', '14deg', '0deg'] },
    btnPremium: { rotate: ['0deg', '-14deg', '14deg', '-7deg', '0deg'], scale: ['1', '1.18', '1.12', '1.04', '1'] },
    btnPlayersBack: { translate: ['0 0', '-9px 0', '3px 0', '0 0'] },
    btnReplay: { scale: ['1 1', '1.05 .86', '.96 1.07', '1 1'], rotate: ['0deg', '-4deg', '2deg', '0deg'] },
    btnNext: { translate: ['0 0', '-5px 0', '9px 0', '0 0'], scale: ['1 1', '.97 1.03', '1.04 .95', '1 1'] },
    btnVoteUp: { translate: ['0 0', '0 4px', '0 -12px', '0 0'], rotate: ['0deg', '8deg', '-14deg', '0deg'] },
    btnVoteDown: { translate: ['0 0', '0 -4px', '0 10px', '0 0'], rotate: ['0deg', '-8deg', '12deg', '0deg'] }
  };
  const BIG = ['btnStart', 'btnGo', 'btnReveal', 'btnReshuffle'];
  document.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('button, .switch-row, .apple-link');
    if (!b || b.disabled || e.button > 0 || b.classList.contains('tl-slot')) return;
    const flat = b.matches('.switch-row, .deck-card');
    if (!flat) b.animate(off() ? { scale: ['1', '.95', '1'] } : SPECIAL[b.id] || SQUASH, { duration: off() ? 160 : 440, easing: 'ease-out' });
    if (off() || flat) return;
    const gc = getComputedStyle(b).getPropertyValue('--gc').trim(), col = /^#[0-9a-f]{6}$/i.test(gc) ? gc : '#ffd866', big = BIG.includes(b.id);
    Fx.burst(e.clientX, e.clientY, { n: big ? 20 : 8, cols: [col, '#fff1b0', col], speed: big ? 280 : 150, size: big ? 5 : 4, life: 0.55 });
  }, true);

  // ================= Fenster weich schließen =================
  // Öffnen macht das CSS (Animation beim Einblenden). Beim Schließen setzt der Code überall nur hidden = true;
  // hier bleibt das Fenster dafür kurz sichtbar und blendet aus.
  const watcher = new MutationObserver((list) => list.forEach(({ target: m, oldValue }) => {
    if (!m.hidden) return m.classList.remove('closing');
    if (oldValue !== null) return; // war schon zu
    m.classList.add('closing');
    clearTimeout(m._close); m._close = setTimeout(() => m.classList.remove('closing'), off() ? 90 : 230);
  }));
  document.querySelectorAll('.modal').forEach((m) => watcher.observe(m, { attributes: true, attributeFilter: ['hidden'], attributeOldValue: true }));

  // ================= Hauptmenü =================
  let menu = [], menuOn = true;
  function runMenu(on) { menuOn = on; menu.forEach((a) => a.paused(!on || off())); }
  function startMenu(letters) {
    const logo = $('logo'), svg = logo.querySelector('svg'), bolt = logo.querySelector('#boltWrap');
    const deck = document.querySelector('.start-deck'), minis = gsap.utils.toArray('.start-deck .mini-card'), top = minis[minis.length - 1], mid = (minis.length - 1) / 2;
    // Buchstaben springen federnd und zeitversetzt an ihren Platz
    gsap.fromTo(letters, { y: (i) => (i % 2 ? 240 : -260), opacity: 0, scale: 0.4, rotation: () => gsap.utils.random(-35, 35) },
      { y: 0, scale: 1, rotation: 0, duration: D(1.15), ease: 'elastic.out(1, 0.55)', stagger: D(0.085) });
    gsap.to(letters, { opacity: 1, duration: D(0.2), stagger: D(0.085) });
    if (bolt) { gsap.set(bolt, { transformOrigin: '50% 50%' }); gsap.fromTo(bolt, { scale: 0, rotation: -40 }, { scale: 1, rotation: 0, duration: D(0.6), ease: 'back.out(3)', delay: D(0.75) }); }
    gsap.delayedCall(D(0.95), () => { if (menuOn) { const c = center(logo); Fx.burst(c.x, c.y, { n: 26, speed: 340, area: 60, life: 0.9 }); } });
    const fan = (k, r) => ({ rotation: (i) => (i - mid) * r, x: (i) => (i - mid) * k });
    gsap.set(minis, { transformOrigin: '50% 100%', ...fan(1.2, 1.4), y: (i) => -i * 2 });
    gsap.from(minis, { y: 60, opacity: 0, duration: D(0.6), ease: 'back.out(1.8)', stagger: 0.05, delay: D(0.35) });

    const paused = { paused: true };
    // Lichtreflex: eigene, filterfreie Kopie der Buchstaben, damit die Leucht-Filter nicht ständig neu gerechnet werden
    let shine = null;
    if (svg) {
      const NS = 'http://www.w3.org/2000/svg';
      shine = document.createElementNS(NS, 'svg');
      shine.setAttribute('viewBox', '0 0 1000 460'); shine.setAttribute('class', 'logo-shine'); shine.setAttribute('aria-hidden', 'true');
      shine.innerHTML = `<defs><linearGradient id="shineG" gradientUnits="userSpaceOnUse" x1="-300" y1="0" x2="-80" y2="60"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".95"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
        <g transform="rotate(-4 500 230) skewX(-6)" fill="url(#shineG)">${letters.map((t) => `<text class="L" x="${t.getAttribute('x')}" y="${t.getAttribute('y')}">${t.textContent}</text>`).join('')}</g>`;
      logo.appendChild(shine);
    }
    const idle = gsap.timeline({ repeat: -1, repeatDelay: 2.4, delay: 2, ...paused });
    if (shine) idle.set(shine, { opacity: 1 }).fromTo('#shineG', { attr: { x1: -300, x2: -80 } }, { attr: { x1: 1050, x2: 1270 }, duration: 1.1, ease: 'power1.inOut' }).set(shine, { opacity: 0 });
    idle.to(letters, { y: -24, duration: 0.22, ease: 'power2.out', stagger: 0.07 }, '+=2').to(letters, { y: 0, duration: 0.55, ease: 'bounce.out', stagger: 0.07 }, '<0.22');
    if (bolt) idle.to(bolt, { scale: 1.2, duration: 0.09 }, '<0.3').to(bolt, { scale: 1, duration: 0.5, ease: 'elastic.out(1.2, 0.4)' });

    menu = [
      idle,
      gsap.to(logo, { y: 7, duration: 2.6, ease: 'sine.inOut', yoyo: true, repeat: -1, ...paused }),
      gsap.to(deck, { y: -11, rotation: 1.2, duration: 2.1, ease: 'sine.inOut', yoyo: true, repeat: -1, ...paused }),
      gsap.timeline({ repeat: -1, repeatDelay: 1.6, delay: 1.6, ...paused })
        .to(minis, { ...fan(17, 10), duration: 0.7, ease: 'back.out(2)', stagger: 0.025 })
        .to(minis, { ...fan(1.2, 1.4), duration: 0.6, ease: 'power2.inOut' }, '+=0.9')
        // oberste Karte hebt sich an, als wollte sie gezogen werden
        .to(top, { y: -44, rotation: -7, scale: 1.07, rotationX: 16, transformPerspective: 600, duration: 0.5, ease: 'back.out(1.7)' }, '+=1.1')
        .to(top, { y: -(minis.length - 1) * 2, rotation: mid * 1.4, scale: 1, rotationX: 0, duration: 0.6, ease: 'bounce.out' }, '+=0.45')
    ];
    runMenu(menuOn);
  }

  // ================= Karten-Licht: Glanz und Schatten folgen der Drehung =================
  const shadow = $('cardShadow'), gloss = [...document.querySelectorAll('#activeCard .gloss')];
  function cardLight(deg, lift = 0) {
    const c = Math.cos(deg * Math.PI / 180), s = Math.abs(Math.sin(deg * Math.PI / 180));
    gloss.forEach((g) => { g.style.transform = `translateX(${(c * 90).toFixed(1)}%)`; g.style.opacity = Math.min(1, s * 1.5).toFixed(2); });
    shadow.style.transform = `translateY(${(lift * 22).toFixed(1)}px) scale(${((0.3 + 0.7 * Math.abs(c)) * (1 + lift * 0.12)).toFixed(3)},${(1 - lift * 0.15).toFixed(3)})`;
    shadow.style.opacity = (0.75 - lift * 0.35).toFixed(2);
  }
  // Farbiger Leuchtring hinter der Karte
  function ring(color) {
    const el = $('burstRing'); el.style.setProperty('--rc', color);
    gsap.fromTo(el, { scale: 0.55, opacity: off() ? 0.4 : 1 }, { scale: off() ? 1.1 : 2.1, opacity: 0, duration: D(0.8), ease: 'power2.out', overwrite: true });
  }

  // ================= Spielerwechsel =================
  const banner = $('turnBanner'), streak = $('lightStreak');
  let turnTl = null;
  function clearTurn() { if (turnTl) { turnTl.kill(); turnTl = null; } gsap.set([banner, streak], { opacity: 0 }); }
  // Name gleitet herein, danach läuft ein Lichtstreifen vom aktiven Spieler zum Kartenstapel
  function turnChange(text, colorKey, deckEl, big) {
    clearTurn();
    const c = COLORS[colorKey];
    Fx.setAccent(colorKey);
    banner.textContent = text; banner.style.cssText = `--l:${c.light};--d:${c.dark};--g:${c.glow}`;
    streak.style.setProperty('--g', c.glow);
    const tl = turnTl = gsap.timeline({ onComplete: () => { turnTl = null; } });
    tl.call(() => Fx.wave(innerWidth / 2, innerHeight * 0.15, c.glow, 0.45));
    if (big) tl.fromTo(banner, { xPercent: 120, skewX: -18, opacity: 0 }, { xPercent: 0, skewX: -6, opacity: 1, duration: D(0.42), ease: 'back.out(1.5)' })
      .to(banner, { xPercent: -125, skewX: -20, opacity: 0, duration: D(0.34), ease: 'power3.in' }, `+=${off() ? 0.5 : 0.6}`);
    if (off()) return;
    tl.call(() => {
      const chip = document.querySelector('.score-chip.active'); if (!chip || !deckEl.offsetWidth) return;
      const a = center(chip), b = center(deckEl), len = Math.hypot(b.x - a.x, b.y - a.y), ang = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
      gsap.set(streak, { left: a.x, top: a.y, width: len, rotation: ang });
      gsap.timeline().fromTo(streak, { opacity: 1, clipPath: 'inset(-10px 100% -10px 0%)' }, { clipPath: 'inset(-10px 0% -10px 20%)', duration: 0.22, ease: 'power2.in' })
        .to(streak, { clipPath: 'inset(-10px 0% -10px 100%)', duration: 0.2, ease: 'power2.out' }).set(streak, { opacity: 0 });
      gsap.delayedCall(0.22, () => {
        const top = deckEl.lastElementChild; if (!top || deckEl.offsetParent === null) return;
        Fx.edgeSparks(top.getBoundingClientRect(), [c.glow, '#fff1b0'], 20, 130);
        top.animate({ translate: ['0 0', '0 -16px', '0 0', '0 -5px', '0 0'], rotate: ['0deg', '-3deg', '0deg'] }, { duration: 620, easing: 'ease-out' });
      });
    }, null, big ? '-=0.15' : '+=0.1');
  }

  // Punktestand zählt sichtbar hoch; ab zwei Richtigen in Folge kommt eine Flamme dazu
  function scoreUp(chip, from, to, streakN) {
    if (!chip) return;
    const n = chip.querySelector('.pts').firstChild, box = chip.querySelector('.pts');
    n.nodeValue = from;
    gsap.timeline().to(box, { y: -12, opacity: 0, duration: D(0.16), ease: 'power2.in', onComplete: () => { n.nodeValue = to; } })
      .fromTo(box, { y: 14, opacity: 0, scale: 1.7 }, { y: 0, opacity: 1, scale: 1, duration: D(0.55), ease: 'elastic.out(1.2, 0.45)' });
    const c = center(chip), el = document.createElement('div');
    el.className = 'plus-one'; el.style.cssText = chip.style.cssText; el.textContent = streakN > 1 ? `+1 🔥×${streakN}` : '+1';
    document.body.appendChild(el);
    gsap.set(el, { left: c.x, top: c.r.bottom + 4, xPercent: -50 });
    gsap.timeline({ onComplete: () => el.remove() }).fromTo(el, { scale: 0.3, opacity: 0 }, { scale: 1, opacity: 1, duration: D(0.35), ease: 'back.out(3)' }).to(el, { y: -20, opacity: 0, duration: D(0.5), delay: 0.7 });
    Fx.burst(c.x, c.y, { n: 12, speed: 150 });
  }

  // ================= Siegerehrung =================
  const GOLD_STOPS = (id, a, b, c) => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".5" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>`;
  const CUP = 'M30 8H90V14Q108 12 108 30Q108 54 82 58Q76 70 66 73V90H78Q84 90 84 98V102H90Q94 102 94 108V118H26V108Q26 102 30 102H36V98Q36 90 42 90H54V73Q44 70 38 58Q12 54 12 30Q12 12 30 14ZM30 22Q20 22 20 30Q20 44 33 49Q30 38 30 22ZM90 22Q90 38 87 49Q100 44 100 30Q100 22 90 22Z';
  function buildTrophy() {
    // Echte Dicke: mehrere Ebenen hintereinander im 3D-Raum, vorne und hinten verziert
    const face = `<path fill="url(#tg)" fill-rule="evenodd" d="${CUP}" stroke="#8a4a08" stroke-width="1.5"/><path d="M37 14Q36 44 47 60" stroke="#fff" stroke-opacity=".75" stroke-width="5" fill="none" stroke-linecap="round"/>
      <g fill="none" stroke="#b06a10" stroke-width="2" stroke-linecap="round"><path d="M58 22Q54 32 52 37M58 22Q64 32 68 38M58 22Q68 14 76 20Q68 27 58 22"/><path d="M40 110Q50 104 60 110T80 110"/></g><circle cx="51" cy="43" r="7" fill="#e0182d"/><circle cx="68" cy="44" r="7" fill="#e0182d"/><circle cx="48.500" cy="40.500" r="2" fill="#ffc0c0"/><circle cx="65.500" cy="41.500" r="2" fill="#ffc0c0"/>`;
    const layer = (z, inner) => `<svg viewBox="0 0 120 126" style="transform:translateZ(${z}px)">${inner}</svg>`;
    let html = `<svg width="0" height="0" style="position:absolute"><defs>${GOLD_STOPS('tg', '#fff3b0', '#ffc234', '#d07c10')}</defs></svg>`;
    for (let z = -5; z <= 5; z += 2) html += layer(z, `<path fill="${z % 4 ? '#b8700e' : '#d48c18'}" fill-rule="evenodd" d="${CUP}"/>`);
    $('trophy').innerHTML = `<div class="trophy-3d">${layer(-6, face)}${html}${layer(6, face)}</div>`;
  }
  let winTl = null;
  const rays = $('rays');
  function stopVictory() {
    if (winTl) { winTl.kill(); winTl = null; }
    Fx.rain(0); dim(0, 0.4);
    gsap.killTweensOf([rays, '.trophy-3d', '#trophy']);
    gsap.to(rays, { opacity: 0, duration: 0.3, onComplete: () => { rays.classList.remove('on'); } });
  }
  function victory(colorKey) {
    if (!$('trophy').firstChild) buildTrophy();
    if (winTl) winTl.kill();
    const cup = document.querySelector('.trophy-3d'), tl = winTl = gsap.timeline(), c = COLORS[colorKey];
    gsap.killTweensOf([cup, '#trophy', rays]);
    gsap.set(cup, { rotationY: 0, rotationX: 0, scale: 0 }); gsap.set('#trophy', { y: 0 }); gsap.set(rays, { scale: 0, opacity: 0 });
    const spot = () => { const r = $('trophy').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
    dim(0.8, 0.45);
    gsap.set('#screenEnd .btn', { opacity: 0 });
    tl.call(() => { const p = spot(); gsap.set(rays, { left: p.x, top: p.y }); rays.classList.add('on'); }, null, D(0.45))
      .to(rays, { scale: 1, opacity: 1, duration: D(0.9), ease: 'expo.out' }, D(0.5))
      .call(() => dim(0.35, 1), null, D(0.7))
      .to(cup, { scale: 1, duration: D(0.9), ease: 'back.out(1.8)' }, D(0.55))
      .to(cup, { rotationY: 720, duration: D(1.7), ease: 'power3.out' }, D(0.55))
      .call(() => { const p = spot(); Fx.burst(p.x, p.y, { n: 46, speed: 420, size: 7, life: 1.1, kinds: ['dot', 'star', 'glint'] }); Fx.wave(p.x, p.y, '#ffc234', 0.7, 1); Fx.confettiBurst(colorKey, 1.2, p); }, null, D(0.95))
      .fromTo('#endTitle .w1', { scale: 0, opacity: 0, rotation: -6 }, { scale: 1, opacity: 1, rotation: 0, duration: D(0.6), ease: 'back.out(2.4)' }, D(1.1))
      .fromTo('#endTitle .winner', { scale: 2.6, opacity: 0 }, { scale: 1, opacity: 1, duration: D(0.75), ease: 'elastic.out(1.1, 0.45)' }, D(1.45))
      .call(() => { pulse(c.glow, 0.5); Fx.rain(Math.round(7 * S.fx.confetti) + 2); Fx.edgeSparks(document.querySelector('#endTitle .winner').getBoundingClientRect(), [c.glow, '#ffd866'], 30, 240); }, null, D(1.55))
      .fromTo('#endText', { opacity: 0, y: 10 }, { opacity: 0.85, y: 0, duration: D(0.35) }, D(1.8))
      .fromTo([...document.querySelectorAll('#ranking li')].reverse(), { x: -60, opacity: 0, scale: 0.9 }, { x: 0, opacity: 1, scale: 1, duration: D(0.5), ease: 'back.out(1.8)', stagger: D(0.13) }, D(1.95)) // letzter Platz zuerst, Sieger zum Schluss
      .to('#screenEnd .btn', { opacity: 1, duration: D(0.4), stagger: 0.08 }, D(2.3));
    if (!off()) { // danach ruhig schweben
      tl.to('#trophy', { y: -9, duration: 1.9, ease: 'sine.inOut', yoyo: true, repeat: -1 }, 2.3)
        .fromTo(cup, { rotationY: 0 }, { keyframes: { rotationY: [0, 24, 0, -24, 0] }, duration: 7, ease: 'none', repeat: -1, immediateRender: false }, 2.35);
    }
  }

  window.Motion = { D, center, pulse, dim, swap, startMenu, runMenu, cardLight, ring, turnChange, clearTurn, scoreUp, victory, stopVictory };
})();
