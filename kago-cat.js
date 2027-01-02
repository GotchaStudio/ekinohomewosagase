/* ノルウェージャンフォレストキャット：ふっくらした体で、後ろ足2本で走る（背の高さ 約3.2m）。茶トラ＋白い胸、緑の目。胸に抱かれて爆睡する人もこのファイル（sleeper）

   使い方：
     const cat = KagoCat.create(THREE, duo.kit);  scene.add(cat.group);
     cat.update(dt, { x, z, speed, hop, high })    speed＝走る勢い 0〜1、hop＝ジャンプの進み 0〜1（-1＝地面）、high＝ジャンプの高さ（m）
     cat.blast(dt, s, x, z, { ... })               カットイン：抱いている人を宙に投げ、四つんばいで口をあんぐり開ける
     KagoCat.beam(THREE)                           口から出る虹色の極太光線
     cat.carry(KagoCat.sleeper(THREE, duo.kit))     胸に、爆睡する人を赤ちゃん抱っこする（cat.seat に付き、cat.update で一緒に動く）

   毛が軽い理由：1本ずつではなく「毛の束」（20枚の三角）を InstancedMesh で並べ、体・頭・しっぽをそれぞれ1回で描く。
   束の影のつき方は肌の向きに合わせてあり、なびきは頂点シェーダーで計算するので、毛の数が増えても JavaScript の仕事は増えない */
(function () {
  'use strict';
  function create(THREE, kit) {
    const { toon } = kit, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), TAU = Math.PI * 2;
    const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
    let seed = 77; const rnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + seed / 2147483647 * (b - a); };

    // ───────── 色（sRGB の 0〜255 で混ぜる） ─────────
    const TAN = [186, 142, 92], BROWN = [118, 84, 54], DARK = [46, 35, 28], WHITE = [248, 244, 238], CREAM = [216, 184, 142], mix = (a, b, k) => a.map((v, i) => lerp(v, b[i], clamp(k, 0, 1))), paint = c => new THREE.Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace);
    const bodyCol = (p, n) => { // 縞、黒っぽい背すじ、白い胸
      const ax = Math.abs(p.x); let c = mix(TAN, BROWN, smooth(-0.3, 0.25, p.y)); c = mix(c, DARK, 0.8 * smooth(0.1, 0.75, Math.sin(p.z * 16 + Math.sin(p.y * 7) * 1.3 + ax * 3))); c = mix(c, DARK, 0.75 * smooth(0.13, 0.03, ax) * smooth(0.1, 0.25, n.y)); c = mix(c, CREAM, 0.6 * smooth(-0.6, -0.95, n.y));
      return mix(c, WHITE, smooth(-0.2, 0.12, p.z - ax * 0.6) * smooth(0.27, 0.17, ax) * smooth(0.05, -0.35, n.y)); };

    // ───────── 毛の材質：bend＝背中やしっぽのしなり、blow＝風の強さ ─────────
    const time = { value: 0 }, blow = { value: 0 };
    const fur = bend => { const m = toon(0xffffff, { vertexColors: true }); m.customProgramCacheKey = () => 'kago-fur'; m.onBeforeCompile = s => { Object.assign(s.uniforms, { bend, time, blow });
      s.vertexShader = 'uniform vec3 bend; uniform float time, blow;\n' + s.vertexShader.replace('#include <project_vertex>', `vec4 fp = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          fp = instanceMatrix * fp; float fw = position.y * position.y * length(instanceMatrix[1].xyz), fh = dot(instanceMatrix[3].xyz, vec3(3., 7., 5.));
          fp.xyz += (vec3(sin(time * 12. + fh), .7 * cos(time * 14. + fh * 1.3), .5 * sin(time * 10. + fh * .7)) * .22 + vec3(0., .16, -.42)) * fw * blow;
        #endif
        fp.xy += bend.xy * (fp.z * fp.z - bend.z); vec4 mvPosition = modelViewMatrix * fp; gl_Position = projectionMatrix * mvPosition;`); }; return m; };
    const spine = { value: V(0, 0, 0.25) }, plume = { value: V() }, still = { value: V() }, bodyFur = fur(spine), tailFur = fur(plume), limbFur = fur(still);

    // 毛の束1つ：根もとが暗く、先が明るい葉っぱの形。影のつき方がガタガタしないよう、向きはどの面も「肌の外向き」にそろえる
    const tuftGeo = (() => { const pos = [], nor = [], col = [], idx = [], R = [[0, 0.42, 0], [0.35, 0.5, 0.1], [0.72, 0.27, 0.1], [1, 0, 0]]; R.forEach(([y, w, z]) => { [[1, 0], [0, 0.55], [-1, 0], [0, -0.55]].forEach(([a, b]) => { pos.push(a * w, y, b * w + z); nor.push(a * 0.45, 0.2, 1); const k = 0.7 + 0.42 * y; col.push(k, k, k); }); });
      for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) { const a = r * 4 + i, b = r * 4 + (i + 1) % 4; idx.push(a, a + 4, b); if (r < 2) idx.push(b, a + 4, b + 4); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); return g; })();
    const comb = (list, mat, parent) => { // list：{ p 根もと, n 肌の外向き, d 流れる向き, len, w, c }
      const m = new THREE.InstancedMesh(tuftGeo, mat, list.length), M = new THREE.Matrix4(), X = V(), Y = V(), Z = V(); m.frustumCulled = false;
      list.forEach(({ p, n, d, len, w, c }, i) => { Y.copy(d).normalize(); X.crossVectors(Y, n); if (X.lengthSq() < 1e-4) X.set(1, 0, 0); X.normalize(); Z.crossVectors(X, Y); M.makeBasis(X.multiplyScalar(w), Y.multiplyScalar(len), Z.multiplyScalar(w * 0.8)).setPosition(p.x - n.x * 0.012, p.y - n.y * 0.012, p.z - n.z * 0.012); m.setMatrixAt(i, M); const k = rnd(0.86, 1.1), pale = Math.min(...c) > 190 ? 1 - (1 - k) * 0.35 : k; m.setColorAt(i, paint(c.map(v => clamp(v * pale, 0, 255)))); }); parent.add(m); return m; };

    // 輪切りの表 K（[z, 中心の高さ, 横の半径, 縦の半径]）から、なめらかな筒を作る
    const spline = (K, u) => { const n = K.length - 1, f = clamp(u, 0, 1) * n, i = Math.min(n - 1, Math.floor(f)), t = f - i, q = j => K[clamp(j, 0, n)]; return K[0].map((_, k) => { const a = q(i - 1)[k], b = q(i)[k], c = q(i + 1)[k], d = q(i + 2)[k]; return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t); }); };
    const loft = (K, rows, colOf, mat, parent) => {
      const at = (u, a) => { const [z, y, rx, ry] = spline(K, u); return V(-Math.sin(a) * Math.max(0.002, rx), y - Math.cos(a) * Math.max(0.002, ry), z); }, C = 30, pos = [], col = [], idx = [];
      const spot = (u, a) => { const p = at(u, a), du = at(Math.min(1, u + 0.01), a).sub(at(Math.max(0, u - 0.01), a)), da = at(u, a + 0.02).sub(at(u, a - 0.02)), n = du.cross(da).normalize(), [, y] = spline(K, u); if (n.x * p.x + n.y * (p.y - y) < 0) n.negate(); return { p, n }; };
      for (let r = 0; r <= rows; r++) for (let i = 0; i <= C; i++) { const { p, n } = spot(r / rows, i / C * TAU), c = paint(mix(colOf(p, n), DARK, 0.15)); pos.push(p.x, p.y, p.z); col.push(c.r, c.g, c.b); if (r < rows && i < C) { const a = r * (C + 1) + i, b = a + C + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
      { const k = (Math.floor(rows / 2)) * (C + 1) + Math.floor(C / 4), q = g.attributes.normal, s = spot(Math.floor(rows / 2) / rows, Math.floor(C / 4) / C).n; if (q.getX(k) * s.x + q.getY(k) * s.y + q.getZ(k) * s.z < 0) { for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]]; g.setIndex(idx); g.computeVertexNormals(); } } // 裏返っていたら、向きを直す
      const m = new THREE.Mesh(g, mat); m.castShadow = true; m.frustumCulled = false; parent.add(m); return spot;
    };

    const world = new THREE.Group(), T = new THREE.Group(); world.add(T); // T の原点は胴の中心
    const seat = new THREE.Group(); T.add(seat);

    // ───────── 胴と、首まわりのたてがみ ─────────
    { const spot = loft([[-0.8, 0, 0.04, 0.04], [-0.71, -0.01, 0.28, 0.28], [-0.45, -0.05, 0.41, 0.41], [-0.1, -0.07, 0.43, 0.44], [0.22, -0.03, 0.38, 0.38], [0.5, 0, 0.35, 0.32], [0.72, 0.01, 0.25, 0.25], [0.9, 0.02, 0.17, 0.17]], 26, bodyCol, bodyFur, T), list = []; // +z＝首の方、-y＝お腹側
      for (let i = 0; i < 1500; i++) { const u = 0.03 + 0.95 * ((i * 0.7548777) % 1), { p, n } = spot(u, i * 2.39996), ruff = smooth(0.26, 0.55, p.z), belly = smooth(0.1, -0.7, n.y), d = V(0, 0, -1); d.addScaledVector(n, -d.dot(n) * 0.9).normalize().addScaledVector(n, 0.27 + 0.24 * ruff);
        const len = lerp(rnd(0.14, 0.2), rnd(0.25, 0.38), Math.max(ruff, belly * 0.35)); list.push({ p, n, d, len, w: len * lerp(0.42, 0.22, ruff) + 0.018, c: bodyCol(p, n) }); }
      comb(list, bodyFur, T); }

    // ───────── しっぽ：根もとから先まで太い、ふさふさの羽ぼうき ─────────
    const tail = new THREE.Group(); tail.position.set(0, 0.24, -0.6); T.add(tail);
    { const ringCol = p => mix(mix(BROWN, TAN, 0.5), DARK, Math.max(0.85 * smooth(-0.1, 0.6, Math.sin(p.z * 15)), smooth(-1.0, -1.25, p.z))), spot = loft([[0.04, 0, 0.05, 0.05], [-0.18, 0, 0.09, 0.09], [-0.5, 0, 0.13, 0.13], [-0.85, 0, 0.13, 0.13], [-1.12, 0, 0.09, 0.09], [-1.3, 0, 0.01, 0.01]], 20, ringCol, tailFur, tail), list = [];
      for (let i = 0; i < 400; i++) { const { p, n } = spot(0.04 + 0.94 * ((i * 0.7548777) % 1), i * 2.39996), len = rnd(0.2, 0.32) * smooth(0.1, -0.35, p.z) + 0.06; list.push({ p, n, d: V(0, 0, -1).addScaledVector(n, 0.5), len, w: len * 0.34 + 0.015, c: ringCol(p) }); }
      comb(list, tailFur, tail); }

    // ───────── 頭 ─────────
    const head = new THREE.Group(), HX = 0.29, HY = 0.255, HZ = 0.26, W = 0.72, S = 512, hill = (x, y, x0, y0, a, b) => Math.exp(-(((x - x0) / a) ** 2) - ((y - y0) / b) ** 2); head.position.set(0, -0.05, 1.0); head.scale.setScalar(1.14); T.add(head);
    const LIPY = -0.148; let chin = null; // LIPY：上くちびるの高さ。カットインで口が開いても、ここより上は動かない
    const bulge = (x, y) => 0.1 * hill(x, y, 0, -0.105, 0.115, 0.08) + 0.045 * hill(x, y, 0, -0.01, 0.055, 0.1) - 0.028 * (hill(x, y, 0.115, 0.03, 0.06, 0.05) + hill(x, y, -0.115, 0.03, 0.06, 0.05)) + 0.02 * (hill(x, y, 0.1, 0.11, 0.09, 0.035) + hill(x, y, -0.1, 0.11, 0.09, 0.035)), front = (x, y) => HZ * Math.sqrt(Math.max(0, 1 - (x / HX) ** 2 - (y / HY) ** 2)) + bulge(x, y);
    const cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d', { willReadFrequently: true }), X = x => (x / W + 0.5) * S, Y = y => (0.5 - y / W) * S, css = c => `rgb(${c.map(Math.round).join()})`; g.lineCap = g.lineJoin = 'round';
    { const blob = (x, y, a, b, c, soft = 0.6) => { g.save(); g.translate(X(x), Y(y)); g.scale(a / W * S, b / W * S); const q = g.createRadialGradient(0, 0, soft, 0, 0, 1), k = c.map(Math.round).join(); q.addColorStop(0, `rgba(${k},1)`); q.addColorStop(1, `rgba(${k},0)`); g.fillStyle = q; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore(); };
      const line = (c, w, ...p) => { g.strokeStyle = css(c); g.lineWidth = w / W * S; g.beginPath(); g.moveTo(X(p[0]), Y(p[1])); if (p.length === 6) g.quadraticCurveTo(X(p[2]), Y(p[3]), X(p[4]), Y(p[5])); else g.lineTo(X(p[2]), Y(p[3])); g.stroke(); };
      g.fillStyle = css(mix(BROWN, TAN, 0.45)); g.fillRect(0, 0, S, S); blob(0, 0.2, 0.2, 0.14, BROWN, 0.1);
      [-1, 1].forEach(s => { blob(s * 0.15, -0.06, 0.13, 0.09, TAN, 0.1); blob(s * 0.115, 0.1, 0.07, 0.035, CREAM, 0.2); blob(s * 0.1, -0.035, 0.07, 0.03, CREAM, 0.2); }); blob(0, 0, 0.05, 0.13, [170, 104, 58], 0.2); // 鼻すじは赤茶
      [-1, 1].forEach(s => { line(DARK, 0.019, s * 0.035, 0.085, s * 0.05, 0.16, s * 0.04, 0.27); line(DARK, 0.017, s * 0.075, 0.115, s * 0.1, 0.18, s * 0.09, 0.27); line(DARK, 0.017, s * 0.12, 0.115, s * 0.16, 0.16, s * 0.17, 0.24); line(DARK, 0.016, s * 0.175, 0.03, s * 0.23, 0.035, s * 0.3, 0.0); line(DARK, 0.016, s * 0.16, -0.015, s * 0.22, -0.04, s * 0.28, -0.1); }); line(DARK, 0.014, 0, 0.12, 0, 0.27); // おでこのM字と、目じりの線
      for (let i = 0; i < 1500; i++) { const a = rnd(0, TAU), r = 0.36 * Math.sqrt(rnd()), x = Math.cos(a) * r, y = Math.sin(a) * r, l = rnd(0.012, 0.03), d = Math.atan2(y + 0.02, x); g.globalAlpha = 0.5; line([TAN, BROWN, DARK, CREAM][i % 4], 0.003, x, y, x + Math.cos(d) * l, y + Math.sin(d) * l); } g.globalAlpha = 1; // 短い毛
      [-1, 1].forEach(s => blob(s * 0.052, -0.115, 0.088, 0.066, WHITE)); blob(0, -0.19, 0.13, 0.085, WHITE); blob(0.045, -0.04, 0.032, 0.075, WHITE, 0.3); // 白い口もと。写真の子と同じく、鼻の片側だけ白が上へのびる
      for (let i = 0; i < 260; i++) { const s = i % 2 ? 1 : -1, x = s * rnd(0.02, 0.13), y = rnd(-0.26, -0.07); line(WHITE, 0.004, x, y, x + s * rnd(0.01, 0.035), y - rnd(0, 0.03)); }
      [-1, 1].forEach(s => { g.fillStyle = css(DARK); g.beginPath(); g.ellipse(X(s * 0.115), Y(0.032), 0.068 / W * S, 0.06 / W * S, s * 0.18, 0, 7); g.fill(); line(DARK, 0.012, s * 0.066, 0.005, s * 0.052, -0.025); }); // 目のふち
      line([92, 58, 48], 0.007, 0, -0.08, 0, -0.122); [-1, 1].forEach(s => { line([92, 58, 48], 0.007, 0, -0.122, s * 0.03, -0.15, s * 0.072, -0.147); for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(120,96,84,.6)'; g.beginPath(); g.arc(X(s * (0.05 + (i % 3) * 0.02)), Y(-0.095 - (i >> 1) * 0.013), 1.8, 0, 7); g.fill(); } }); }
    const pixels = g.getImageData(0, 0, S, S).data, faceCol = (x, y) => { const i = (clamp(Math.round(Y(y)), 0, S - 1) * S + clamp(Math.round(X(x)), 0, S - 1)) * 4; return [pixels[i], pixels[i + 1], pixels[i + 2]]; };
    { const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; const geo = new THREE.SphereGeometry(1, 48, 36), p = geo.attributes.position, uv = geo.attributes.uv;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i) * HX, y = p.getY(i) * HY, z = p.getZ(i); p.setXYZ(i, x * (1 + 0.1 * Math.exp(-(((y + 0.07) / 0.1) ** 2))), y, z * HZ + (z > 0 ? bulge(x, y) * smooth(0, 0.35, z) : 0)); uv.setXY(i, x / W + 0.5, (z < 0 ? Math.max(y, 0.2) : y) / W + 0.5); } geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, toon(0xffffff, { map })); m.castShadow = true; head.add(m); const rest = p.array.slice(); let was = 0;
      chin = gape => { if (gape === was) return; was = gape; const low = LIPY - gape * 0.58; for (let i = 0; i < p.count; i++) { const k = i * 3, y = rest[k + 1], z = rest[k + 2]; p.array[k + 2] = gape > 0 && z > 0.08 && y < LIPY - 0.004 && y > low ? 0.08 : z; } p.needsUpdate = true; }; } // 下アゴが落ちたぶん、もとのあごの面を奥へ引っこめる
    { // ほおと頭の後ろの長い毛、耳の中の毛
      const list = []; for (let i = 0; i < 430; i++) { const y = 1 - (i + 0.5) / 430 * 2, a = i * 2.39996, w = Math.sqrt(1 - y * y), n = V(Math.cos(a) * w, y, Math.sin(a) * w), p = V(n.x * HX, n.y * HY, n.z * HZ); if (n.z > 0.15 && Math.abs(p.x) < 0.225 && p.y > -0.2) continue; const cheek = smooth(0.12, 0.24, Math.abs(p.x)) * smooth(0.1, -0.02, p.y), c = p.z > 0 ? faceCol(p.x, p.y) : bodyCol(V(p.x, 0.1, p.z), V(0, 0.2, 0)), under = p.y < -0.14 && p.z > -0.05, len = lerp(rnd(0.08, 0.13), rnd(0.18, 0.27), Math.max(cheek, under ? 0.5 : 0)), d = V(n.x * 0.5, -0.35 - 0.6 * cheek, -0.8 + 0.35 * cheek); d.addScaledVector(n, -d.dot(n) * 0.9).normalize().addScaledVector(n, 0.3); list.push({ p, n, d, len, w: len * 0.32 + 0.015, c: under ? WHITE : c }); }
      [-1, 1].forEach(s => { for (let i = 0; i < 12; i++) list.push({ p: V(s * (0.12 + 0.012 * i * 0.7), 0.215, 0.055), n: V(0, 0, 1), d: V(s * (0.1 + i * 0.05), 1, 0.25), len: rnd(0.08, 0.15), w: 0.028, c: CREAM }); for (let i = 0; i < 3; i++) list.push({ p: V(s * 0.228, 0.41, -0.01), n: V(0, 0, 1), d: V(s * (0.2 + i * 0.12), 1, -0.1), len: 0.07, w: 0.018, c: DARK }); }); // 耳の先の飾り毛
      comb(list, limbFur, head); }
    const brown = toon(0x7d5836), pink = toon(0xd9a78c);
    [-1, 1].forEach(s => { const e = new THREE.Group(); e.position.set(s * 0.18, 0.21, 0); e.rotation.set(-0.08, s * 0.3, -s * 0.24); head.add(e); const outer = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.24, 20), brown); outer.position.y = 0.09; outer.scale.z = 0.45; outer.castShadow = true; const inner = new THREE.Mesh(new THREE.ConeGeometry(0.082, 0.19, 18), pink); inner.position.set(0, 0.075, 0.03); inner.scale.z = 0.4; e.add(outer, inner); });
    const eyeMap = (() => { const q = document.createElement('canvas'); q.width = q.height = 128; const c = q.getContext('2d'), r = c.createRadialGradient(64, 64, 6, 64, 64, 60); r.addColorStop(0, '#d6d88a'); r.addColorStop(0.45, '#9dba5c'); r.addColorStop(0.85, '#5f8a46'); r.addColorStop(1, '#2c3d22'); c.fillStyle = r; c.fillRect(0, 0, 128, 128); c.strokeStyle = 'rgba(60,90,40,.35)'; for (let i = 0; i < 40; i++) { const a = i / 40 * TAU; c.beginPath(); c.moveTo(64 + Math.cos(a) * 20, 64 + Math.sin(a) * 20); c.lineTo(64 + Math.cos(a) * 52, 64 + Math.sin(a) * 52); c.stroke(); } c.fillStyle = '#14120f'; c.beginPath(); c.ellipse(64, 64, 10, 27, 0, 0, 7); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(50, 44, 9, 0, 7); c.fill(); const t = new THREE.CanvasTexture(q); t.colorSpace = THREE.SRGBColorSpace; return t; })();
    const lids = [-1, 1].map(s => { const e = new THREE.Group(), R = 0.061; e.position.set(s * 0.115, 0.032, front(0.115, 0.032) - 0.022); e.rotation.y = s * 0.28; head.add(e); const geo = new THREE.SphereGeometry(R, 24, 18), p = geo.attributes.position, uv = geo.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / R / 2 + 0.5, p.getY(i) / R / 2 + 0.5); e.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: eyeMap })));
      const tilt = new THREE.Group(), lid = new THREE.Mesh(new THREE.SphereGeometry(R * 1.1, 24, 12, 0, TAU, 0, Math.PI / 2), toon(0x6b4a30)); tilt.rotation.z = s * 0.2; tilt.add(lid); e.add(tilt); return lid; }); // まぶた：内側を下げて、きりっとした目つきに
    { const n = new THREE.Mesh(new THREE.SphereGeometry(0.027, 16, 12), toon(0xb5665a)); n.scale.set(1.15, 0.75, 0.7); n.position.set(0, -0.062, front(0, -0.062) + 0.006); head.add(n);
      const hair = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0007, 0.0024, 1, 5).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }), 14), o = new THREE.Object3D(); hair.frustumCulled = false; let k = 0; [-1, 1].forEach(s => { for (let i = 0; i < 7; i++) { const brow = i > 4, x = brow ? 0.1 + (i - 5) * 0.03 : 0.075 + (i % 2) * 0.025, y = brow ? 0.1 : -0.09 - i * 0.012; o.position.set(s * x, y, front(x, y)); o.quaternion.setFromUnitVectors(UP, V(s * 1, brow ? 1.1 : 0.22 - i * 0.12, brow ? 0.5 : 0.12).normalize()); o.scale.set(1, brow ? 0.13 : 0.3, 1); o.updateMatrix(); hair.setMatrixAt(k++, o.matrix); } }); head.add(hair); } // ひげ

    // ───────── あんぐり開いた四角い口：カットインの時だけ出す。上くちびるは顔に付いたまま、下アゴだけが落ちる。閉じるほど縦につぶれる ─────────
    const mouth = new THREE.Group(), MW = 0.165, MH = 0.29, top = x => front(x, LIPY) + 0.012; mouth.position.y = LIPY; mouth.visible = false; head.add(mouth);
    { const LIP = [122, 62, 58], RED = [196, 62, 70], DEEP = [92, 16, 28], PIT = [22, 4, 10], rows = [[0.72, 0.16, 0.05, WHITE], [0.95, 0.32, 0.2, WHITE], [1.07, 0.42, 0.31, WHITE], [1.05, 0.445, 0.335, LIP], [0.97, 0.445, 0.335, LIP], [0.9, 0.41, 0.31, RED], [0.7, 0.36, 0.25, DEEP], [0.4, 0.33, 0.2, PIT], [0.001, 0.3, 0.18, PIT]], C = 96, BOX = 9 /* 口の四角さ。2 でだ円、大きいほど角が立つ */, pos = [], col = [], idx = [];
      const at = (k, zt, zb, a) => { const c = Math.cos(a), n = Math.sin(a), r = (Math.abs(c) ** BOX + Math.abs(n) ** BOX) ** (-1 / BOX); const x = c * r * MW * k; return V(x, -MH + n * r * MH * k, lerp(zb - 0.05, top(x) + zt - 0.445, clamp((n * r + 1) / 2, 0, 1))); }; // 上は口もとの丸みに沿わせ、下は外れたあごの先
      rows.forEach(([k, zt, zb, c], r) => { const q = paint(c); for (let i = 0; i <= C; i++) { const p = at(k, zt, zb, i / C * TAU); pos.push(p.x, p.y, p.z); col.push(q.r, q.g, q.b); if (r < rows.length - 1 && i < C) { const a = r * (C + 1) + i, b = a + C + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); } } });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); mouth.add(new THREE.Mesh(g, toon(0xffffff, { vertexColors: true, side: THREE.DoubleSide })));
      const list = []; for (let i = 0; i < 150; i++) { const a = Math.PI * (1.02 + 0.96 * ((i * 0.618) % 1)), u = (i * 0.7549) % 1, p = at(lerp(0.8, 1.05, u), lerp(0.2, 0.41, u), lerp(0.09, 0.3, u), a), n = V(Math.cos(a), Math.sin(a), 0), len = rnd(0.09, 0.15); list.push({ p, n, d: V(n.x * 0.5, n.y * 0.5, -0.8), len, w: len * 0.34 + 0.012, c: i % 5 ? WHITE : CREAM }); } comb(list, limbFur, mouth);
      const ivory = toon(0xfffbee), cone = (x, y, z, r, len, down) => { const m = new THREE.Mesh(new THREE.ConeGeometry(r, len, 12), ivory); m.position.set(x, y + (down ? -len / 2 : len / 2), z); if (down) m.rotation.x = Math.PI; mouth.add(m); };
      [-1, 1].forEach(s => { cone(s * 0.118, -0.008, top(0.118) - 0.02, 0.024, 0.16, true); cone(s * 0.118, -MH * 2 + 0.02, 0.285, 0.022, 0.12, false); for (let i = 0; i < 4; i++) { const x = 0.012 + i * 0.024; cone(s * x, -0.006, top(x) - 0.012, 0.012, 0.04, true); cone(s * x, -MH * 2 + 0.016, 0.285, 0.0115, 0.036, false); } });
      const tongue = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), toon(0xf08a92)); tongue.scale.set(0.1, 0.03, 0.16); tongue.position.set(0, -MH * 2 + 0.1, 0.25); tongue.rotation.x = 0.3; mouth.add(tongue); }
    const glow = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffffff })); glow.position.set(0, -MH * 0.95, 0.27); mouth.add(glow);

    // ───────── 足 ─────────
    const bone = (rs, len, colOf) => { const o = new THREE.Group(), geo = new THREE.LatheGeometry([[0, -rs[0]], [rs[0] * 0.75, -rs[0] * 0.65], ...rs.map((r, i) => [r, len * i / (rs.length - 1)]), [0, len + rs[rs.length - 1] * 0.8]].map(q => new THREE.Vector2(...q)), 16), p = geo.attributes.position, col = []; for (let i = 0; i < p.count; i++) { const c = paint(colOf(p.getY(i) / len)); col.push(c.r, c.g, c.b); } geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); const m = new THREE.Mesh(geo, limbFur); m.castShadow = true; o.add(m); world.add(o); return o; };
    const band = (k, f) => mix(mix(BROWN, TAN, 0.45), DARK, 0.8 * smooth(0.2, 0.8, Math.sin(k * f))), sock = (a, b) => k => mix(band(k, 11), WHITE, smooth(a, b, k));
    const shag = (o, len, r, n, size) => comb(Array.from({ length: n }, (_, i) => { const y = ((i * 0.618) % 1) * 0.95, a = i * 2.39996, q = V(Math.cos(a), 0, Math.sin(a)), R = r(y); return { p: V(q.x * R, y * len, q.z * R), n: q, d: V(q.x * 0.3, 1, q.z * 0.3), len: rnd(0.8, 1.2) * size, w: size * 0.38, c: band(y, 11) }; }), limbFur, o);
    const legs = [[-1, 1], [1, 1], [-1, 0], [1, 0]].map(([s, fore], i) => { const upper = fore ? bone([0.145, 0.13, 0.1, 0.08], 0.37, k => band(k, 11)) : bone([0.2, 0.205, 0.15, 0.085], 0.43, k => band(k, 11)), lower = fore ? bone([0.08, 0.07, 0.064, 0.058], 0.35, sock(0.45, 0.75)) : bone([0.078, 0.062, 0.05, 0.047], 0.4, k => band(k, 11)), shank = fore ? null : bone([0.05, 0.047, 0.05], 0.22, sock(0.1, 0.6));
      shag(upper, fore ? 0.37 : 0.43, fore ? y => lerp(0.14, 0.08, y) : y => lerp(0.21, 0.095, y), fore ? 60 : 85, fore ? 0.13 : 0.18);
      const paw = new THREE.Group(); world.add(paw); const w = toon(0xf6f1ea), pad = new THREE.Mesh(new THREE.SphereGeometry(0.082, 18, 12), w); pad.scale.set(1, 0.72, 1.3); pad.position.set(0, 0.055, 0.035); pad.castShadow = true; paw.add(pad); [-1, 0, 1].forEach(k => { const q = new THREE.Mesh(new THREE.SphereGeometry(0.033, 12, 8), w); q.position.set(k * 0.045, 0.036, 0.122 - Math.abs(k) * 0.014); paw.add(q); }); // つま先
      return { s, fore, upper, lower, shank, paw, beat: s > 0 ? 0 : 0.5 }; });

    // ───────── 動き ─────────
    const aim = (o, a, b) => { o.position.copy(a); o.quaternion.setFromUnitVectors(UP, V().copy(b).sub(a).normalize()); };
    const bend = (a, to, l1, l2, pole) => { const d = V().copy(to).sub(a), L = clamp(d.length(), 0.05, (l1 + l2) * 0.998), side = pole.clone(); d.normalize(); side.addScaledVector(d, -side.dot(d)).normalize(); const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)); return { mid: a.clone().addScaledVector(d, x).addScaledVector(side, h), end: a.clone().addScaledVector(d, L) }; };
    const stride = (p, reach, high) => { if (p < 0.36) { const u = p / 0.36; return { z: lerp(reach, -reach, u), y: 0, tip: 0.5 * smooth(0.6, 1, u) }; } const u = (p - 0.36) / 0.64; return { z: lerp(-reach, reach, smooth(0, 1, u)), y: high * Math.sin(Math.PI * u ** 0.85), tip: lerp(1.3, -0.25, smooth(0.1, 0.9, u)) }; };
    const SIZE = 1.22, ARM = 1.17; world.scale.setScalar(SIZE); legs.forEach(L => { if (L.fore) { L.upper.scale.setScalar(ARM); L.lower.scale.setScalar(ARM); L.paw.scale.setScalar(ARM); } }); let t = 0, ph = 0, air = 0, load = null; const from = V(0, 1.56, 0.47), BACK = V(0, 1.36, 0.12), FLAT = new THREE.Quaternion(); T.rotation.order = 'ZYX'; const inv = new THREE.Quaternion(), qa = new THREE.Quaternion(), eu = new THREE.Euler(), level = (o, x, y, z) => o.quaternion.copy(inv).multiply(qa.setFromEuler(eu.set(x, y, z))), GRIP = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2); // level：胴の傾きを打ち消して、まっすぐ立てる
    return {
      group: world, body: T, head, seat, carry(who) { load = who; seat.add(who.group); },
      update(dt, { x = 0, z = 0, speed = 1, hop = -1, high = 1, steer = 0 }) {
        t += dt; const s = clamp(speed * 1.3, 0, 1), fly = hop >= 0; ph = (ph + dt * (0.6 + 1.3 * speed) * clamp(speed * 8, 0, 1)) % 1; air += ((fly ? 1 : 0) - air) * (1 - Math.exp(-dt * 16)); time.value = t; blow.value = 0.25 + 0.75 * s;
        const h = fly ? high / SIZE * 4 * hop * (1 - hop) : 0, run = s * (1 - air), w = ph * TAU, bob = Math.cos(w * 2 - 0.9), roll = 0.075 * run * Math.sin(w + 0.4), lean = lerp(0, 0.1, s) + (fly ? 0.22 * (1 - 2 * hop) : 0);
        world.position.set(x, 0, z); world.rotation.set(0, steer * 0.2, 0); T.position.set(0.03 * run * Math.sin(w + 0.4), 1.36 + 0.01 * Math.sin(t * 2.2) * (1 - s) - 0.045 * run * bob + h, -0.06); T.rotation.set(lean - Math.PI / 2, 0.12 * run * Math.sin(w), roll); T.updateMatrix(); inv.copy(T.quaternion).invert(); // 腰を振って、のしのし走る
        const peek = smooth(0.35, 0.8, Math.sin(t * 0.55)); level(head, 0.02 + 0.3 * peek + 0.03 * run * bob, 0.35 * peek, roll * 0.4 - 0.12 * peek); /* ときどき、腕の中の寝顔をのぞきこむ */ level(tail, lerp(0.35, 0.12, s) + 0.05 * run * bob, 0.2 * Math.sin(t * lerp(1.6, 5.5, s) + 0.9), 0); level(seat, 0, 0, roll * 0.5 + 0.035 * Math.sin(t * 1.7)); seat.position.set(0, -0.53, 0.2);
        plume.value.set(0.12 * Math.sin(t * lerp(1.6, 5.5, s)), lerp(0.5, 0.22 + 0.05 * bob, s) - 0.12 * air, 0);
        mouth.visible = false; chin(0); const wink = (t % 4.3) < 0.13; lids.forEach(l => { l.rotation.x = wink ? 1.5 : -0.52; });
        legs.forEach(L => { const r = stride((ph + L.beat) % 1, 0.4, 0.3);
          if (L.fore) { const sh = V(L.s * 0.31, -0.02, 0.5).applyMatrix4(T.matrix), to = seat.position.clone().applyMatrix4(T.matrix).add(L.s > 0 ? V(0.2, -0.1, 0.2) : V(-0.24, -0.16, 0.2)), b = bend(sh, to, 0.37 * ARM, 0.35 * ARM, V(L.s, -0.7, 0.1)); // 両手で赤ちゃん抱っこ：片方は背中と頭、もう片方はひざの下
            aim(L.upper, sh, b.mid); aim(L.lower, b.mid, b.end); L.paw.quaternion.copy(L.lower.quaternion).multiply(GRIP); L.paw.position.copy(b.end); }
          else { const hip = V(L.s * 0.2, 0, -0.5).applyMatrix4(T.matrix), foot = V(L.s * lerp(0.22, 0.15, s), r.y * s, hip.z + lerp(0.1, 0.04, s) + r.z * s).lerp(V(L.s * 0.2, h + 0.3, hip.z + (L.s > 0 ? 0.32 : -0.12)), air), tip = lerp(r.tip * s, 0.6, air), hock = foot.clone().add(V(0, 0.21 - 0.03 * tip, -0.1 - 0.06 * tip)), b = bend(hip, hock, 0.43, 0.4, V(L.s * 0.3, 0.1, 1));
            aim(L.upper, hip, b.mid); aim(L.lower, b.mid, b.end); const q = b.end.clone().add(foot).sub(hock).add(V(0, 0.05, 0)); aim(L.shank, b.end, q); L.paw.position.copy(q).add(V(0, -0.05, 0)); L.paw.rotation.set(tip, 0, 0); } });
        if (load) load.update(dt, { s, w, bob: run * bob, air });
      },
      // カットイン。s＝向く側、wind＝投げる前のため 0〜1、fling＝腕を振り上げる 0〜1、fly＝投げられた人が宙にいる進み（-1＝まだ胸の中、1で背中に落ちる）、land＝落ちてからの秒数、down＝四つんばいになる 0〜1、gape＝口の開き 0〜1（少し超えてよい）、charge＝口の中の光 0〜1、power＝光線の勢い 0〜1
      blast(dt, s, x, z, { wind = 0, fling = 0, fly = -1, land = 0, down = 0, gape = 0, charge = 0, power = 0 }) {
        t += dt; time.value = t; blow.value = 0.35 + 1.1 * power; const d = smooth(0, 1, down), f = smooth(0, 1, fling), open = Math.min(1, gape), buzz = (power + 0.35 * charge) * Math.sin(t * 95) * 0.012, dip = wind * (1 - f);
        world.position.set(x, 0, z); world.rotation.set(0, s * Math.PI / 2, 0); T.position.set(buzz, lerp(1.36 - 0.17 * dip + 0.08 * f, 0.83, d) + 0.2 * Math.sin(Math.PI * d) + buzz, lerp(-0.06, 0.3, d) - 0.08 * power); T.rotation.set(lerp(-Math.PI / 2 + 0.22 * dip - 0.12 * f, -0.2 - 0.05 * power, d), 0, 0); T.updateMatrix(); inv.copy(T.quaternion).invert();
        if (fly < 0) { seat.position.set(0, -0.53, 0.2); from.copy(seat.position).applyMatrix4(T.matrix); level(seat, 0, 0, 0); }
        else { const u = Math.min(1, fly); seat.position.lerpVectors(from, BACK, u); seat.position.y += 4 * 4.2 * u * (1 - u) + (u < 1 ? 0 : 0.22 * Math.abs(Math.sin(land * 9)) * Math.exp(-land * 6)); seat.position.applyMatrix4(T.matrix.clone().invert()); level(seat, -Math.PI * 4 * u, 0, 0); }
        level(head, lerp(0.12 * dip - 0.55 * f, -0.1, d) + buzz * 2, 0, 0); level(tail, lerp(0.35, 1.1, d) + 0.06 * Math.sin(t * 42) * power, 0.12 * Math.sin(t * 5), 0); plume.value.set(0, 0.2, 0); lids.forEach(l => { l.rotation.x = -0.52 - 0.55 * open; });
        mouth.visible = gape > 0.02; mouth.scale.y = Math.max(0.03, gape); chin(mouth.visible ? gape : 0); glow.visible = charge > 0.01; glow.scale.set(0.07 * charge, 0.09 * charge, 0.05 * charge);
        legs.forEach(L => {
          if (L.fore) { const sh = V(L.s * lerp(0.31, 0.24, d), -0.02, 0.5).applyMatrix4(T.matrix), g0 = V(L.s * 0.33, 0, 0.94), to = from.clone().add(L.s > 0 ? V(0.2, -0.1, 0.2) : V(-0.24, -0.16, 0.2)).lerp(V(L.s * 0.34, 2.45, 0.42), f).lerp(g0.clone().add(V(0, 0.1, -0.02)), d), b = bend(sh, to, 0.37 * ARM, 0.35 * ARM, V(L.s, -0.7, 0.1).lerp(V(L.s * 0.25, 0.1, -1), d));
            aim(L.upper, sh, b.mid); aim(L.lower, b.mid, b.end); L.paw.quaternion.copy(L.lower.quaternion).multiply(GRIP).slerp(FLAT, d); L.paw.position.copy(b.end).add(V(0, -0.1 * d, 0.02 * d)); }
          else { const hip = V(L.s * 0.2, 0, -0.5).applyMatrix4(T.matrix), foot = V(L.s * lerp(0.24, 0.32, d), 0, lerp(0.04, -0.16, d)), b = bend(hip, foot.clone().add(V(0, 0.21, -0.1)), 0.43, 0.4, V(L.s * 0.3, 0.1, 1)), q = b.end.clone().add(V(0, -0.16, 0.1)); aim(L.upper, hip, b.mid); aim(L.lower, b.mid, b.end); aim(L.shank, b.end, q); L.paw.position.copy(q).add(V(0, -0.05, 0)); L.paw.rotation.set(0, 0, 0); } });
        if (load) load.update(dt, { s: 1, w: t * 3, bob: 0, air: fly >= 0 && fly < 1 ? 1 : 0 });
      },
      muzzle(out) { mouth.updateWorldMatrix(true, false); return mouth.localToWorld(out.set(0, -MH, 0.33)); }, // 口のまん中（世界の座標）
    };
  }

  // ───────── 猫の肩で安らかに爆睡する人：広いおでこ、茶色いロン毛。クリーム色のシャツ、黒いネクタイ、薄茶のカーディガン、こげ茶のロングコート ─────────
  function sleeper(THREE, kit) {
    const { toon, mesh, ball, lathe, bone, sleeve, bend, aim, skin, realSkin, skullGeo, faceTexture } = kit, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2;
    const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); }, both = f => { f(-1); f(1); };
    let seed = 41; const rnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + seed / 2147483647 * (b - a); };
    const cream = toon(0xf6e9c8), black = toon(0x1d1b20), knit = toon(0xc29a6c), knitDark = toon(0xa27c50), coat = toon(0x47301f, { side: THREE.DoubleSide }), coatDark = toon(0x33211a), slacks = toon(0x46434a), shoe = toon(0x2f2320), HAIR = 0x6e4527;
    const g = new THREE.Group(), T = new THREE.Group(), H = 0.46, W = 0.15; g.add(T); const flat = m => { m.scale.z = 0.8; return m; };
    flat(lathe([[0, -0.05], [W, -0.05], [W * 1.02, H * 0.3], [W, H * 0.68], [W * 0.9, H * 0.86], [W * 0.5, H * 0.97], [0, H]], cream, T)); flat(ball(W * 1.05, slacks, T, 1, 0.7, 1)).position.y = -0.03;
    const shell = (open, grow, low, mat, edge) => { const prof = [[1.0, low], [1.04, H * 0.25], [1.01, H * 0.5], [1.02, H * 0.68], [0.93, H * 0.87], [0.62, H * 0.99]].map(([r, y]) => [r * W * grow, y]); flat(mesh(new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(...p)), 30, open, TAU - open * 2), mat, T)); both(s => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(prof.map(([r, y]) => V(s * Math.sin(open) * r, y, Math.cos(open) * r * 0.8))), 20, 0.0095, 8), edge, T)); };
    shell(0.44, 1.09, -0.09, knit, knitDark); shell(0.86, 1.24, -0.04, coat, coatDark);
    [0.1, 0.3, 0.5].forEach(k => { const b = ball(0.012, knitDark, T, 1, 1, 0.5); b.position.set(0.083, H * k, W * 0.86); }); // カーディガンのボタン
    both(s => { const c = mesh(new THREE.BoxGeometry(0.075, 0.05, 0.014), cream, T); c.position.set(s * 0.042, H * 0.97, 0.088); c.rotation.set(-0.35, s * 0.45, s * -0.5); const l = mesh(new THREE.BoxGeometry(0.05, 0.2, 0.018), coatDark, T); l.position.set(s * 0.148, H * 0.72, 0.105); l.rotation.set(-0.12, s * 0.8, s * -0.16); }); // シャツのえり、コートのえり
    const tie = new THREE.Group(); tie.position.set(0, H * 0.93, 0.108); T.add(tie); { const k = mesh(new THREE.CylinderGeometry(0.026, 0.017, 0.04, 4), black, tie); k.rotation.y = Math.PI / 4; k.scale.z = 0.7; const sh = new THREE.Shape(); [[-0.014, -0.015], [0.014, -0.015], [0.032, -0.27], [0, -0.315], [-0.032, -0.27]].forEach(([x, y], i) => i ? sh.lineTo(x, y) : sh.moveTo(x, y)); mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.008, bevelEnabled: false }), black, tie); }
    { const c = mesh(new THREE.TorusGeometry(W * 0.62, 0.028, 10, 26, TAU - 2.3), coat, T); c.rotation.set(Math.PI / 2, 0, Math.PI / 2 + 1.15); c.position.y = H * 0.99; }
    // コートのすそ：腰から下が、猫の腕のあいだから下へ長く垂れて、揺れる
    const CU = 22, CV = 9, OPEN = 0.95, skirt = new THREE.PlaneGeometry(1, 1, CU, CV), skirtM = mesh(skirt, coat, g); skirtM.frustumCulled = skirtM.children[0].frustumCulled = false;
    const flap = (t, wind) => { const p = skirt.attributes.position; for (let j = 0; j <= CV; j++) for (let i = 0; i <= CU; i++) { const v = j / CV, a = OPEN + (TAU - OPEN * 2) * i / CU, r = lerp(W * 1.25, 0.31, v), wave = (Math.sin(t * 10 - v * 5 + a * 2.3) * 0.045 + Math.sin(t * 16 - v * 7 + a * 4) * 0.02) * (0.3 + wind); const e = 0.62 * v ** 1.4; p.setXYZ(j * (CU + 1) + i, Math.sin(a) * (r + v * wave) + drop.x * e, -0.02 - v * 0.34 + drop.y * e + v * wave, Math.cos(a) * r * 0.8 + drop.z * e - v * wave); } p.needsUpdate = true; skirt.computeVertexNormals(); };

    { const up = V(0.93, 0.37, 0).normalize(), f = V(-0.37, 0.93, 0).multiplyScalar(0.55).add(V(0, 0, 0.84)).normalize(); g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(up.clone().cross(f), up, f)); g.scale.setScalar(0.87); }
    const drop = V(0, -1, 0).applyQuaternion(g.quaternion.clone().invert()); // 体から見た、本当の下
    // ───────── 頭：主人公たちと同じ彫りの顔を、面長に、あごをとがらせて ─────────
    const neck = new THREE.Group(), head = new THREE.Group(), inner = new THREE.Group(); neck.position.y = H + 0.03; T.add(neck); { const n = mesh(new THREE.CylinderGeometry(0.06, 0.068, 0.26, 20), realSkin, neck, false); n.position.y = 0.05; } head.position.y = 0.285; neck.add(head); inner.position.z = 0.02; head.add(inner);
    const long = geo => { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = smooth(-0.09, -0.27, y); p.setX(i, p.getX(i) * (1 - 0.34 * k)); p.setY(i, y - 0.06 * k + 0.035 * smooth(0.08, 0.28, y)); } geo.computeVertexNormals(); return geo; };
    mesh(long(skullGeo(0.92, 170, 210, null, 3)), new THREE.MeshStandardMaterial({ map: faceTexture({ gums: 3, brow: '#6b4326', iris: '#000' }), roughness: 0.6 }), inner, false);
    const grown = (x, y, z) => smooth(0.012, -0.014, z - 0.03 - 0.05 * smooth(0.1, 0.19, Math.abs(x)) + 0.02 * smooth(0.2, 0.28, y)) * smooth(-0.12, -0.06, y); // 生えぎわ：頭のてっぺんまで後退している
    mesh(long(skullGeo(0.92, 150, 90, (cs, x, y, z, ph) => lerp(-0.014, 0.009 + Math.sin(ph * 61 + y * 30) * 0.002 + Math.sin(ph * 113) * 0.0015, grown(x, y + Math.sin(ph * 41) * 0.006, z + Math.sin(ph * 57 + y * 40) * 0.006)))), new THREE.MeshStandardMaterial({ color: HAIR, roughness: 0.6 }), inner, false);
    // 長い髪：1束ずつ頂点シェーダーで垂らす。はじめは頭に沿い、先へ行くほど本当の下（down）へ落ちる。JavaScript は向きを渡すだけ
    const U = { down: { value: V(0, -1, 0) }, wind: { value: V() }, time: { value: 0 } }, hair = (() => {
      const pos = [], root = [], out = [], info = [], col = [], idx = [], RINGS = 11, SIDES = 5, c = new THREE.Color(), base = new THREE.Color(HAIR); let n = 0;
      const strand = (p, o, len, thick) => { c.copy(base).multiplyScalar(rnd(0.62, 1.35)); const sway = rnd(0, 6); for (let r = 0; r <= RINGS; r++) for (let i = 0; i <= SIDES; i++) { pos.push(p.x, p.y, p.z); root.push(p.x, p.y, p.z, len); out.push(o.x, o.y, o.z, sway); info.push(r / RINGS, i / SIDES * TAU, thick); col.push(c.r, c.g, c.b); if (r < RINGS && i < SIDES) { const a = n + r * (SIDES + 1) + i, b = a + SIDES + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); } } n += (RINGS + 1) * (SIDES + 1); };
      for (let i = 0; i < 330; i++) { const y = 0.98 - (i + 0.5) / 330 * 1.05, a = i * 2.39996, w = Math.sqrt(1 - y * y), d = V(Math.cos(a) * w, y, Math.sin(a) * w), p = V(d.x * 0.212, d.y * 0.305, d.z * 0.235 - 0.005); if (p.z > 0.045 || (p.z > -0.02 && Math.abs(p.x) < 0.09)) continue; strand(p, d, lerp(0.86, 0.62, smooth(0.3, -0.05, p.y)) * rnd(0.86, 1.08) - (0.3 - p.y) * 0.1, rnd(0.011, 0.018)); }
      both(s => { for (let i = 0; i < 9; i++) strand(V(s * 0.2, 0.17 - i * 0.02, 0.055 - i * 0.004), V(s, 0.1, 0.12), rnd(0.62, 0.74), 0.014); }); // 顔のわき
      for (let i = 0; i < 17; i++) { const x = (i / 8 - 1) * 0.12; strand(V(x, 0.3 - x * x * 3.4, 0.045), V(x * 2, 0.7, 0.75), rnd(0.06, 0.11), 0.008); } // てっぺんに残った、短い前髪
      const geo = new THREE.BufferGeometry(); [['position', pos, 3], ['normal', pos, 3], ['aRoot', root, 4], ['aOut', out, 4], ['aInfo', info, 3], ['color', col, 3]].forEach(([k, v, q]) => geo.setAttribute(k, new THREE.Float32BufferAttribute(v, q))); geo.setIndex(idx);
      const mat = toon(0xffffff, { vertexColors: true, side: THREE.DoubleSide }); mat.customProgramCacheKey = () => 'kago-longhair'; mat.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = `attribute vec4 aRoot, aOut; attribute vec3 aInfo; uniform vec3 down, wind; uniform float time;
        vec3 lock(float u) { float L = aRoot.w, k = u - .16 * (1. - exp(-u * 6.)) * step(.3, L); vec3 p = aRoot.xyz + aOut.xyz * .03 * (1. - exp(-u * 9.)) + vec3(0., -1., 0.) * L * (u - k) + down * L * k; float e = length(p / vec3(.212, .33, .245)); if (e < 1.05) p *= 1.05 / e;
          vec2 q = normalize(p.xz + vec2(.0001)); p.z = mix(p.z, min(p.z, aRoot.z), step(.3, L)); /* 顔にはかぶせない */ return p + (wind + .035 * vec3(sin(time * 7. + aOut.w), 0., cos(time * 6. + aOut.w * 1.7))) * u * u * step(.3, L); }\n` + s.vertexShader.replace('#include <beginnormal_vertex>', `float hu = aInfo.x; vec3 hc = lock(hu), ht = normalize(lock(min(1., hu + .04)) - lock(max(0., hu - .04))), hx = normalize(cross(ht, aOut.xyz + vec3(.01, .02, .03))), hz = cross(hx, ht), objectNormal = hx * cos(aInfo.y) + hz * sin(aInfo.y);`).replace('#include <begin_vertex>', 'vec3 transformed = hc + objectNormal * aInfo.z * (1. - .75 * hu * hu);'); };
      const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; inner.add(m); return m; })();

    const L = { thigh: 0.33, shin: 0.33, upper: 0.24, fore: 0.23 };
    const legs = [-1, 1].map(s => { const thigh = new THREE.Group(), shin = new THREE.Group(), foot = new THREE.Group(); g.add(thigh, shin, foot); sleeve(0.082, 0.068, L.thigh, slacks, thigh); ball(0.07, slacks, shin); sleeve(0.068, 0.062, L.shin * 0.94, slacks, shin); ball(0.066, shoe, foot, 0.85, 0.72, 1.75).position.set(0, -0.02, 0.05); return { s, thigh, shin, foot }; });
    const arms = [-1, 1].map(s => { const upper = new THREE.Group(), fore = new THREE.Group(), hand = new THREE.Group(); g.add(upper, fore, hand); ball(0.074, coat, upper); sleeve(0.074, 0.064, L.upper, coat, upper); ball(0.062, coat, fore); sleeve(0.062, 0.066, L.fore * 0.8, coat, fore); sleeve(0.045, 0.045, L.fore * 0.92, cream, fore); ball(0.047, skin, hand, 0.9, 1.15, 0.65); [-1, 0, 1].forEach(k => { const f = bone(0.0125, 0.045, skin, hand); f.position.set(k * 0.024, 0.035, 0); }); return { s, upper, fore, hand }; });
    let t = 0, lag = 0, lagV = 0; const q = new THREE.Quaternion();
    return {
      group: g, head,
      update(dt, { s = 0, w = 0, bob = 0, air = 0 }) { // 体は力が抜けきっていて、猫の揺れに少し遅れてついていく
        t += dt; const breath = Math.sin(t * TAU / 3.6); lagV += ((bob * 0.8 + air * 0.6 - lag) * 90 - lagV * 9) * dt; lag += lagV * dt;
        g.position.set(-0.13, -0.03 + 0.012 * lag, 0); T.rotation.set(0.12 + 0.02 * breath, 0, 0.02 * Math.sin(w)); T.scale.set(1 + 0.012 * breath, 1, 1 + 0.03 * breath); T.updateMatrix(); neck.rotation.set(-0.04 + 0.03 * breath + 0.06 * lag, 0, -0.1 + 0.05 * Math.sin(w - 0.6));
        tie.rotation.set(0.02 + 0.05 * Math.max(0, lag), 0, -0.1 + 0.08 * Math.sin(w - 0.9)); flap(t, 0.12 + 0.88 * s);
        legs.forEach(K => { const hip = V(K.s * 0.082, -0.02, 0.05).applyMatrix4(T.matrix), b = bend(hip, V(K.s * 0.09 + 0.1, -0.4 - K.s * 0.03, 0.2 + 0.03 * Math.sin(w + K.s) * s), L.thigh, L.shin, V(-0.2, 0.5, 1)); aim(K.thigh, hip, b.mid); aim(K.shin, b.mid, b.end); K.foot.position.copy(b.end); K.foot.rotation.set(0.45 + 0.12 * lag, K.s * 0.18, 0); });
        arms.forEach(A => { const sh = V(A.s * 0.172, H * 0.8, 0).applyMatrix4(T.matrix), b = bend(sh, V(A.s * 0.035, 0.24 - A.s * 0.045, 0.185 + 0.008 * breath), L.upper, L.fore, V(A.s, -0.3, -0.5)); aim(A.upper, sh, b.mid); aim(A.fore, b.mid, b.end); A.hand.position.copy(b.end); A.hand.quaternion.copy(A.fore.quaternion); }); // 両手は、赤ちゃんのように胸の上でまるめる
        U.time.value = t; inner.getWorldQuaternion(q).invert(); U.down.value.set(0, -1, 0).applyQuaternion(q); U.wind.value.set(0.08 * s, 0.05 * lag, -0.12 * s).applyQuaternion(q);
      },
    };  }
  // ───────── 虹色の極太光線：口もとは細く、先で一気に太くなる筒。色の帯は、どの向きから見ても7色そろうよう、見る向きに合わせて並べる ─────────
  function beam(THREE) {
    const g = new THREE.Group(), U = { o: { value: new THREE.Vector3() }, side: { value: 1 }, len: { value: 1 }, pow: { value: 0 }, time: { value: 0 } }, WIDE = 1.85, HIGH = 1.75, gq = new THREE.Quaternion(); g.visible = false; /* g を回すと、光線ごと向きを変えられる（ボス戦の合体カットイン：空の柱へ斜めに撃つ） */
    const RAINBOW = 'vec3 hue(float h) { return clamp(abs(mod(h * 6. + vec3(0., 4., 2.), 6.) - 3.) - 1., 0., 1.); }\n', geo = new THREE.CylinderGeometry(1, 1, 1, 48, 70, true);
    const tube = (halo, extra) => { const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: U, side: THREE.DoubleSide, ...extra,
      vertexShader: `uniform vec3 o; uniform float side, len, pow, time; varying vec3 vN, vP, vA; varying float vD;
        void main() { float d = len * pow_(position.y + .5), k = smoothstep(0., 6.5, d), r = mix(.17, ${WIDE.toFixed(2)}, k) * pow * (1. + .05 * sin(d * 1.7 - time * 42.) + .03 * sin(d * 4.3 - time * 71.)) * ${halo ? '1.32' : '1.'}; vD = d;
          vec3 p = vec3(o.x + side * d, mix(o.y, ${HIGH.toFixed(2)}, k) + position.x * r, o.z + position.z * r); vec4 mv = viewMatrix * modelMatrix * vec4(p, 1.); vP = mv.xyz; vN = (viewMatrix * modelMatrix * vec4(0., position.x, position.z, 0.)).xyz; vA = (viewMatrix * modelMatrix * vec4(side, 0., 0., 0.)).xyz; gl_Position = projectionMatrix * mv; }`.replace('void main', 'float pow_(float x) { return x * sqrt(x) * (.6 + .4 * x); }\n        void main'),
      fragmentShader: RAINBOW + `uniform float time; varying vec3 vN, vP, vA; varying float vD;
        void main() { vec3 e = normalize(vP), n = normalize(vN), w = normalize(cross(normalize(vA), e) + vec3(1e-4)); float f = abs(dot(n, e)), q = clamp(dot(n, w), -1., 1.);
          float x = clamp(q * .5 + .5 + .025 * sin(vD * 1.3 - time * 34.), 0., .999) * 7., b = floor(x), edge = smoothstep(.1, .0, min(fract(x), 1. - fract(x)));
          ${halo ? 'gl_FragColor = vec4(mix(hue(x / 8.4), vec3(1.), .25), .5 * f * f);' : 'float s = smoothstep(.72, 1., sin(vD * (.7 + .13 * b) - time * (38. + 5. * b) + b * 2.4)); vec3 c = mix(hue(b / 8.4), vec3(1.), .1); gl_FragColor = vec4(mix(c, vec3(1.), clamp(.55 * s + .5 * edge + exp(-vD * .75), 0., 1.)), 1.);'}
          #include <colorspace_fragment>
        }` })); m.frustumCulled = false; g.add(m); return m; };
    const tubes = [tube(false, {}), tube(true, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide })];
    const flare = () => { const u = { time: U.time, a: { value: 1 } }, m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 q; void main() { q = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: RAINBOW + 'uniform float time, a; varying vec2 q; void main() { float r = length(q), t = atan(q.y, q.x), ray = .55 + .45 * sin(t * 9. + time * 13.) * sin(t * 5. - time * 9.), k = pow(max(0., 1. - r), 2.) * (.5 + ray) + 1.4 * smoothstep(.38, .0, r); gl_FragColor = vec4(mix(hue(r * 1.3 - time * 1.4), vec3(1.), smoothstep(.55, .1, r)), k * a);\n#include <colorspace_fragment>\n}' })); m.frustumCulled = false; m.renderOrder = 2; g.add(m); return m; }, near = flare(), far = flare();
    const rings = Array.from({ length: 5 }, (_, i) => { const m = new THREE.Mesh(new THREE.TorusGeometry(1, 0.035, 8, 56), new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL(i / 5, 1, 0.75), transparent: true, opacity: 0.85, depthWrite: false })); m.rotation.y = Math.PI / 2; g.add(m); return m; });
    return { group: g, HIGH, hide() { g.visible = false; },
      // from＝口、s＝向き、len＝届いている長さ、power＝太さ 0〜1、open＝先が何にも当たっていない、charge＝撃つ前に口の中へ集まる光 0〜1
      set(dt, cam, from, s, len, power, open, charge = 0) { const fire = power > 0.005, lit = Math.max(power, 0.55 * charge); g.visible = lit > 0.005; if (!g.visible) return; tubes.forEach(m => { m.visible = fire; }); U.time.value = (U.time.value + dt) % 100; U.o.value.copy(from); U.side.value = s; U.len.value = Math.max(0.3, len); U.pow.value = power; const T = U.time.value;
        near.position.copy(from); near.scale.setScalar(1.15 * lit * (1 + 0.12 * Math.sin(T * 50))); far.visible = fire && !open; far.position.set(from.x + s * (len - 0.4), HIGH, from.z); far.scale.setScalar(4.6 * power * (1 + 0.1 * Math.sin(T * 43))); g.getWorldQuaternion(gq).invert().multiply(cam.quaternion); near.quaternion.copy(gq); far.quaternion.copy(gq);
        rings.forEach((m, i) => { const L = Math.min(len, 40), d = (T * 34 + i * L / 5) % L, k = Math.min(1, d / 6.5), e = k * k * (3 - 2 * k); m.visible = fire && d > 1 && len > 4; m.position.set(from.x + s * d, from.y + (HIGH - from.y) * e, from.z); m.scale.setScalar((0.17 + (WIDE - 0.17) * e) * power * 1.22); }); } };
  }
  window.KagoCat = { create, sleeper, beam };
})();
