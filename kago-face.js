/* 顔の形（まるおいさんと母舞さんで共通）：正面は五角形の下半分、横顔は鼻先まで直線。2026-12-29 の赤線の下絵を測った形
   ここを変えると、2人とも変わる

   使い方：
     const { skullAt, ringAt, skinZ } = KagoFace.create(THREE, { x, y, z, back, shift, top, round });
       x, y, z, back＝横・縦・前・後ろの倍率、shift＝目鼻あごをまとめて上げる量、top＝頭のてっぺんの高さ、round＝頭の角ばり（2 で楕円）
     skullAt(縦の角度, 横の角度, ふくらませる量) → 表面の点     skinZ(x, y) → 前側の肌の奥行き */
(function () {
  'use strict';

  // [あごへの近さ 0〜1, 横幅, 前の出っぱり, 後ろの出っぱり]。口の高さ（0.77）でエラの角がつく
  const RX = 0.147, LOW = 0.191, SHAPE = [[0, 1, 0.15, 0.146], [0.15, 0.995, 0.149, 0.143], [0.268, 0.965, 0.147, 0.132], [0.4, 0.865, 0.1445, 0.105], [0.55, 0.753, 0.142, 0.06], [0.7, 0.643, 0.139, 0], [0.77, 0.59, 0.134, -0.023], [0.81, 0.518, 0.1265, -0.034], [0.87, 0.37, 0.1155, -0.05], [0.93, 0.215, 0.1045, -0.066], [0.975, 0.095, 0.096, -0.078], [1, 0, 0.089, -0.085]];

  function create(THREE, { x: kx = 1, y: ky = 1, z: kz = 1, back: kb = 1, shift = 0, top = 0.152, round = 2.4 } = {}) {
    const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t, RY = (top - shift) / ky;
    const cut = (u, k) => { let i = 0; while (i < SHAPE.length - 2 && u > SHAPE[i + 1][0]) i++; const a = SHAPE[i], b = SHAPE[i + 1], q = SHAPE[Math.max(0, i - 1)], r = SHAPE[Math.min(SHAPE.length - 1, i + 2)], d = b[0] - a[0], m0 = i ? (b[k] - q[k]) / (b[0] - q[0]) * d : 0, m1 = (r[k] - a[k]) / (r[0] - a[0]) * d, t = clamp((u - a[0]) / d, 0, 1), t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * b[k] + (t3 - t2) * m1; };
    const ring = y => { if (y >= 0) { const r = Math.max(0, 1 - (y / RY) ** round) ** (1 / round); return { w: kx * RX * r, f: kz * SHAPE[0][2] * r, b: kb * SHAPE[0][3] * r }; } const u = Math.min(1, -y / LOW); return { w: kx * RX * Math.max(0, cut(u, 1)), f: kz * cut(u, 2), b: kb * cut(u, 3) }; }; // y は倍率をかける前の高さ
    const hump = (px, py, x, y, sx, sy, k) => k * Math.exp(-(((px - x) / sx) ** 2) - ((py - y) / sy) ** 2);
    const skullAt = (th, ph, grow = 0) => { const sn = Math.sin(th), dy = Math.cos(th), dx = Math.sin(ph), dz = Math.cos(ph), y = dy * (dy > 0 ? RY : LOW), { w, f, b } = ring(y), p = new THREE.Vector3(dx * w, y * ky + shift, (f - b) / 2 + dz * (f + b) / 2);
      if (dz > 0) { const x = p.x / kx, n = y > -0.103 ? clamp((-0.028 - y) / 0.075, 0, 1) : clamp((y + 0.122) / 0.019, 0, 1); // 付け根から鼻先まで直線、鼻の下で口元へ引っ込む
        p.z += kz * dz * (0.026 * n * Math.exp(-((x / lerp(0.0065, 0.0115, n)) ** 2)) - hump(x, y, 0, -0.028, 0.034, 0.016, 0.006) - hump(x, y, 0.066, -0.047, 0.042, 0.026, 0.007) - hump(x, y, -0.066, -0.047, 0.042, 0.026, 0.007)); }
      return p.add(new THREE.Vector3(dx * sn, dy, dz * sn).multiplyScalar(grow)); };
    const ringAt = y => ring((y - shift) / ky), skinZ = (x, y) => { const { w, f, b } = ringAt(y); return (f - b) / 2 + (f + b) / 2 * Math.sqrt(Math.max(0, 1 - (x / Math.max(w, 1e-4)) ** 2)); };
    return { skullAt, ringAt, skinZ };
  }
  window.KagoFace = { create };
})();
