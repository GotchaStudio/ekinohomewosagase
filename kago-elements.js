/* 母舞さんのまわりを、尾を引いてくるくる回る、炎・光・爆発のエフェクト
     const elements = KagoElements.create(THREE); scene.add(elements.group);
     elements.update(dt, { x, z, speed })     母舞さんと同じ x・z・speed を渡す。立っているときは水平に、走ると体を軸にして回る
     elements.list                             炎＝0、光＝1、爆発＝2。at が今の場所 */
(() => {
  function create(THREE) {
    const TAU = Math.PI * 2, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), rnd = k => (Math.random() - 0.5) * k;
    const group = new THREE.Group();

    // ───────── 絵：明るい背景でも見えるよう、外側に濃い色のふちを付ける ─────────
    const paint = f => { const cv = document.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d'); c.translate(64, 64); f(c); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; };
    const glow = (rgb, a = 0.8) => paint(c => { const g = c.createRadialGradient(0, 0, 3, 0, 0, 62); g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(0.4, `rgba(${rgb},${a * 0.42})`); g.addColorStop(1, `rgba(${rgb},0)`); c.fillStyle = g; c.fillRect(-64, -64, 128, 128); });
    const flame = (c, s, color, lean) => { c.fillStyle = color; c.beginPath(); c.moveTo(lean * s, -60 * s + 14 * (1 - s)); c.bezierCurveTo((lean * 0.4 + 6) * s, -26 * s, 40 * s, -4 * s, 35 * s, 26 * s); c.bezierCurveTo(30 * s, 60 * s, -30 * s, 60 * s, -35 * s, 26 * s); c.bezierCurveTo(-38 * s, 2 * s, -16 * s, -2 * s, -14 * s, -26 * s); c.bezierCurveTo(-6 * s, -14 * s, (lean - 4) * s, -34 * s, lean * s, -60 * s + 14 * (1 - s)); c.fill(); };
    const fire = lean => paint(c => { [['#d92a12', 1], ['#ff6a1a', 0.84], ['#ffb52e', 0.6], ['#fff0a0', 0.34]].forEach(([k, s]) => { c.save(); c.translate(0, 26 * (1 - s)); flame(c, s, k, lean); c.restore(); }); });
    const cloud = seed => paint(c => { // もくもくした灰色の爆煙：縁がぼけた、やわらかい丸を重ねる。上が明るく、下が暗い
      const soft = (x, y, r, k, a) => { const g = c.createRadialGradient(x, y, r * 0.25, x, y, r); g.addColorStop(0, `rgba(${k},${a})`); g.addColorStop(0.7, `rgba(${k},${a * 0.8})`); g.addColorStop(1, `rgba(${k},0)`); c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
      const lumps = Array.from({ length: 8 }, (_, n) => { const a = n / 8 * Math.PI * 2 + seed, r = 25 + 7 * Math.sin(n * 2.7 + seed * 3); return [Math.cos(a) * r, Math.sin(a) * r, 25 + 6 * Math.sin(n * 4.1 + seed)]; }); soft(0, 0, 46, '104,101,112', 0.95);
      lumps.forEach(([x, y, r]) => soft(x, y, r + 5, '112,109,120', 0.85)); lumps.forEach(([x, y, r]) => soft(x * 0.8 - 2, y * 0.8 - 5, r * 0.8, '160,157,167', 0.8)); lumps.slice(0, 5).forEach(([x, y, r]) => soft(x * 0.55 - 5, y * 0.55 - 12, r * 0.55, '222,220,227', 0.75)); });
    const ART = {
      fireA: fire(12), fireB: fire(-10), fireGlow: glow('255,110,30'),
      orb: paint(c => { const g = c.createRadialGradient(0, 0, 0, 0, 0, 60); [[0, '255,255,255,1'], [0.58, '255,255,255,1'], [0.74, '252,252,255,0.9'], [0.86, '240,241,246,0.42'], [1, '240,241,246,0']].forEach(([k, q]) => g.addColorStop(k, `rgba(${q})`)); c.fillStyle = g; c.fillRect(-64, -64, 128, 128); }), lightGlow: glow('255,255,255', 1), // 白い光の玉：ふちをやわらかくぼかす
      cloudA: cloud(1), cloudB: cloud(5), boomGlow: glow('95,92,104', 0.6), flash: glow('255,255,255', 1),
      gust: paint(c => { [[0, 54, 1.5], [2.2, 46, 1.2], [4.1, 57, 1.35]].forEach(([a0, r, len]) => { for (let n = 0; n < 26; n++) { const u = n / 25, a = a0 + u * len, w = 7.5 * Math.sin(Math.PI * u); c.fillStyle = `rgba(118,115,127,${0.55 * Math.sin(Math.PI * u)})`; c.beginPath(); c.arc(Math.cos(a) * (r - 9 * u), Math.sin(a) * (r - 9 * u), w * 0.8 + 0.5, 0, 7); c.fill(); } }); }), // ちぎれて渦を巻く風
    };
    const sprite = (map, parent, size, order = 0) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false })); s.scale.setScalar(size); s.renderOrder = order; parent.add(s); return s; };
    // 使い回す粒。a → b は大きさ、grav は落ちる強さ
    const pool = Array.from({ length: 130 }, () => { const s = sprite(ART.orb, group, 0.01, 1); s.visible = false; return { s, v: V(), t: 0 }; }); let next = 0;
    const emit = (art, p, v, life, a, b, { grav = 0, turn = 0, spin = 0, drag = 0, alpha = 1 } = {}) => { const q = pool[next++ % pool.length]; Object.assign(q, { t: 0, life, a, b, grav, spin, drag, alpha }); q.s.material.map = ART[art]; q.s.position.copy(p); q.s.material.rotation = turn; q.v.copy(v); q.s.visible = true; };

    // ───────── それぞれの芯 ─────────
    const list = ['fire', 'light', 'boom'].map(name => { const f = new THREE.Group(); group.add(f); return { name, f, at: f.position, old: V(), wait: 0, clock: 1 }; }), [F, S, B] = list;
    F.halo = sprite(ART.fireGlow, F.f, 0.55, 0); F.core = sprite(ART.fireA, F.f, 0.24, 3);
    S.halo = sprite(ART.lightGlow, S.f, 0.6, 0); S.core = sprite(ART.orb, S.f, 0.2, 3);
    B.halo = sprite(ART.boomGlow, B.f, 0.4, 0); B.core = sprite(ART.cloudA, B.f, 0.2, 3); B.puff = sprite(ART.cloudB, B.f, 0.15, 3);

    // ───────── 動き ─────────
    let t = 0, run = 0, first = true, tick = 0; const p = V(), a = V(), b = V(), v = V();
    const orbit = (i, k, out) => { // 立ち姿：高さのちがう3つの輪。走り：体を軸にした、らせん
      const c = Math.cos(k), s = Math.sin(k);
      if (i === 0) a.set(s * 0.78, 1.12 + 0.22 * s, c * 0.72); else if (i === 1) a.set(s * 0.66, 1.52 - 0.24 * c, c * 0.64); else a.set(s * 0.8, 0.66 - 0.12 * s, c * 0.78);
      b.set(s * 0.76, 1.12 + 0.66 * c, [0.35, 0.7, 0.05][i] + 0.6 * Math.max(0, -c)); return out.lerpVectors(a, b, run);
    };
    return {
      group, list,
      update(dt, { x = 0, z = 0, speed = 0 } = {}) {
        dt = Math.min(dt, 0.05); t += dt; run += (clamp(speed, 0, 1) - run) * (1 - Math.exp(-dt * 4)); group.position.set(x, 0, z); const wind = -3.2 * run;
        list.forEach((E, i) => { orbit(i, t * lerp(1.7, 2.6, run) + i * TAU / 3, p); p.y += 0.03 * Math.sin(t * 3.1 + i * 2); E.old.copy(first ? p : E.at); E.at.copy(p); }); first = false;
        // 通った道の上に、すき間なく粒を置いて尾にする
        const trail = (E, gap, f) => { E.wait += dt; let n = Math.min(6, Math.floor(E.wait / gap)); E.wait -= Math.floor(E.wait / gap) * gap; for (let k = 0; k < n; k++) { p.lerpVectors(E.old, E.at, (k + 1) / n); f(); } };
        const beat = Math.floor(t * 14) !== tick; tick = Math.floor(t * 14);

        // 炎：めらめら形を変えながら、火の粉を上へ残す
        if (beat) F.core.material.map = tick % 2 ? ART.fireA : ART.fireB; F.core.scale.set(0.22 + 0.02 * Math.sin(t * 23), 0.27 + 0.045 * Math.sin(t * 17), 1); F.halo.scale.setScalar(0.54 + 0.05 * Math.sin(t * 11));
        trail(F, 0.028, () => emit(Math.random() < 0.5 ? 'fireA' : 'fireB', p.add(v.set(rnd(0.05), rnd(0.04), rnd(0.05))), v.set(rnd(0.12), 0.34, rnd(0.12) + wind), 0.5, 0.15, 0.015, { turn: rnd(0.5) }));
        // 光：白い玉が、ふわっと明るさを変えながら、細くなる光の尾を引く
        S.core.scale.setScalar(0.2 + 0.012 * Math.sin(t * 5)); S.halo.scale.setScalar(0.62 + 0.07 * Math.sin(t * 5));
        trail(S, 0.014, () => emit('orb', p, v.set(0, 0, wind), 0.55, 0.13, 0.01, { alpha: 0.7 }));
        // 爆発：灰色の爆煙が渦を巻いてふくらみ、爆風になって四方へ吹き広がり、また集まる
        B.clock -= dt; const swell = clamp(1 - B.clock / 0.5, 0, 1), born = clamp((1.75 - B.clock) / 0.4, 0, 1), shake = 0.012 * swell; B.core.material.rotation = t * 2.4; B.puff.material.rotation = -t * 3.3; B.core.position.set(rnd(shake), rnd(shake), 0); B.puff.position.set(0.045 * Math.sin(t * 5), 0.045 * Math.cos(t * 5), 0.01);
        B.core.scale.setScalar((0.2 + 0.015 * Math.sin(t * 13) + 0.12 * swell * swell) * born + 0.01); B.puff.scale.setScalar((0.14 + 0.07 * swell) * born + 0.01); B.halo.scale.setScalar((0.38 + 0.2 * swell) * (0.3 + 0.7 * born));
        trail(B, 0.045, () => emit(Math.random() < 0.5 ? 'cloudA' : 'cloudB', p, v.set(rnd(0.1), 0.1, rnd(0.1) + wind), 0.65, 0.12, 0.025, { turn: rnd(6), alpha: 0.8 }));
        if (B.clock < 0) { B.clock = 1.9; p.copy(B.at); a.set(0, 0, wind * 0.3); emit('flash', p, a, 0.14, 0.25, 0.55); emit('gust', p, a, 0.6, 0.15, 1.05, { turn: rnd(6), spin: 4 }); emit('gust', p, a, 0.5, 0.1, 0.75, { turn: rnd(6), spin: 6.5, alpha: 0.8 });
          for (let n = 0; n < 15; n++) { const q = n / 15 * TAU + rnd(0.5), far = 1.1 + Math.random() * 1.7; emit(n % 2 ? 'cloudA' : 'cloudB', p, v.set(Math.cos(q) * far, Math.sin(q) * far * 0.8 + 0.2, rnd(1.2) + wind * 0.5), 0.7 + Math.random() * 0.45, 0.1, 0.24 + Math.random() * 0.12, { turn: rnd(6), spin: rnd(4), drag: 5.5, grav: -0.35, alpha: 0.9 }); } }

        pool.forEach(q => { if (!q.s.visible) return; const k = (q.t += dt) / q.life; if (k >= 1) { q.s.visible = false; return; } q.v.y -= q.grav * dt; if (q.drag) q.v.multiplyScalar(Math.exp(-q.drag * dt)); q.s.material.rotation += q.spin * dt; q.s.position.addScaledVector(q.v, dt); q.s.scale.setScalar(lerp(q.a, q.b, q.b > q.a ? 1 - (1 - k) ** 3 : k)); q.s.material.opacity = q.alpha * (1 - k ** 2.5); });
      },
    };
  }
  window.KagoElements = { create };
})();
