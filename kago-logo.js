/* タイトルの文字：黄金の立体にして（枠はなし）1枚の絵に描く（最初に1回だけ）
     KagoLogo.build(board)   board＝#board。中の h1 の文字をそのまま使うので、タイトルを変えるときは index.html の h1 だけ直せばよい（ルビも読み取る） */
(() => {
  const W = 1300, H = 600, WEB = 'Reggae One', CSS_URL = 'https://cdn.jsdelivr.net/npm/@fontsource/reggae-one@5/400.css', /* とがった書体（Reggae One、SIL OFL）。three.js と同じ配信元から読む */ FONT = '"Reggae One", "Yu Gothic UI", "Meiryo", sans-serif';
  const CSS = `
  #board.gold { width: min(660px, 94vw, 80vh); background: none; border: 0; box-shadow: none; margin-top: -2.4vh; isolation: isolate; }
  #board.gold h1 { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); } #board.gold > div { display: none; }
  #board.gold::before, #board.gold::after { display: none; }
  #board.gold canvas { width: 100%; height: auto; pointer-events: none; }
  #board.gold .sheen { display: block; height: auto; position: absolute; inset: 0; pointer-events: none; overflow: hidden; background: none; -webkit-mask-size: 100% 100%; mask-size: 100% 100%; }
  #board.gold .sheen::before { content: ''; position: absolute; top: -20%; bottom: -20%; left: 0; width: 34%; background: linear-gradient(90deg, rgba(255, 246, 205, 0), rgba(255, 246, 205, .42), rgba(255, 246, 205, 0)); animation: sheen 9s ease-in-out infinite; }
  @keyframes sheen { 0%, 15% { transform: translateX(-130%) skewX(-18deg); } 75%, 100% { transform: translateX(330%) skewX(-18deg); } }
  @media (prefers-reduced-motion: reduce) { #board.gold .sheen { display: none; } }`; // 照りは、ゆっくり流れるだけ（ピカッと光らせない）

  const canvas = (w = W, h = H) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const draw = fn => { const c = canvas(), g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = g.strokeStyle = '#fff'; g.lineJoin = g.lineCap = 'round'; fn(g); return c; };
  const tint = (mask, paint) => { const c = canvas(), g = c.getContext('2d'); g.drawImage(mask, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = typeof paint === 'function' ? paint(g) : paint; g.fillRect(0, 0, W, H); return c; };

  // 金の映りこみ：面の向き（-1＝下向き … 1＝上向き）→ 色
  const STOPS = [[-1, 58, 20, 0], [-0.62, 122, 56, 4], [-0.28, 190, 112, 14], [0, 236, 172, 38], [0.24, 255, 216, 92], [0.44, 255, 243, 186], [0.56, 255, 251, 228], [0.72, 236, 180, 60], [0.88, 190, 118, 18], [1, 255, 230, 150]];
  const INGOT = [[-1, 112, 50, 0], [-0.55, 176, 92, 0], [-0.2, 222, 142, 4], [0.08, 246, 180, 18], [0.34, 255, 208, 54], [0.54, 255, 232, 128], [0.72, 255, 252, 226], [1, 255, 255, 246]]; // 延べ棒の金：黄みの濃い、とろっとした色
  const ramp = STOPS => { const RAMP = new Uint8Array(513 * 3); for (let i = 0; i < 513; i++) { const u = i / 256 - 1; let k = 0; while (k < STOPS.length - 2 && STOPS[k + 1][0] < u) k++; const a = STOPS[k], b = STOPS[k + 1], e = (u - a[0]) / (b[0] - a[0]); for (let j = 0; j < 3; j++) RAMP[i * 3 + j] = a[j + 1] + (b[j + 1] - a[j + 1]) * e; } return RAMP; }, GOLD = ramp(STOPS), BAR = ramp(INGOT);

  // ふちからの距離（ユークリッド距離の2乗を、たて・よこの順に求める）
  const line = (f, n, out, v, z) => { let k = 0; v[0] = 0; z[0] = -1e20; z[1] = 1e20; for (let q = 1; q < n; q++) { let s; do { const p = v[k]; s = (f[q] + q * q - f[p] - p * p) / (2 * q - 2 * p); } while (s <= z[k] && --k >= 0); k++; v[k] = q; z[k] = s; z[k + 1] = 1e20; } k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; out[q] = (q - v[k]) ** 2 + f[v[k]]; } };
  const distance = al => {
    const d = new Float64Array(W * H), n = Math.max(W, H), f = new Float64Array(n), o = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
    for (let i = 0; i < W * H; i++) d[i] = al[i] > 250 ? 1e9 : (al[i] / 255) ** 2;
    for (let x = 0; x < W; x++) { for (let y = 0; y < H; y++) f[y] = d[y * W + x]; line(f, H, o, v, z); for (let y = 0; y < H; y++) d[y * W + x] = o[y]; }
    for (let y = 0; y < H; y++) { for (let x = 0; x < W; x++) f[x] = d[y * W + x]; line(f, W, o, v, z); for (let x = 0; x < W; x++) d[y * W + x] = Math.sqrt(o[x]); }
    return d;
  };
  const blur = a => { const b = new Float64Array(a.length); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; b[i] = (a[i] * 4 + (a[i - 1] + a[i + 1] + a[i - W] + a[i + W]) * 2 + a[i - W - 1] + a[i - W + 1] + a[i + W - 1] + a[i + W + 1]) / 16; } return b; };

  // 面取りした金：ふちから bevel の幅まで丸く盛り上げ、面の向きで金の色を決める
  const metal = (mask, bevel, tall, soft = 2, lift = 0.08, bar = null) => {
    const RAMP = bar ? BAR : GOLD, step = (a, b, v) => { const e = Math.max(0, Math.min(1, (v - a) / (b - a))); return e * e * (3 - 2 * e); };
    const wet = (x, y) => { const t = (y - bar.top) / bar.h, w = t - 0.05 * Math.sin(x * 0.0085 + 0.6) - 0.02 * Math.sin(x * 0.021), s = (x + y * 0.9) % 430 / 430; return 0.5 * step(-0.05, 0.3, w) * (1 - step(0.43, 0.47, w)) - 0.2 * step(0.43, 0.47, w) * (1 - step(0.55, 0.85, w)) + 0.2 * step(0.7, 1, w) + 0.3 * step(0.4, 0.47, s) * (1 - step(0.56, 0.6, s)) + 0.2 * step(0.64, 0.66, s) * (1 - step(0.69, 0.71, s)); }; // てらてら：上半分のぬれたような照り、そのすぐ下の濃い金、ななめに走る映りこみ
    const g = mask.getContext('2d'), src = g.getImageData(0, 0, W, H).data, al = new Uint8Array(W * H); for (let i = 0; i < al.length; i++) al[i] = src[i * 4 + 3];
    const d = distance(al); let h = new Float64Array(W * H); for (let i = 0; i < h.length; i++) { const e = Math.min(1, d[i] / bevel); h[i] = Math.sqrt(1 - (1 - e) ** 2) * tall; } for (let k = 0; k < soft; k++) h = blur(h);
    const out = canvas(), og = out.getContext('2d'), im = og.createImageData(W, H), px = im.data;
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x; if (!al[i]) continue; const nx = (h[i - 1] - h[i + 1]) / 2, ny = (h[i - W] - h[i + W]) / 2, nz = 1 / Math.sqrt(nx * nx + ny * ny + 1), rx = 2 * nz * nz * nx, ry = 2 * nz * nz * ny;
      const u = Math.max(-1, Math.min(1, -ry * 0.82 - rx * 0.34 + (bar ? wet(x, y) * nz * nz : 0.13 * Math.sin(x * 0.011 + y * 0.03)) + lift)), k = Math.round((u + 1) * 256) * 3, j = i * 4; // 左上からの光。平らな所にも、ゆるい映りこみの波
      px[j] = RAMP[k]; px[j + 1] = RAMP[k + 1]; px[j + 2] = RAMP[k + 2]; px[j + 3] = al[i];
    }
    og.putImageData(im, 0, 0); return out;
  };
  // 筋の走る金（文字用）：明るい黄色のふち → すぐ内側の焦げた溝 → ななめに流れる筋
  const FIRE = ramp([[-1, 34, 8, 0], [-0.6, 104, 40, 0], [-0.25, 190, 92, 0], [0.05, 238, 146, 0], [0.35, 255, 190, 10], [0.65, 255, 226, 48], [1, 255, 250, 150]]);
  const hash = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
  const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b); return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v; };
  const STREAK = { angle: 52, wide: 8, fine: 3.4, long: 110, bend: 30, rim: 2.4, groove: 3.6, deep: 1.1 }; // angle＝筋の向き（度）、wide・fine＝太い筋と細い筋の幅、long＝筋の長さ、bend＝うねり、rim＝明るいふちの幅、groove＝焦げた溝の幅、deep＝溝の濃さ
  const streaked = (mask, k = 1) => {
    const src = mask.getContext('2d').getImageData(0, 0, W, H).data, al = new Uint8Array(W * H); for (let i = 0; i < al.length; i++) al[i] = src[i * 4 + 3];
    const d = distance(al), s = blur(blur(d)), out = canvas(), og = out.getContext('2d'), im = og.createImageData(W, H), px = im.data, A = STREAK.angle * Math.PI / 180, ca = Math.cos(A), sa = Math.sin(A), R = STREAK.rim * k, G = STREAK.groove * k;
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x; if (!al[i]) continue; const along = x * ca + y * sa, across = x * sa - y * ca + STREAK.bend * (noise(x / 95, y / 95) - 0.5) * 2;
      const a = noise(across / STREAK.wide, along / STREAK.long), b = noise(across / STREAK.fine + 40, along / (STREAK.long * 0.6)), c = noise(x / 70 + 9, y / 50); // 太い筋、細い筋、大きな明暗
      let u = 0.3 + (a - 0.5) * 1.35 + (b - 0.5) * 1.15 + (c - 0.5) * 0.5;
      const gx = s[i + 1] - s[i - 1], gy = s[i + W] - s[i - W], side = 0.62 + 0.3 * (gx * 0.8 + gy * 0.45), q = d[i] + (b - 0.5) * 1.6 * k; // 溝は左と上ほど濃い。筋に合わせて、ふちが少しにじむ
      if (q < R) u = 0.62 + 0.3 * c; else if (q < R + G) { const e = (q - R) / G; u -= STREAK.deep * side * 1.7 * (1 - e) ** 0.8; }
      const n = Math.round((Math.max(-1, Math.min(1, u)) + 1) * 256) * 3, j = i * 4; px[j] = FIRE[n]; px[j + 1] = FIRE[n + 1]; px[j + 2] = FIRE[n + 2]; px[j + 3] = al[i];
    }
    og.putImageData(im, 0, 0); return out;
  };
  // 山形に彫った金（文字用）：線のまん中に稜線が通り、右と上を向いた面は白く光り、左と下を向いた面は濃い金に沈む
  const CUT = ramp([[-1, 30, 12, 0], [-0.72, 74, 38, 4], [-0.42, 134, 82, 14], [-0.12, 190, 132, 36], [0.2, 236, 190, 84], [0.48, 255, 228, 156], [0.72, 255, 246, 214], [1, 255, 255, 250]]);
  const FACET = { lx: 0.8, ly: -0.6, streak: 0.3, glow: 0.34 }; // lx・ly＝光の来る向き、streak＝ななめの筋の強さ、glow＝暗い面の中ほどの照り返し
  const faceted = (mask, k = 1) => {
    const src = mask.getContext('2d').getImageData(0, 0, W, H).data, al = new Uint8Array(W * H); for (let i = 0; i < al.length; i++) al[i] = src[i * 4 + 3];
    const d = distance(al), s = blur(blur(d)), out = canvas(), og = out.getContext('2d'), im = og.createImageData(W, H), px = im.data, A = STREAK.angle * Math.PI / 180, ca = Math.cos(A), sa = Math.sin(A);
    for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
      const i = y * W + x; if (!al[i]) continue; const gx = s[i - 1] - s[i + 1], gy = s[i - W] - s[i + W], m = Math.hypot(gx, gy), f = Math.min(1, m / 1.1), lit = m > 1e-6 ? (gx * FACET.lx + gy * FACET.ly) / m * f : 0;
      const along = x * ca + y * sa, across = x * sa - y * ca + STREAK.bend * (noise(x / 95, y / 95) - 0.5) * 2, a = noise(across / STREAK.wide, along / STREAK.long) - 0.5, b = noise(across / STREAK.fine + 40, along / (STREAK.long * 0.6)) - 0.5, c = noise(x / 80 + 9, y / 60) - 0.5;
      const e = Math.min(1, d[i] / (13 * k)); let u = Math.sign(lit) * Math.abs(lit) ** 0.7 * 0.86; u += lit < 0 ? FACET.glow * (e - 0.35) + c * 0.3 : 0.16 - 0.2 * e + c * 0.2; u += (a + b) * FACET.streak; if (d[i] < 1.8 * k) u += 0.3; // ふちだけ、細く光る
      const n = Math.round((Math.max(-1, Math.min(1, u)) + 1) * 256) * 3, j = i * 4; px[j] = CUT[n]; px[j + 1] = CUT[n + 1]; px[j + 2] = CUT[n + 2]; px[j + 3] = al[i];
    }
    og.putImageData(im, 0, 0); return out;
  };
  // トゲ：線の先やとがった角を探して、少し反った長いトゲを生やす。ほかの線や枠にぶつかるときは短くする
  const SPIKE = { look: 11, sharp: 0.335, gap: 46, long: 74, wide: 9, curve: 0.2 }; // look＝角を探す広さ、sharp＝大きいほどトゲが増える、gap＝トゲどうしの間隔、long・wide＝長さと太さ、curve＝反り
  const spikes = (mask, zone, other = null, z = 1) => { // other＝よけたい別の行、z＝トゲの大きさ
    const ob = other && other.getContext('2d').getImageData(0, 0, W, H).data, block = (x, y) => ob && ob[((y | 0) * W + (x | 0)) * 4 + 3] > 128;
    const c = mask.getContext('2d'), src = c.getImageData(0, 0, W, H).data, on = (x, y) => x >= 0 && y >= 0 && x < W && y < H && src[((y | 0) * W + (x | 0)) * 4 + 3] > 128, L = SPIKE.look, found = [], S = new Float64Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++) { let r = 0; for (let x = 0; x < W; x++) { r += on(x, y) ? 1 : 0; S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + r; } }
    const sum = (x0, y0, x1, y1) => S[y1 * (W + 1) + x1] - S[y0 * (W + 1) + x1] - S[y1 * (W + 1) + x0] + S[y0 * (W + 1) + x0];
    for (let y = L + 1; y < H - L - 1; y++) for (let x = L + 1; x < W - L - 1; x++) if (on(x, y) && !(on(x - 1, y) && on(x + 1, y) && on(x, y - 1) && on(x, y + 1))) { const f = sum(x - L, y - L, x + L + 1, y + L + 1) / (2 * L + 1) ** 2; if (f < SPIKE.sharp) found.push([f, x, y]); }
    found.sort((a, b) => a[0] - b[0]); const kept = []; found.forEach(q => { if (kept.every(k => Math.hypot(k[1] - q[1], k[2] - q[2]) > SPIKE.gap * z)) kept.push(q); });
    kept.forEach(([f, x, y], n) => {
      let mx = 0, my = 0, m = 0; for (let j = -L; j <= L; j++) for (let i = -L; i <= L; i++) if (i * i + j * j <= L * L && on(x + i, y + j)) { mx += i; my += j; m++; }
      const len = Math.hypot(mx, my); if (!m || len / m < 1.5) return; const dx = -mx / len, dy = -my / len; let far = SPIKE.long * z * (0.62 + 0.38 * hash(n, 7)) * (0.75 + 0.5 * (1 - f / SPIKE.sharp)), out = false;
      for (let s = 1; s < far + 14; s++) { const px = x + dx * s, py = y + dy * s, hit = on(px, py) || block(px, py); if (!hit) out = true; if ((hit && out) || px < zone.x0 || px > zone.x1 || py > zone.y1 || py < (px < zone.ruby ? zone.yr : zone.y0)) { far = Math.min(far, s - 16 * z); break; } }
      if (far < 20 * z) return; const w = Math.min(SPIKE.wide * z, 4 * z + far * 0.13), bx = x - dx * w, by = y - dy * w, nx = -dy, ny = dx, b = SPIKE.curve * far * (hash(n, 3) < 0.5 ? -1 : 1) * 0.5, tx = x + dx * far, ty = y + dy * far, qx = x + dx * far * 0.45 + nx * b, qy = y + dy * far * 0.45 + ny * b;
      c.beginPath(); c.moveTo(bx + nx * w, by + ny * w); c.quadraticCurveTo(qx + nx * w * 0.25, qy + ny * w * 0.25, tx, ty); c.quadraticCurveTo(qx - nx * w * 0.25, qy - ny * w * 0.25, bx - nx * w, by - ny * w); c.fill();
    });
  };
  // 厚み：うしろから手前へ、色を明るくしながら重ねる。black＝つやのない鈍い黒（文字用）
  const solid = (g, mask, face, depth, rim = 4, black = false) => {
    const dark = tint(mask, black ? '#0b0908' : '#2c0e00'); const edge = canvas(), eg = edge.getContext('2d'); for (const r of [rim, rim / 2]) for (let a = 0; a < 24; a++) eg.drawImage(dark, Math.cos(a * Math.PI / 12) * r, Math.sin(a * Math.PI / 12) * r);
    for (let i = depth; i >= 0; i--) g.drawImage(edge, 0, i); // 黒いふちを、厚みの分だけ1段ずつ重ねる（すき間があると、トゲの先がくし状に見える）
    const N = 6, tone = Array.from({ length: N }, (_, i) => tint(mask, black ? `rgb(${20 + i * 5},${18 + i * 4},${17 + i * 3})` : c => { const q = c.createLinearGradient(0, 0, W, 0), e = i / (N - 1); for (let k = 0; k <= 16; k++) { const s = (k % 2 ? 0.72 : 1.1) * (0.5 + 0.6 * e); q.addColorStop(k / 16, `rgb(${Math.min(255, 178 * s)},${98 * s},${14 * s})`); } return q; }));
    for (let i = depth; i >= 1; i--) g.drawImage(tone[Math.min(N - 1, Math.floor((1 - i / depth) * N))], 0, i);
    g.drawImage(face, 0, 0);
  };

  const LAYOUT = { main: 290, mainY: 336, left: 62, sub: 148, subY: 506, right: 62 }; // 文字の大きさと位置（mainY・subY＝文字の下の線、left・right＝左右の端からの空き）

  async function build(board) {
    try {
      board.style.visibility = 'hidden'; const words = board.textContent; // 書体が届くまで待つ。4秒で届かなければ、パソコンの書体で作る
      await Promise.race([new Promise(r => setTimeout(r, 4000)), new Promise(r => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = CSS_URL; l.onload = () => document.fonts.load(`400 100px "${WEB}"`, words).then(r, r); l.onerror = r; document.head.append(l); })]);
      const h1 = board.querySelector('h1'), parts = [...h1.childNodes].map(n => n.nodeName === 'RUBY' ? { t: [...n.childNodes].filter(c => c.nodeName !== 'RT').map(c => c.textContent).join(''), r: n.querySelector('rt').textContent } : { t: n.textContent, sub: n.className === 'sub' });
      const cv = canvas(), g = cv.getContext('2d');
      // 文字：1行目（大きく、左寄せ）と、class="sub" の部分（サブタイトル。右下に小さく）
      const probe = canvas(8, 8).getContext('2d'), size = (list, s) => { probe.font = `400 ${s}px ${FONT}`; return list.map(p => probe.measureText(p.t).width); }, add = a => a.reduce((p, q) => p + q, 0);
      const main = parts.filter(p => !p.sub), subs = parts.filter(p => p.sub), fit = (list, s, max) => { while (add(size(list, s)) > max && s > 30) s -= 2; return s; };
      const fs = fit(main, LAYOUT.main, W - 130), ws = size(main, fs), left = LAYOUT.left, base = LAYOUT.mainY, ss = fit(subs, LAYOUT.sub, W - 260), sw = size(subs, ss), right = W - LAYOUT.right, low = LAYOUT.subY;
      const write = (list, widths, s, from, line) => draw(c => { c.textAlign = 'center'; c.font = `400 ${s}px ${FONT}`; c.lineWidth = s * 0.018; let p = from; list.forEach((q, i) => { c.fillText(q.t, p + widths[i] / 2, line); c.strokeText(q.t, p + widths[i] / 2, line); p += widths[i]; }); });
      const text = write(main, ws, fs, left, base), sub = write(subs, sw, ss, right - add(sw), low);
      let end = 0; { let p = left; main.forEach((q, i) => { p += ws[i]; if (q.r) end = p; }); }
      const zone = { x0: 14, x1: W - 14, y0: 14, y1: H - 40 }; spikes(text, { ...zone, yr: base - fs * 0.88, ruby: end }, sub, 1.25); spikes(sub, { ...zone, yr: 0, ruby: 0 }, text, 0.72);
      const kana = draw(c => { c.textAlign = 'center'; c.font = `400 46px ${FONT}`; c.lineWidth = 1.6; let p = left; main.forEach((q, i) => { if (q.r) { const n = [...q.r], step = ws[i] / n.length; n.forEach((ch, k) => { c.fillText(ch, p + step * (k + 0.5), base - fs * 0.91); c.strokeText(ch, p + step * (k + 0.5), base - fs * 0.91); }); } p += ws[i]; }); });
      // 組み立て：影 → 文字（枠はなし。背景に埋もれないよう、黒いふちを太めにする）
      g.save(); g.filter = 'blur(10px)'; g.globalAlpha = 0.8; [text, sub, kana].forEach(m => g.drawImage(tint(m, '#080706'), 8, 28)); g.restore();
      solid(g, text, faceted(text, 1.4), 24, 9, true); solid(g, sub, faceted(sub, 0.85), 15, 7, true);
      solid(g, kana, metal(kana, 3, 2, 1, 0.14, { top: base - fs * 0.91 - 40, h: 44 }), 6, 6, true);

      const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
      const sheen = document.createElement('div'); sheen.className = 'sheen'; const m = canvas(), mg = m.getContext('2d'); [text, sub, kana].forEach(c => mg.drawImage(c, 0, 0));
      m.toBlob(b => { const url = `url(${URL.createObjectURL(b)})`; sheen.style.webkitMaskImage = url; sheen.style.maskImage = url; board.append(sheen); });
      cv.setAttribute('aria-hidden', 'true'); board.prepend(cv); board.classList.add('gold');
    } catch (e) { console.warn('黄金の看板を作れなかったので、もとの看板のまま出します', e); } finally { board.style.visibility = ''; }
  }
  window.KagoLogo = { build };
})();
