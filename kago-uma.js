/* ケンタウロスの残り：灰色の馬の首から頭と、人間の腰から下だけ。身につけているのは、白いフンドシ一丁。胴も腕も、もういない。絶望も通り越して、感情はない

   使い方：
     const uma = KagoUma.create(THREE, duo.kit);  scene.add(uma.group);
     uma.update(dt, { x, z, speed })     speed＝勢い 0〜2（0 は立ち姿、1 はただ歩く、2 は一歩ずつ踏みしめ、蹴って、ビュンッと進む）
     uma.pace                            地面の流れる速さの倍率（踏みしめる間は遅く、蹴った瞬間に速く）
     uma.update(dt, { x, z, capo })      カポエラ（カットイン用）。capo＝{ ginga 揺れる踏みこみの秒, flip 側転して頭で立つ 0〜1, spin 回った角度, yaw 向き, whirl 回る速さ 0〜1, lift 浮いた高さ m, kick ライダーキックの姿勢 0〜1, aim その向き（Quaternion：足が -Y）, pos そのときの腰の位置 }
     KagoUma.twister(THREE)              銀色の竜巻。set(dt, { x, z, k 濃さ 0〜1, h 伸びた割合 0〜1, H 高さ m })
     KagoUma.arrow(THREE)                ライダーキックで本人を包む、少し透けた巨大な矢。set(dt, { at 足先, dir 進む向き, k 濃さ, len 長さ m })
   向き：前は +Z、地面は y=0 */
(function () {
  'use strict';

  // ───────── 色はここで変える ─────────
  const COLOR = { coat: 0x6c6f77, light: 0x969aa2, dark: 0x44474f, muzzle: 0x3a3c44, mane: 0x26282f, maneLight: 0x50535d, skin: 0x6c6f77, down: 0x92959d, cloth: 0xf6f4ee, fold: 0xcfd0d6 };

  function create(THREE, kit, SIZE = 1) {
    const { toon, mesh, ball, lathe, bend } = kit, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2;
    const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); }, both = f => { f(-1); f(1); };
    const C = Object.fromEntries(Object.entries(COLOR).map(([k, v]) => [k, new THREE.Color(v)])), hide = toon(0xffffff, { vertexColors: true }), skin = toon(COLOR.skin), cloth = toon(COLOR.cloth), coat = toon(COLOR.coat), dark = toon(0x1c1a20);
    const g = new THREE.Group(), hips = new THREE.Group(); g.scale.setScalar(SIZE); g.add(hips); // hips：腰。首もここから生える

    // 輪を並べた筒。at(縦の番号 0〜R, 角度) が点を、col(縦 0〜1, 角度) が色を返す
    const tube = (R, N, at, col) => {
      const pos = new Float32Array((R + 1) * (N + 1) * 3), color = [], idx = [], geo = new THREE.BufferGeometry();
      for (let r = 0; r <= R; r++) for (let i = 0; i <= N; i++) { const c = col(r / R, i / N * TAU); color.push(c.r, c.g, c.b); if (r < R && i < N) { const a = r * (N + 1) + i, b = a + N + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); } }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 3)); geo.setIndex(idx);
      const fill = () => { for (let r = 0; r <= R; r++) for (let i = 0; i <= N; i++) { const p = at(r / R, i / N * TAU), k = (r * (N + 1) + i) * 3; pos[k] = p.x; pos[k + 1] = p.y; pos[k + 2] = p.z; } geo.attributes.position.needsUpdate = true; geo.computeVertexNormals(); const n = geo.attributes.normal; for (let r = 0; r <= R; r++) { const a = r * (N + 1), b = a + N, q = V(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, q.x, q.y, q.z); n.setXYZ(b, q.x, q.y, q.z); } };
      fill(); /* 面が裏返っていたら直す（輪郭線が消えるため） */ { const r = Math.floor(R / 2) * (N + 1), n = geo.attributes.normal, o = V(); let sum = 0; for (let i = 0; i < N; i++) o.add(V(...pos.slice((r + i) * 3, (r + i) * 3 + 3)).divideScalar(N)); for (let i = 0; i < N; i++) { const q = (r + i) * 3; sum += n.getX(r + i) * (pos[q] - o.x) + n.getY(r + i) * (pos[q + 1] - o.y) + n.getZ(r + i) * (pos[q + 2] - o.z); } if (sum < 0) { for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]]; geo.setIndex(idx); fill(); } } return { geo, fill };
    };
    const table = (K, u) => { const n = K.length - 1, f = clamp(u, 0, 1) * n, i = Math.min(n - 1, Math.floor(f)), t = f - i, q = j => K[clamp(j, 0, n)]; return K[0].map((_, k) => { const a = q(i - 1)[k], b = q(i)[k], c = q(i + 1)[k], d = q(i + 2)[k]; return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t); }); };

    // ───────── 首：腰から、そのまま生えている。うなだれ具合に合わせて、毎回しならせる ─────────
    const NECK = [[0.184, 0.158], [0.166, 0.17], [0.135, 0.178], [0.115, 0.155], [0.1, 0.13], [0.09, 0.115]], spine = new THREE.CatmullRomCurve3([V(0, -0.05, 0), V(0, 0.2, -0.02), V(0, 0.42, 0.05), V(0, 0.55, 0.2)]), X = V(1, 0, 0);
    const frame = u => { const o = spine.getPoint(u), t = spine.getTangent(u), up = t.clone().cross(X).normalize(), side = up.clone().cross(t).normalize(); return { o, t, up, side }; }; // up：たてがみの側
    let rows = [];
    const neck = tube(26, 30, (u, a) => { const f = rows[Math.round(u * 26)] || frame(u), [w, h] = table(NECK, u), s = Math.sin(a), c = Math.cos(a); return f.o.clone().addScaledVector(f.side, s * w * (1 - 0.18 * Math.max(0, c))).addScaledVector(f.up, c * h); }, (u, a) => {
      const c = C.coat.clone(), x = a * 1.9, y = u * 7; let spot = 0; for (let i = 0; i < 16; i++) { const px = (i * 2.399) % TAU * 1.9, py = (i * 0.618) % 1 * 7, d = Math.hypot(x - px, y - py); spot = Math.max(spot, smooth(0.62, 0.3, d)); } return c.lerp(C.light, 0.4 * spot * smooth(0.3, 0.7, u)).lerp(C.dark, 0.5 * smooth(0.8, 1, Math.cos(a))); }); // 連銭芦毛：灰色に、淡いまだら
    const neckM = mesh(neck.geo, hide, hips); neckM.frustumCulled = false; neckM.children.forEach(m => { m.frustumCulled = false; });

    // ───────── 頭：+Z が鼻先 ─────────
    const head = new THREE.Group(); head.rotation.order = 'YXZ'; head.scale.setScalar(1.16); hips.add(head);
    const HEAD = [[-0.13, -0.01, 0.012, 0.015], [-0.105, -0.005, 0.07, 0.08], [-0.03, -0.012, 0.1, 0.122], [0.07, -0.022, 0.102, 0.132], [0.17, -0.02, 0.086, 0.112], [0.27, -0.014, 0.068, 0.084], [0.37, -0.012, 0.061, 0.069], [0.45, -0.016, 0.068, 0.072], [0.51, -0.022, 0.064, 0.066], [0.55, -0.028, 0.042, 0.045], [0.562, -0.03, 0.008, 0.01]];
    const skull = (u, a, grow = 0) => { const [z, y, w, h] = table(HEAD, u), s = Math.sin(a), c = Math.cos(a), top = Math.max(0, c); return V(s * (w + grow) * (1 - 0.12 * top * top), y + (c > 0 ? c ** 0.85 : c) * (h + grow) * (c > 0 ? 0.92 : 1), z); }; // ひたいと鼻すじは、少し平ら
    const face = tube(44, 36, (u, a) => skull(u, a), (u, a) => { const z = table(HEAD, u)[0], c = Math.cos(a); return C.coat.clone().lerp(C.light, 0.75 * smooth(0.86, 0.97, c) * smooth(0, 0.08, z) * smooth(0.46, 0.36, z)).lerp(C.dark, 0.35 * smooth(0.1, -0.8, c) * smooth(0.2, 0.05, z)).lerp(C.muzzle, 0.9 * smooth(0.34, 0.47, z)); }); mesh(face.geo, hide, head);
    both(s => { // 鼻の穴と、まっすぐな口
      const n = mesh(new THREE.SphereGeometry(0.019, 16, 12), dark, head, false); n.scale.set(0.55, 1.15, 0.8); n.position.set(s * 0.05, 0.006, 0.512); n.rotation.set(0.5, s * 0.6, s * 0.3);
      const pts = [[0.553, 0], [0.535, 0.42], [0.49, 0.92], [0.43, 1.0], [0.385, 0.99]].map(([z, w], i) => { const y = [-0.036, -0.037, -0.04, -0.043, -0.045][i], [cw, ch, cy] = (() => { let best = [1, 0, 0, 0]; for (let k = 0; k <= 60; k++) { const q = table(HEAD, 0.5 + k / 120); if (Math.abs(q[0] - z) < Math.abs(best[0] - z)) best = q; } return [best[2], best[3], best[1]]; })(); return V(s * w * cw * Math.sqrt(Math.max(0, 1 - ((y - cy) / ch) ** 2)) * 1.02, y, z + (i ? 0 : 0.008)); });
      mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.0042, 6), dark, head, false); });
    const lip = mesh(new THREE.SphereGeometry(0.04, 20, 14), toon(COLOR.muzzle), head); lip.scale.set(1, 0.5, 0.9); lip.position.set(0, -0.072, 0.488);

    // 目：光のない目。まぶたはなく、開いたまま
    const wet = new THREE.MeshBasicMaterial({ color: 0xe4e4e4 }), black = new THREE.MeshBasicMaterial({ color: 0x17100f }), brown = new THREE.MeshBasicMaterial({ color: 0x4a4648 });
    const EYES = []; both(s => {
      const e = new THREE.Group(), R = 0.04, dot = (r, m, x, y, z, sx = 1, sy = 1, sz = 0.5) => { const q = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), m); q.position.set(x, y, z); q.scale.set(sx, sy, sz); e.add(q); return q; };
      e.scale.setScalar(0.6); e.position.set(s * 0.078, 0.05, 0.088); e.lookAt(e.position.clone().add(V(s * 0.72, 0.5, 0.62))); head.add(e); EYES.push({ e, q: e.quaternion.clone(), to: new THREE.Quaternion() });
      mesh(new THREE.SphereGeometry(R, 24, 18), wet, e); dot(0.033, brown, 0, -0.004, 0.0265); dot(0.0235, black, 0, -0.004, 0.034);
    });

    // 耳：力なく、横へ垂れる
    const ears = [-1, 1].map(s => { const e = new THREE.Group(); e.position.set(s * 0.055, 0.085, -0.045); head.add(e); const o = ball(0.05, coat, e, 0.62, 1.75, 0.42); o.position.y = 0.075; const i = ball(0.036, toon(0x7d6a70), e, 0.6, 1.7, 0.3); i.position.set(0, 0.074, 0.014); i.children.forEach(q => { q.visible = false; }); return { s, e }; });

    // たてがみ：つやもなく、ぺたんと片側へ落ちる
    const lockGeo = (len, w) => { const path = new THREE.CatmullRomCurve3([V(0, -0.02, 0), V(0.03, 0.03, 0), V(0.095, 0, 0.004), V(0.135, -len * 0.45, 0), V(0.125, -len, 0.012)]), t = tube(18, 10, (u, a) => { const p = path.getPoint(u), d = path.getTangent(u), n = V(-d.y, d.x, 0).normalize(), k = Math.sin(Math.min(1, u * 3 + 0.25) * Math.PI / 2) * (1 - smooth(0.55, 1, u) * 0.97); return p.addScaledVector(V(0, 0, 1), Math.cos(a) * w * k).addScaledVector(n, Math.sin(a) * 0.014 * k); }, (u, a) => C.mane.clone().lerp(C.maneLight, 0.75 * Math.exp(-(((u - 0.38) / 0.12) ** 2)) + 0.2 * Math.abs(Math.sin(a * 2)))); return t.geo; };
    const LOCKS = [lockGeo(0.19, 0.024), lockGeo(0.27, 0.028), lockGeo(0.23, 0.022)], mane = Array.from({ length: 36 }, (_, i) => { const m = mesh(LOCKS[i % 3], hide, hips), s = i % 4 === 3 ? -1 : 1; m.frustumCulled = false; if (s < 0) m.rotation.order = 'XYZ'; return { m, u: 0.13 + 0.85 * i / 35, s, seed: i * 1.7 }; });
    hide.side = THREE.DoubleSide;
    const bangs = [[-0.3, 0.19, 0.02], [0.12, 0.23, 0], [0.42, 0.18, -0.02]].map(([yaw, len, x], i) => { const path = new THREE.CatmullRomCurve3([V(0, 0.075, -0.07), V(x, 0.125, -0.02), V(yaw * 0.1, 0.118, 0.06), V(yaw * 0.16, 0.1, 0.06 + len * 0.55), V(yaw * 0.13, 0.092, 0.06 + len)]); const t = tube(18, 10, (u, a) => { const p = path.getPoint(u), k = Math.sin(Math.min(1, u * 3 + 0.25) * Math.PI / 2) * (1 - smooth(0.5, 1, u) * 0.97); return p.add(V(Math.cos(a) * 0.026 * k, Math.sin(a) * 0.012 * k, 0)); }, u => C.mane.clone().lerp(C.maneLight, 0.7 * Math.exp(-(((u - 0.4) / 0.12) ** 2)))); return mesh(t.geo, hide, head); }); // 目の間に落ちる前髪

    // ───────── 腰：白いフンドシ一丁 ─────────
    const oval = m => { m.scale.z = 0.86; return m; };
    oval(lathe([[0, -0.17], [0.09, -0.165], [0.165, -0.11], [0.185, -0.03], [0.178, 0.0], [0.15, 0.04], [0, 0.045]], skin, hips)); both(s => { ball(0.074, skin, hips, 1.05, 1.15, 0.8).position.set(s * 0.076, -0.08, -0.078); });
    oval(lathe([[0.17, -0.026], [0.196, -0.022], [0.199, 0], [0.196, 0.02], [0.17, 0.025]], cloth, hips)); // 腰に巻いた布
    { const path = new THREE.CatmullRomCurve3([V(0, 0.005, 0.166), V(0, -0.07, 0.168), V(0, -0.15, 0.115), V(0, -0.188, 0), V(0, -0.155, -0.11), V(0, -0.08, -0.158), V(0, 0.005, -0.17)]), t = tube(40, 16, (u, a) => { const d = path.getTangent(u), up = d.clone().cross(X).normalize(), w = lerp(0.082, 0.019, smooth(0.12, 0.62, u)); return path.getPoint(u).addScaledVector(X, Math.sin(a) * w).addScaledVector(up, Math.cos(a) * lerp(0.009, 0.014, u)); }, (u, a) => C.cloth.clone().lerp(C.fold, 0.7 * smooth(0.5, 0.8, u) * smooth(0.2, 0.9, Math.sin(u * 150 + a)))); mesh(t.geo, hide, hips); } // 前から股をくぐって、後ろはねじって締める
    { const k = ball(0.026, cloth, hips, 1.25, 0.95, 0.8); k.position.set(0, 0.002, -0.178); }
    const flap = new THREE.Group(); flap.position.set(0, 0.012, 0.172); hips.add(flap);
    { const geo = new THREE.BoxGeometry(0.15, 0.3, 0.007, 14, 10, 1), p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), d = (0.15 - y) / 0.3; p.setXYZ(i, x * (0.93 + 0.12 * d), y - 0.15, p.getZ(i) - x * x * 3.2 * (1 - 0.4 * d) + 0.006 * d * Math.sin(x * 75)); } geo.computeVertexNormals(); mesh(geo, cloth, flap); } // 前垂れ
    // ───────── 足：たくましい、人間の足。はだし ─────────
    // 産毛：細くて短い、淡い毛を、肌にそって寝かせて生やす。spot(番号の割合, 角度) が { p 根もと, n 外向き } を返す
    const wisp = (() => { const q = new THREE.ConeGeometry(1, 1, 4, 3); q.translate(0, 0.5, 0); const p = q.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - 6 * p.getY(i) ** 2); q.computeVertexNormals(); return q; })(), downMat = toon(COLOR.down); let seed = 31; const rnd = (a, b) => { seed = (seed * 16807) % 2147483647; return a + seed / 2147483647 * (b - a); };
    const fuzz = (parent, count, spot, along, len = 0.026) => { const M = new THREE.Matrix4(), list = []; for (let i = 0; i < count; i++) { const q = spot((i * 0.7548777) % 1, i * 2.39996); const Y = q.n.clone().multiplyScalar(0.62).addScaledVector(q.d || along, 1).add(V(rnd(-0.22, 0.22), 0, rnd(-0.22, 0.22))).normalize(), X0 = V().crossVectors(Y, q.n).normalize(), Z = V().crossVectors(X0, Y), l = len * rnd(0.7, 1.25), r = 0.00105; list.push(M.makeBasis(X0.multiplyScalar(r), Y.multiplyScalar(l), Z.multiplyScalar(r)).setPosition(q.p).clone()); }
      const m = new THREE.InstancedMesh(wisp, downMat, list.length); list.forEach((q, i) => m.setMatrixAt(i, q)); m.frustumCulled = false; parent.add(m); };
    // 筋肉のついた脚：太さの表 K（[位置, 半径]）に、筋肉の山 M（[位置, 向き, 高さ, 縦の幅, 横の幅]）を足す。向きは 0＝前、+＝外側、-＝内側、±π＝後ろ
    const girth = (K, M, s) => (y, a) => { let i = 1; while (i < K.length - 1 && K[i][0] < y) i++; const A = K[i - 1], B = K[i], o = s * a; let r = lerp(A[1], B[1], smooth(0, 1, (y - A[0]) / (B[0] - A[0]))); M.forEach(([my, ma, h, wy, wa]) => { const d = Math.atan2(Math.sin(o - ma), Math.cos(o - ma)); r += h * Math.exp(-(((y - my) / wy) ** 2) - (d / wa) ** 2); }); return r; };
    const THIGH = [[-0.08, 0.05], [-0.04, 0.094], [0.02, 0.116], [0.12, 0.124], [0.22, 0.113], [0.32, 0.084], [0.39, 0.068], [0.45, 0.06]], QUAD = [[0.19, 1.0, 0.026, 0.12, 0.5], [0.325, -0.62, 0.027, 0.05, 0.45], [0.315, 0.72, 0.014, 0.05, 0.4], [0.16, 0.05, 0.014, 0.12, 0.34], [0.2, 2.65, 0.02, 0.11, 0.4], [0.2, -2.65, 0.02, 0.11, 0.4], [0.425, 0, 0.012, 0.03, 0.5]];
    const SHIN = [[-0.03, 0.05], [0.01, 0.064], [0.1, 0.066], [0.2, 0.058], [0.3, 0.047], [0.37, 0.044], [0.43, 0.047]], CALF = [[0.135, -2.45, 0.047, 0.075, 0.6], [0.11, 2.45, 0.036, 0.07, 0.6], [0.12, 0.6, 0.012, 0.1, 0.4], [0.24, 3.14, 0.008, 0.06, 0.4]];
    const limbMesh = (R, y0, y1, parent) => { const t = tube(40, 40, (u, a) => { const y = lerp(y0, y1, u), r = R(y, a); return V(-Math.sin(a) * r, y, Math.cos(a) * r); }, (u, a) => { const y = lerp(y0, y1, u), dip = (R(y, a - 0.4) + R(y, a + 0.4)) / 2 - R(y, a); return C.skin.clone().lerp(C.dark, 0.6 * smooth(0.0005, 0.006, dip)); /* 筋肉の溝は暗く */ }); return mesh(t.geo, hide, parent); };
    const round = (R, y0, y1) => (u, a) => { const y = lerp(y0, y1, u), r = R(y, a) * 0.985, n = V(-Math.sin(a), 0, Math.cos(a)); return { p: V(n.x * r, y, n.z * r), n }; };
    const L1 = 0.43, L2 = 0.42, ANKLE = 0.082, legs = [-1, 1].map(s => {
      const thigh = new THREE.Group(), shin = new THREE.Group(), foot = new THREE.Group(); g.add(thigh, shin, foot);
      const upper = girth(THIGH, QUAD, s), lower = girth(SHIN, CALF, s); limbMesh(upper, -0.08, 0.45, thigh); foot.scale.setScalar(1.12); ball(0.062, skin, shin, 1, 1, 1.05).children.forEach(q => { q.visible = false; });
      limbMesh(lower, -0.03, 0.43, shin);
      ball(0.046, skin, foot, 0.95, 1, 1.1).position.set(0, -0.005, -0.012); ball(0.05, skin, foot, 0.86, 0.72, 1.75).position.set(0, -0.036, 0.062); [-2, -1, 0, 1, 2].forEach(i => { const big = i * s === -2; ball(big ? 0.019 : 0.0135, skin, foot, 1, 0.85, 1.45).position.set(i * 0.0185, -0.056, 0.152 - (i * s + 2) * 0.008 + (big ? 0.004 : 0)); }); // 親指は内側
      fuzz(thigh, 460, round(upper, 0.03, L1 - 0.005), V(0, 1, 0)); fuzz(shin, 400, round(lower, 0.012, L2 - 0.005), V(0, 1, 0));
      fuzz(foot, 45, (u, a) => { const v = (a % 2.4) - 1.2, n = V(Math.sin(v), Math.cos(v), 0), z = lerp(0.02, 0.125, u), e = Math.sqrt(1 - ((z - 0.062) / 0.0875) ** 2); return { p: V(n.x * 0.043 * e, -0.036 + n.y * 0.036 * e, z), n }; }, V(0, 0, 1), 0.017);
      return { s, thigh, shin, foot }; });

    // 首と頭にも、足と同じ産毛（首は姿勢が決まってから生やす）
    const coatFuzz = () => { fuzz(hips, 760, (u, a) => { const v = 0.55 + (a % TAU) / TAU * (TAU - 1.1), f = frame(0.27 + 0.68 * u), [nw, h] = table(NECK, 0.27 + 0.68 * u), n = f.side.clone().multiplyScalar(Math.sin(v) / nw).addScaledVector(f.up, Math.cos(v) / h).normalize(); return { p: f.o.clone().addScaledVector(f.side, Math.sin(v) * nw * (1 - 0.18 * Math.max(0, Math.cos(v))) * 0.985).addScaledVector(f.up, Math.cos(v) * h * 0.985), n, d: f.t.clone().negate() }; }, null);
      fuzz(head, 260, (u, a) => { const k = 0.2 + 0.42 * u, p = skull(k, a, -0.001), q = table(HEAD, k); return { p, n: V(Math.sin(a) / q[2], Math.cos(a) / q[3], 0).normalize(), d: V(0, 0, 1) }; }, null, 0.018); };
    let grown = false, t = 0, run = 0, step = 0, cyc = 0; const m4 = new THREE.Matrix4(), tmp = V();
    // 蹴って進む走り。1歩＝BOUND.time 秒、そのうち BOUND.stance の割合だけ、足が地面についている
    const BOUND = { time: 0.45, stance: 0.42, high: 0.15 };
    // 片足の動き（2歩でひとまわり）：[時, 前後, 高さ]。0 で前に着地 → 踏みしめて後ろへ蹴る → 後ろへ流れる → ひざを引き上げて前へ
    const PATH = [[0, 0.42, 0.082], [0.14, 0.27, 0.082], [0.27, -0.06, 0.082], [0.36, -0.42, 0.115], [0.42, -0.6, 0.2], [0.62, -0.75, 0.42], [0.88, -0.76, 0.52], [1.08, -0.45, 0.5], [1.22, 0.05, 0.4], [1.36, 0.5, 0.45], [1.52, 0.76, 0.5], [1.76, 0.74, 0.36], [1.9, 0.58, 0.18], [2, 0.42, 0.082]];
    const track = (q, j) => { const n = PATH.length - 1, at = i => { const r = Math.floor(i / n), p = PATH[i - r * n]; return [p[0] + r * 2, p[j]]; }; let i = 0; while (i < n - 1 && PATH[i + 1][0] <= q) i++; const [A, B, D, E] = [at(i - 1), at(i), at(i + 1), at(i + 2)], h = D[0] - B[0], u = (q - B[0]) / h, m0 = (D[1] - A[1]) / (D[0] - A[0]) * h, m1 = (E[1] - B[1]) / (E[0] - B[0]) * h; return (2 * u ** 3 - 3 * u * u + 1) * B[1] + (u ** 3 - 2 * u * u + u) * m0 + (3 * u * u - 2 * u ** 3) * D[1] + (u ** 3 - u * u) * m1; };
    let pace = 1; const puffMap = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d'), r = c.createRadialGradient(32, 32, 4, 32, 32, 31); r.addColorStop(0, 'rgba(255,255,255,.95)'); r.addColorStop(0.55, 'rgba(255,255,255,.6)'); r.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = r; c.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(cv); })(), dust = Array.from({ length: 18 }, () => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffMap, color: 0xf0d3ad, transparent: true, depthWrite: false })); m.visible = false; g.add(m); return { m, life: 9, v: V(), r: 1 }; }); let nextDust = 0; // 蹴った足もとの土煙
    const puff = (x, z, n, back) => { for (let i = 0; i < n; i++) { const p = dust[nextDust++ % dust.length]; p.life = 0; p.r = rnd(0.7, 1.35); p.m.position.set(x + rnd(-0.07, 0.07), 0.05, z + rnd(-0.06, 0.06)); p.v.set(rnd(-0.7, 0.7), rnd(0.5, 1.5), -back * rnd(0.6, 1.1)); } };
    const limb = (o, a, b) => { const Y = V().subVectors(b, a).normalize(), Z = V(0, 0, 1).addScaledVector(Y, -Y.z).normalize(); o.position.copy(a); o.quaternion.setFromRotationMatrix(m4.makeBasis(V().crossVectors(Y, Z), Y, Z)); }; // ひざとすねが、いつも前を向くように

    // カポエラ：ジンガ（左右に揺れながら、片足ずつ後ろへ引く）→ 側転して、頭で立つ → 足を大きく開いたまま、頭で回る
    const stunt = (dt, x, z, o) => {
      t += dt; cyc = 0; pace = 1; const u = clamp(o.flip || 0, 0, 1), fl = smooth(0, 1, u), th = Math.PI * fl, ph = (o.ginga || 0) * TAU / 1.25, sw = Math.sin(ph), gi = 1 - smooth(0, 0.4, u), W = clamp(o.whirl || 0, 0, 1), k2 = smooth(0.12, 0.7, u), kb = smooth(0, 1, clamp(o.kick || 0, 0, 1));
      g.scale.set(SIZE * (1 - 0.08 * kb), SIZE * (1 + 0.12 * kb), SIZE * (1 - 0.08 * kb)); /* 蹴るときは、細く長く */ g.rotation.order = 'YXZ'; g.rotation.set(0, (o.yaw || 0) + (o.spin || 0), -th); if (kb > 0 && o.aim) g.quaternion.slerp(o.aim, kb); g.position.set(0, 0, 0);
      hips.position.set(0.07 * sw * gi, lerp(0.8 - 0.035 * Math.abs(sw), 0.92, fl), 0); hips.rotation.set(lerp(0.22, 0, fl) * (1 - kb), 0.38 * sw * gi, -0.06 * sw * gi);
      const slump = lerp(0.36, 0.04, fl), P = spine.points; P[1].set(0, 0.2, lerp(-0.035, -0.012, slump)); P[2].set(0, lerp(0.47, 0.41, slump), lerp(0.01, 0.075, slump)); P[3].set(0, lerp(0.66, 0.525, slump), lerp(0.1, 0.23, slump)); spine.updateArcLengths(); rows = Array.from({ length: 27 }, (_, i) => frame(i / 26)); neck.fill(); if (!grown) { grown = true; coatFuzz(); }
      const end = rows[26]; head.position.copy(end.o).addScaledVector(end.t, 0.03); head.rotation.set(lerp(lerp(0.74 + 0.04 * Math.sin(ph * 2), 0.12, o.chin || 0), 0.06, fl), -0.32 * sw * gi, o.tilt || 0); /* tilt：首をかしげる。chin：顔を起こして、まっすぐこちらへ向ける */ // 揺れても、顔は前を向いたまま
      mane.forEach(({ m, u: q, s, seed }) => { const f = frame(q), [nw, h] = table(NECK, q), fall = 0.62 * Math.atan2(f.t.y, f.up.y) * Math.cos(th), sway = 0.03 * Math.sin(t * 1.2 + seed) + 0.06 * gi * Math.sin(ph * 2 + seed * 0.3) + W * 0.6 * Math.sin(t * 47 + seed); m.position.copy(f.o).addScaledVector(f.up, h - 0.026); m4.makeBasis(f.side.clone().multiplyScalar(s), f.up, f.t.clone().multiplyScalar(s)); m.quaternion.setFromRotationMatrix(m4); m.scale.set(Math.max(1, nw / 0.108), 1, 1); m.rotateX(s * (fall + 0.2 * Math.sin(seed * 3.1)) + sway); m.rotateZ(sway * 0.4 + 0.1 * Math.sin(seed * 5.3)); });
      ears.forEach(({ s, e }) => { e.rotation.set(-0.35, s * 0.5, -s * (1.75 * (1 + Math.cos(th)) / 2 + 0.35 * W * Math.sin(t * 53 + s))); });
      flap.rotation.set(lerp(-0.05 - 0.12 * Math.abs(sw) * gi, -2.75, fl) + 0.22 * W * Math.sin(t * 41), 0, 0);
      g.updateMatrixWorld(true); const crown = head.localToWorld(V(0, 0.155, 0.03)), mid = hips.localToWorld(V()); if (g.parent) { g.parent.worldToLocal(crown); g.parent.worldToLocal(mid); } const c4 = Math.min(1, u * 4);
      g.position.set(x - mid.x * c4, -crown.y * fl + 0.3 * Math.sin(Math.PI * fl) + (o.lift || 0), z - mid.z * c4); if (kb > 0 && o.pos) g.position.lerp(V().subVectors(o.pos, mid), kb); if (o.lean) g.position.add(o.lean); /* lean：体ごと、のぞきこむ */ g.updateMatrixWorld(true);
      EYES.forEach(q => { if (o.stare) { q.e.lookAt(o.stare); q.to.copy(q.e.quaternion); q.e.quaternion.copy(q.q).slerp(q.to, 0.55); } else q.e.quaternion.copy(q.q); }); /* stare：目だけ、そこ（カメラ）をじろっと見る */
      legs.forEach(L => { const s = L.s, hip = tmp.set(s * 0.108, -0.085, 0).applyMatrix4(hips.matrix).clone(), back = Math.max(0, s * sw), kick = W * Math.sin(t * 15 + (s > 0 ? 0 : Math.PI));
        const to = V(s * 0.27, ANKLE + 0.045 * Math.max(0, s * Math.cos(ph)), 0.1 - 0.5 * back).lerp(V(s * 0.8, 0.62 + 0.12 * kick, 0.05 * Math.cos(t * 15)), k2).lerp(s > 0 ? V(0.06, 0.03, 0.03) : V(-0.06, 0.47, -0.03), kb), b = bend(hip, to, L1, L2, V(s * 0.06, 0, 1)); limb(L.thigh, hip, b.mid); limb(L.shin, b.mid, b.end); L.foot.position.copy(b.end); L.foot.rotation.set(lerp(lerp(0.35 * back, 1.15, k2), s > 0 ? 1.35 : 0.9, kb), s * 0.04, 0); });
      dust.forEach(q => { q.life = 9; q.m.visible = false; });
    };
    return {
      group: g, head, get pace() { return pace; }, get cycle() { return cyc; },
      update(dt, { x = 0, z = 0, speed = 0, capo = null } = {}) {
        dt = Math.min(dt, 0.05); if (capo) { stunt(dt, x, z, capo); return; } g.rotation.set(0, 0, 0); t += dt; run += (clamp(speed, 0, 2) - run) * (1 - Math.exp(-dt * 4)); const d = smooth(1, 2, run); /* d：走りの度合い */ step += dt * 4.3 * Math.min(run, 1);
        const was = cyc, ST = BOUND.stance; cyc = d > 0 ? cyc + dt / BOUND.time : 0; const c = cyc % 1, down = c < ST, p = Math.min(1, c / ST), f = down ? 0 : (c - ST) / (1 - ST), foot = Math.floor(cyc) % 2 ? -1 : 1; // p：踏んでいる間の進み、f：宙にいる間の進み、foot：いま踏んでいる足（+1 か -1）
        const press = down ? Math.sin(Math.PI * Math.min(1, p * 1.15)) : 0, kick = down ? smooth(0.6, 1, p) : (1 - f) ** 2, air = down ? 0 : Math.sin(Math.PI * f), split = (track((cyc + (foot > 0 ? 0 : 1)) % 2, 1) - track((cyc + (foot > 0 ? 1 : 0)) % 2, 1)) / 1.5; // press：踏みしめの深さ、kick：蹴りの勢い、split：足の開き（+ は +X の足が前）
        pace = lerp(1, down ? lerp(0.55, 0.3, smooth(0, 0.35, p)) + 1.6 * smooth(0.5, 1, p) : 0.55 + 1.35 * (1 - f) ** 0.8, d);
        { const q = d * (0.07 * kick - 0.09 * press); g.scale.set(SIZE * (1 - q * 0.5), SIZE * (1 + q * 0.6), SIZE * (1 + (q > 0 ? q : -q * 0.5))); } // 蹴ると前へ伸び、踏むとつぶれる
        const w = smooth(0, 1, run), S = 1 - w, breath = Math.sin(t * 1.5);
        // 立ち姿：前を向いたまま、息をするだけ。歩いても、上半分は変わらない
        const slump = 0.36 + 0.02 * breath;
        const rush = down ? lerp(0.1, -0.2, smooth(0, 0.7, p)) + 0.12 * smooth(0.7, 1, p) : -0.08 + 0.3 * (1 - (1 - f) ** 3) - 0.12 * smooth(0.5, 1, f); // 踏む間は体が後ろに残り、蹴ると前へ飛び出す
        g.position.set(x, 0, z + rush * d * SIZE); const hy = down ? lerp(0.83, 0.92, smooth(0.55, 1, p)) - 0.13 * press : lerp(0.92, 0.83, f) + BOUND.high * air;
        hips.position.set(0, lerp(0.972 + w * 0.01 * (Math.cos(step * 2) - 1), hy, d), 0); hips.rotation.set(lerp(0.02 * w, 0.3 + 0.16 * press - 0.08 * air, d), lerp(w * 0.06 * Math.sin(step), 0.2 * split, d), lerp(w * 0.015 * Math.sin(step), 0.05 * split, d));
        const P = spine.points; P[1].set(0, 0.2, lerp(-0.035, -0.012, slump)); P[2].set(0, lerp(0.47, 0.41, slump) + 0.004 * breath, lerp(0.01, 0.075, slump)); P[3].set(0, lerp(0.66, 0.525, slump) + 0.006 * breath, lerp(0.1, 0.23, slump)); spine.updateArcLengths(); rows = Array.from({ length: 27 }, (_, i) => frame(i / 26)); neck.fill(); if (!grown) { grown = true; coatFuzz(); }
        const end = rows[26]; head.position.copy(end.o).addScaledVector(end.t, 0.03); head.rotation.set(0.74 + 0.012 * w * (1 - d) * Math.sin(step * 2 + 0.6) + d * (-0.4 + 0.12 * press - 0.14 * kick), 0, 0);
        mane.forEach(({ m, u, s, seed }) => { const f = frame(u), [nw, h] = table(NECK, u), fall = 0.62 * Math.atan2(f.t.y, f.up.y), /* 重さで下へ垂れる */ sway = 0.03 * Math.sin(t * 1.2 + seed) + 0.08 * w * (1 - d) * Math.sin(step * 2 + seed * 0.3) + d * (0.55 * kick + 0.25 * air - 0.2 * press + 0.06 * Math.sin(t * 30 + seed)); m.position.copy(f.o).addScaledVector(f.up, h - 0.026); m4.makeBasis(f.side.clone().multiplyScalar(s), f.up, f.t.clone().multiplyScalar(s)); m.quaternion.setFromRotationMatrix(m4); m.scale.set(Math.max(1, nw / 0.108), 1, 1); m.rotateX(s * (fall + 0.2 * Math.sin(seed * 3.1)) + sway); m.rotateZ(sway * 0.4 + 0.1 * Math.sin(seed * 5.3)); });
        ears.forEach(({ s, e }) => { e.rotation.set(-0.35, s * 0.5, -s * (1.75 - 0.06 * w * (1 - d) * Math.sin(step * 2) + d * (0.35 * kick - 0.55 * press))); });
        flap.rotation.x = lerp(-0.05 - 0.008 * Math.sin(t * 1.3) - w * (0.26 + 0.1 * Math.abs(Math.sin(step))), -0.95 - 0.35 * air + 0.3 * kick * (down ? 1 : 0) + 0.07 * Math.sin(t * 34), d); flap.rotation.z = lerp(w * 0.05 * Math.sin(step - 0.6), 0.14 * split, d);
        g.updateMatrixWorld(true);

        // 足：立つときは、まっすぐ。歩くときは、すり足。走るときは PATH のとおり
        legs.forEach(L => { const a = step + (L.s > 0 ? 0 : Math.PI), q = (cyc + (L.s > 0 ? 0 : 1)) % 2, hip = tmp.set(L.s * 0.108, -0.085, 0).applyMatrix4(hips.matrix).clone(), on = q < ST;
          const walkY = ANKLE + Math.max(0, Math.cos(a)) * 0.05 * w, walkZ = lerp(0.01, 0.02 + 0.17 * Math.sin(a), w), ry = on && q < 0.27 ? ANKLE : Math.max(ANKLE, track(q, 2)) + (on ? 0 : 0.5 * BOUND.high * air);
          const to = V(L.s * lerp(lerp(0.125, 0.1, w), 0.11, d), lerp(walkY, ry, d), lerp(walkZ, track(q, 1), d)), b = bend(hip, to, L1, L2, V(L.s * 0.06, 0, 1)); limb(L.thigh, hip, b.mid); limb(L.shin, b.mid, b.end); L.foot.position.copy(b.end);
          const walkR = w * (0.32 * Math.max(0, -Math.sin(a)) * (0.4 + Math.max(0, Math.cos(a))) - 0.1 * Math.max(0, Math.sin(a))), runR = q < 1 ? 1.25 * smooth(0.27, 0.46, q) : lerp(1.25, -0.4, smooth(1.0, 1.4, q)) + 0.4 * smooth(1.86, 2, q); L.foot.rotation.set(lerp(walkR, runR, d), L.s * lerp(0.14, 0.04, w), 0); });
        // 土煙：蹴るときに、後ろへ
        if (d > 0.6) { if (was % 1 < ST * 0.82 && c >= ST * 0.82) puff(foot * 0.1, -0.4, 9, 3.6); }
        dust.forEach(o => { o.life += dt / 0.5; o.m.visible = o.life < 1; if (!o.m.visible) return; o.v.y -= dt * 2.2; o.m.position.addScaledVector(o.v, dt); o.m.position.y = Math.max(0.08, o.m.position.y); o.m.scale.setScalar(o.r * (0.16 + 0.34 * Math.sqrt(o.life))); o.m.material.opacity = 0.85 * (1 - o.life) ** 1.2; });
      },
    };
  }
  // 銀色の竜巻：すぼまった足もとから、上へ広がるじょうご。3枚の渦が、それぞれの速さで回る
  function twister(THREE) {
    const g = new THREE.Group(), u = { t: { value: 0 }, k: { value: 0 }, h: { value: 0 } }; g.visible = false;
    const prof = n => Array.from({ length: 33 }, (_, i) => { const y = i / 32; return new THREE.Vector2(n * (0.7 + 2.5 * y ** 1.6), y); });
    const vert = 'uniform float t, sp, off; varying vec2 vU; void main() { vU = uv; vec3 p = position; float y = uv.y; p.x += sin(y * 5. + t * 3.1 + off) * .45 * y; p.z += cos(y * 4.3 + t * 2.7 + off) * .45 * y; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }';
    const frag = 'uniform float t, k, h, sp, off; varying vec2 vU; void main() { float A = vU.x * 6.2832, y = vU.y, w = t * sp;\n'
      + 'float n = .5 + .26 * sin(5. * A + y * 14. - w * 21. + off) + .16 * sin(9. * A - y * 9. - w * 32.) + .1 * sin(14. * A + y * 25. - w * 44. + off * 2.) + .06 * sin(y * 40. - t * 26.);\n'
      + 'float edge = smoothstep(0., .05, y) * (1. - smoothstep(h - .14, h, y)), al = (smoothstep(.45, .85, n) * .8 + .1) * edge * k; if (al < .01) discard;\n'
      + 'gl_FragColor = vec4(mix(vec3(.3, .33, .4), vec3(.99, 1., 1.), smoothstep(.35, .95, n)), min(1., al));\n#include <colorspace_fragment>\n}';
    const shells = [[1, 1, 0], [0.74, 1.4, 1.7], [1.2, 0.75, 3.1]].map(([n, sp, off]) => { const m = new THREE.Mesh(new THREE.LatheGeometry(prof(n), 56), new THREE.ShaderMaterial({ uniforms: { ...u, sp: { value: sp }, off: { value: off } }, vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, side: THREE.DoubleSide })); m.frustumCulled = false; m.renderOrder = 2; g.add(m); return m; });
    return { group: g, set(dt, { x = 0, z = 0, k = 1, h = 1, H = 10 } = {}) { u.t.value += dt; u.k.value = k; u.h.value = h; g.visible = k > 0.01 && h > 0.01; g.position.set(x, 0, z); shells.forEach(m => m.scale.set(1, H, 1)); }, hide() { g.visible = false; } };
  }
  // ライダーキックの矢：本人をまるごと包む、少し透けた銀の矢。足先の前に矢じり、体にそって矢柄、うしろに矢羽。さらにうしろへ、光の尾
  function arrow(THREE) {
    const g = new THREE.Group(), u = { t: { value: 0 }, k: { value: 0 } }; g.visible = false;
    // 色：矢じりは鉄、矢柄は木、矢羽は白に赤の帯。ふちほど濃く、まん中は透けて、中のケンタロウが見える
    const glass = (base, edge, lit, side = THREE.FrontSide, grain = 0) => new THREE.ShaderMaterial({ uniforms: { ...u, base: { value: new THREE.Color(base) }, edge: { value: new THREE.Color(edge) }, lit: { value: lit }, grain: { value: grain } }, transparent: true, depthWrite: false, side,
      vertexShader: 'varying vec3 vN, vV, vP; void main() { vec4 p = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = -p.xyz; vP = position; gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform float t, k, lit, grain; uniform vec3 base, edge; varying vec3 vN, vV, vP; void main() { float f = 1. - abs(dot(normalize(vN), normalize(vV))), g = grain * (.5 + .5 * sin(vP.y * 9. + sin(atan(vP.x, vP.z) * 3.) * 1.5));\n'
        + 'vec3 c = mix(base * (1. - .25 * g), edge, pow(f, 1.6)) + lit * pow(1. - f, 8.) * .5; gl_FragColor = vec4(c, (.42 + .55 * pow(f, 1.1)) * k);\n#include <colorspace_fragment>\n}' });
    const iron = glass(0x8d939c, 0x2e3238, 1), wood = glass(0xb07a44, 0x5a3a1e, 0.25, THREE.FrontSide, 1);
    const feather = (c, e) => { const m = glass(c, e, 0.1, THREE.DoubleSide); m.uniforms.k = u.k; return m; };
    const trail = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform float t, k; varying vec2 vU; void main() { float y = vU.y, A = vU.x * 6.2832, fl = .5 + .25 * sin(A * 3. + y * 60. - t * 90.) + .25 * sin(A * 7. - y * 140. - t * 160.), al = pow(y, 1.8) * (.3 + .7 * fl) * k * .7; if (al < .01) discard; gl_FragColor = vec4(mix(vec3(.5, .55, .62), vec3(1.), fl), al);\n#include <colorspace_fragment>\n}' });
    const part = (geo, m) => { const q = new THREE.Mesh(geo, m); q.frustumCulled = false; q.renderOrder = 3; g.add(q); return q; };
    part(new THREE.ConeGeometry(1.0, 2.6, 4).translate(0, 1.5, 0), iron);                                 // 矢じり：足先より前。足は、太い根もとの中に入る
    part(new THREE.CylinderGeometry(0.62, 0.62, 8.6, 32, 1, true).translate(0, 0.2 - 4.3, 0), wood);     // 矢柄：体をまるごと包む
    [0, 1, 2].forEach(i => { const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(1.25, -1.1); sh.lineTo(1.25, -3.1); sh.lineTo(0, -2.6); const m = part(new THREE.ShapeGeometry(sh), i ? feather(0xf4f1ea, 0xb9b3a6) : feather(0xd23a2c, 0x7a1810)); m.position.y = -5.9; m.rotation.y = i * Math.PI * 2 / 3; m.translateX(0.55); }); // 矢羽：3枚
    const tail = part(new THREE.CylinderGeometry(0.62, 0.05, 1, 24, 1, true).translate(0, -0.5, 0), trail); tail.position.y = -8.4;
    const Y = new THREE.Vector3(0, 1, 0);
    return { group: g, set(dt, { at, dir, k = 1, len = 18 }) { u.t.value += dt; u.k.value = k; g.visible = k > 0.01; if (!g.visible) return; g.position.copy(at); g.quaternion.setFromUnitVectors(Y, dir); g.scale.setScalar(1.35); /* 巨大に */ tail.scale.set(1, Math.max(0.01, len - 8), 1); }, hide() { g.visible = false; } };
  }  window.KagoUma = { create, twister, arrow };
})();
