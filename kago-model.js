/* 手荷物カート爆走コンビの3Dモデル（画像も外部モデルも使わず、全部この中で組み立てる）

   使い方：
     const duo = KagoModel.create(THREE);
     scene.add(duo.root);
     毎フレーム  duo.update(dt);          // dt は秒
   動かす値：
     duo.speed = 0〜1.5   0=立ち止まり  1=爆走
     duo.steer = -1〜1    左右に曲がるときの傾き（+1 で +X 側へ）
     duo.smash()          柱にぶつかった瞬間に呼ぶ（ガツンと揺れて、座る子が浮く）
     duo.setHead('pusher' か 'rider', 物体)   仮の頭を本番の頭に差し替える（原点=頭の中心、前=+Z、半径 約0.25）
   向きと大きさ：前は +Z、地面は y=0、高さは約1.7。カートの先頭は z = duo.frontZ
   ダブルクリックで開いた HTML からも読めるよう、module ではなく普通の script にしてある */
(function () {
  'use strict';

  const DEFAULTS = {
    skin: 0xffcfa3, line: 0x3a2430,
    // 押す子：ボーダーのニット＋茶チェックの上着＋カーキのコーデュロイ
    pusher: { hair: 0x8c3f26, brow: '#5f2a1a', iris: '#7a5a2c', jaw: 1.05, top: 'border', jacket: 'brownCheck', pants: 'corduroy', open: 0.5, collar: 0x7a2436, edge: 0x5e4029, shoe: 0x7a5030 },
    // 乗る子：ベージュのチェックシャツ＋紺のジップアップ＋濃いジーンズ
    rider: { hair: 0x2b2422, brow: '#1d1716', iris: '#3d271b', jaw: 0.95, gums: true, glasses: 0x2a2226, scar: true, top: 'beigeCheck', jacket: 'navy', pants: 'denim', open: 0.85, collar: 0xf1e6cf, edge: 0xc4ccd4, shoe: 0xe9e6df },
    cart: { frame: 0xcfd8e0, plate: 0x8b98a5, grip: 0xe8382f, wheel: 0x2b2f38, trunk: 0x9c5a30, strap: 0x5b3320, metal: 0xe3b94f },
  };

  function create(THREE, options = {}) {
    const C = {
      ...DEFAULTS, ...options,
      pusher: { ...DEFAULTS.pusher, ...options.pusher },
      rider: { ...DEFAULTS.rider, ...options.rider },
      cart: { ...DEFAULTS.cart, ...options.cart },
    };
    const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
    const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.min(b, Math.max(a, x));

    // ───────── 材質：アニメ調の3段影＋黒ふち ─────────
    const ramp = new THREE.DataTexture(new Uint8Array([135, 205, 255]), 3, 1, THREE.RedFormat);
    ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
    const toon = (color, extra) => new THREE.MeshToonMaterial({ color, gradientMap: ramp, ...extra });
    const lineMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, uniforms: { w: { value: 0.0085 }, c: { value: new THREE.Color(C.line) } },
      vertexShader: 'uniform float w; void main(){ vec4 p = modelViewMatrix * vec4(position,1.); p.xyz += normalize(normalMatrix * normal) * w; gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform vec3 c; void main(){ gl_FragColor = vec4(c,1.);\n#include <colorspace_fragment>\n}',
    });
    const mesh = (geo, mat, parent, line = true) => {
      const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = false;
      if (line) m.add(new THREE.Mesh(geo, lineMat));
      if (parent) parent.add(m);
      return m;
    };
    const ball = (r, mat, parent, sx = 1, sy = 1, sz = 1) => { const m = mesh(new THREE.SphereGeometry(r, 24, 18), mat, parent); m.scale.set(sx, sy, sz); return m; };
    const lathe = (pts, mat, parent) => mesh(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), 28), mat, parent);
    const skin = toon(C.skin);

    const both = f => { f(-1); f(1); };

    // ───────── 服の生地：小さな柄をくり返して貼る ─────────
    const cloth = (tile, draw) => { // tile：柄1つ分の大きさ
      const c = document.createElement('canvas'); c.width = c.height = 128; draw(c.getContext('2d'));
      const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = 8;
      const m = toon(0xffffff, { map }); m.userData.tile = tile; return m;
    };
    const fill = (g, color, x = 0, y = 0, w = 128, h = 128) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
    const check = (base, lines) => g => { fill(g, base); lines.forEach(([p, w, c]) => { fill(g, c, p, 0, w, 128); fill(g, c, 0, p, 128, w); }); };
    const CLOTH = {
      beigeCheck: cloth(0.075, check('#f8f0df', [[10, 44, 'rgba(190,140,85,.55)'], [84, 14, 'rgba(110,72,45,.75)']])),
      brownCheck: cloth(0.15, check('#b58a5c', [[8, 52, 'rgba(92,56,30,.5)'], [82, 10, 'rgba(240,220,180,.7)'], [108, 7, 'rgba(70,40,24,.55)']])),
      border: cloth(0.13, g => { fill(g, '#7a2436'); fill(g, '#9b9a9c', 0, 0, 128, 46); fill(g, '#e2d8c8', 0, 46, 128, 9); fill(g, '#e2d8c8', 0, 119, 128, 9); }),
      corduroy: cloth(0.075, g => { fill(g, '#8a7448'); for (let x = 0; x < 128; x += 32) fill(g, '#6b5834', x, 0, 11, 128); }),
      denim: cloth(0.06, g => { fill(g, '#3a5079'); for (let i = 0; i < 128; i += 16) fill(g, 'rgba(120,150,200,.16)', i, 0, 5, 128); }),
      navy: cloth(0.1, g => fill(g, '#1a2342')),
    };
    // 柄の大きさがどの部品でもそろうように、貼り方を直す
    const fit = (m, r) => { const g = m.geometry, uv = g.attributes.uv, p = g.attributes.position, k = m.material.userData.tile, n = Math.max(1, Math.round(Math.PI * 2 * r / k)); for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * n, p.getY(i) / k); return m; };

    // ───────── 頭：体はマンガ調のまま、顔だけやたらリアル。真顔 ─────────
    const smooth = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
    const curve = pts => x => { // なめらかな折れ線（x は大きい順）
      let i = 0; while (i < pts.length - 2 && x < pts[i + 1][0]) i++;
      const m = k => { const p = pts[Math.max(0, k - 1)], q = pts[Math.min(pts.length - 1, k + 1)]; return (q[1] - p[1]) / (q[0] - p[0]); };
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], h = x1 - x0, u = clamp((x - x0) / h, 0, 1), u2 = u * u, u3 = u2 * u;
      return y0 * (2 * u3 - 3 * u2 + 1) + m(i) * h * (u3 - 2 * u2 + u) + y1 * (3 * u2 - 2 * u3) + m(i + 1) * h * (u3 - u2);
    };
    const HEAD_H = 0.28;
    const wide = curve([[1, 1.2], [0.9, 1.2], [0.7, 1.17], [0.5, 1.11], [0.3, 1.05], [0, 0.965], [-0.2, 0.93], [-0.4, 0.9], [-0.55, 0.97], [-0.7, 0.97], [-0.82, 0.94], [-0.92, 0.88], [-1, 0.84]]);
    const front = curve([[1, 1.35], [0.9, 1.33], [0.7, 1.2], [0.5, 1.11], [0.3, 1.045], [0.1, 0.99], [-0.05, 0.95], [-0.2, 0.96], [-0.4, 1.02], [-0.6, 1.15], [-0.75, 1.39], [-0.87, 1.84], [-0.95, 2.45], [-1, 2.9]]);
    const rear = curve([[1, 1.25], [0.9, 1.25], [0.7, 1.18], [0.5, 1.1], [0.3, 1.04], [0.1, 0.98], [-0.1, 0.9], [-0.3, 0.76], [-0.5, 0.56], [-0.7, 0.3], [-0.85, 0.06], [-1, 0]]);
    const bump = (x, y, x0, y0, sx, sy) => Math.exp(-(((x - x0) / sx) ** 2 + ((y - y0) / sy) ** 2) / 2);
    const relief = (ax, y, gums) => { // 顔の彫り（ax は中心からの横の距離、前へ出る量を返す）。gums：1=歯をむき出し 2=絶叫 3=寝顔 4=にかっと笑う（歯は立体で別に付ける）
      const cry = gums === 2, nap = gums === 3, my = nap ? y - ax * ax * 5 : y /* 寝顔は口の両はしが上がる */, by = cry || nap ? 0.05 + (0.06 - ax) * 0.45 : 0.037; // 絶叫のときは、まゆがハの字
      const k = clamp((0.025 - y) / 0.115, 0, 1), nose = (0.021 + 0.035 * Math.pow(k, 1.1)) * Math.exp(-((ax / (0.0135 + 0.0115 * k)) ** 2) / 2) * smooth(-0.115, -0.084, y) * (1 - smooth(0.012, 0.055, y));
      const fold = 0.034 + (gums === 4 ? 0.02 : 0) + (-0.093 - y) * 0.36, foldOn = smooth(-0.168, -0.145, y) * (1 - smooth(-0.098, -0.082, y)); // ほうれい線
      return nose + 0.006 * bump(ax, y, 0, -0.03, 0.011, 0.016) + 0.022 * bump(ax, y, 0.022, -0.09, 0.0088, 0.009) // わし鼻と小鼻
        + (nap ? 0.017 * bump(ax, y, 0, -0.082, 0.017, 0.016) + 0.014 * bump(ax, y, 0.026, -0.09, 0.012, 0.011) + 0.012 * bump(ax, y, 0.064, 0.002, 0.024, 0.014) : 0) // 寝顔：大きな団子鼻と、閉じたまぶたのふくらみ
        + (nap ? 0.015 : 0.026) * bump(ax, y, 0.06, by, 0.04, 0.0115) + 0.013 * bump(ax, y, 0, 0.034, 0.02, 0.014) - 0.006 * bump(ax, y, 0.0095, 0.036, 0.003, 0.013) // 張り出したまゆの骨と、みけんの縦じわ
        - 0.037 * bump(ax, y, 0.06, 0.001, 0.031, 0.018) + (cry ? 0.036 * bump(ax, y, 0.066, 0, 0.022, 0.018) : 0.016 * bump(ax, y, 0.066, -0.002, 0.02, 0.0095)) // 落ちくぼんだ目
        + 0.006 * bump(ax, y, 0.062, -0.024, 0.021, 0.005) - 0.005 * bump(ax, y, 0.062, -0.036, 0.024, 0.0045) // 目の下のたるみ
        + 0.023 * bump(ax, y, 0.12, -0.046, 0.029, 0.018) - 0.029 * bump(ax, y, 0.103, -0.122, 0.026, 0.034) // 高いほお骨と、そげたほお
        + foldOn * (0.0055 * Math.exp(-(((ax - fold - 0.013) / 0.009) ** 2) / 2) - 0.0075 * Math.exp(-(((ax - fold) / 0.0042) ** 2) / 2))
        + (cry ? (r => 0.012 * Math.exp(-(((r - 1.14) / 0.13) ** 2) / 2) - 0.05 * (1 - smooth(0.72, 1, r)))(Math.hypot(ax / 0.048, (y + 0.172) / 0.045)) // 大口
          : gums === 4 ? 0.006 * bump(ax, y, 0.076, -0.118, 0.02, 0.015) // gums 4＝にやけた口：口は絵のほうで穴をあける（凹凸で作ると、ふちが網目のギザギザになる）。ほおだけ持ち上げる
          : gums && !nap ? (r => 0.0085 * Math.exp(-(((r - 1.14) / 0.13) ** 2) / 2) + 0.002 * Math.exp(-(r ** 4)))(Math.hypot(ax / 0.054, (y + 0.156) / 0.0325)) // めくれたくちびると歯の列
          : 0.005 * bump(ax, my, 0, -0.142, 0.03, 0.0055) + 0.0075 * bump(ax, my, 0, -0.163, 0.026, 0.007) - 0.007 * bump(ax, my, 0, -0.1525, 0.038, 0.0026)) // 薄いくちびる
        + 0.007 * bump(ax, y, 0, -0.15, 0.048, 0.03) - 0.013 * bump(ax, y, 0, -0.188, 0.036, 0.009) + 0.021 * bump(ax, y, 0.012, -0.228, 0.026, 0.02) - 0.007 * bump(ax, y, 0, -0.232, 0.0045, 0.014) // 割れたあご
        - 0.0032 * (bump(ax, y, 0, 0.078 + ax * 0.05, 0.055, 0.0028) + bump(ax, y, 0, 0.097 + ax * 0.04, 0.06, 0.0028) + bump(ax, y, 0, 0.117 + ax * 0.03, 0.05, 0.0028)); // ひたいのしわ
    };
    // 頭の表面。grow(前向き度, x, y, z, 角度) で外へふくらませると、髪の形にも使える
    function skullGeo(jaw, cols, rows, grow, gums) {
      const pos = [], uv = [], idx = [];
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
        const th = j / rows * Math.PI, v = Math.cos(th), sn = Math.sin(th), q = (i / cols * 2 - 1), ph = Math.PI * (0.72 * q + 0.28 * q * q * q), cs = Math.cos(ph), si = Math.sin(ph); // 前の方を細かく分ける
        const w = 0.197 * sn * wide(v) * lerp(1, jaw, smooth(0, -0.6, v)), fz = 0.215 * sn * front(v), bz = 0.245 * sn * rear(v);
        const x = w * si; let y = HEAD_H * v, z = (fz - bz) / 2 + (fz + bz) / 2 * (cs + 0.25 * si * si * cs);
        z += relief(Math.abs(x), y, gums) * smooth(0, 0.35, cs);
        y += 0.085 * smooth(-0.35, -1, v) * smooth(0.17, 0, z); // えらからあごへの線
        const p = V(x, y, z); if (grow) p.addScaledVector(V(x / 0.04, y / 0.0784, z / 0.055).normalize(), grow(cs, x, y, z, ph));
        pos.push(p.x, p.y, p.z); uv.push(cs > 0 ? x / 0.44 + 0.5 : (si > 0 ? 0.985 : 0.015), y / 0.6 + 0.5);
        if (i < cols && j < rows) { const n = j * (cols + 1) + i; idx.push(n, n + cols + 1, n + 1, n + 1, n + cols + 1, n + cols + 2); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
    }
    const SKIN = '#dda681';
    const STARS = [[-184, -96], [-122, -118], [-50, -80], [14, 2], [58, 94], [164, 134], [204, 50]]; // 北斗七星の傷の、7つの星（単位は mm × 0.68。ひたいの端から、ほおへ）
    function faceTexture(o) { // 単位は mm。中心が両目のあいだ、y は下向き
      const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 1396; const c = cv.getContext('2d'); c.lineCap = c.lineJoin = 'round';
      c.fillStyle = o.skin || SKIN; c.fillRect(0, 0, 1024, 1396); c.setTransform(2.327, 0, 0, 2.327, 512, 698);
      let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const blob = (x, y, rx, ry, rgb, a) => { c.save(); c.translate(x, y); c.scale(rx, ry); const g = c.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(0.5, `rgba(${rgb},${a * 0.5})`); g.addColorStop(1, `rgba(${rgb},0)`); c.fillStyle = g; c.fillRect(-1, -1, 2, 2); c.restore(); };
      const stroke = (w, color, x0, y0, cx, cy, x1, y1) => { c.lineWidth = w; c.strokeStyle = color; c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(cx, cy, x1, y1); c.stroke(); };
      const each = f => [-1, 1].forEach(s => { c.save(); c.scale(s, 1); f(s); c.restore(); });
      for (let i = 0; i < 5200; i++) { const d = rnd() < 0.6; c.fillStyle = d ? 'rgba(150,80,55,.07)' : 'rgba(255,225,200,.08)'; const r = 0.4 + rnd() * 0.9; c.beginPath(); c.arc(rnd() * 400 - 200, rnd() * 560 - 280, r, 0, 7); c.fill(); } // 肌のきめ
      blob(0, 78, 26, 24, '190,80,60', 0.22);
      each(() => {
        blob(98, 45, 52, 36, '195,85,65', 0.2); blob(108, 126, 42, 62, '70,32,28', 0.46); blob(118, 40, 34, 13, '255,214,180', 0.4); blob(60, -46, 40, 8, '255,214,180', 0.32); // ほおの赤みと影
        blob(58, -4, 52, 32, '62,26,26', 0.62); blob(25, 2, 15, 30, '62,26,26', 0.5); blob(66, 20, 34, 14, '84,38,46', 0.46); // 目もとの影
        blob(22, 58, 11, 40, '80,36,30', 0.42); blob(11.5, 97, 8, 4.6, '40,14,12', 0.95); blob(29, 90, 7, 11, '110,50,40', 0.4); // 鼻
        for (let i = 0; i < 5; i++) stroke(7 - i * 1.4, 'rgba(84,36,30,.13)', ...(o.grin ? [33, 92, 62, 98, 75, 136] : [35, 93, 47, 112, 52, 146])); [-7, 0, 7].forEach(d => stroke(1, 'rgba(84,36,30,.42)', 95, -3 + d * 0.5, 106, -3 + d, 117, -5 + d * 1.9)); stroke(1.1, 'rgba(105,52,42,.35)', 40, 24, 58, 34, 82, 24); stroke(2.2, 'rgba(74,30,26,.6)', 8, -48, 11, -34, 7, -20); // ほうれい線・目の下・みけん
      });
      [-78, -97, -117].forEach((y, i) => { stroke(3.4, 'rgba(84,38,30,.16)', -62 + i * 5, y - 2, 0, y + 3, 62 - i * 5, y - 2); stroke(1.2, 'rgba(84,38,30,.42)', -58 + i * 5, y - 2, 0, y + 3, 58 - i * 5, y - 2); });
      if (o.skin) { c.globalCompositeOperation = 'saturation'; c.fillStyle = 'rgba(128,128,128,.75)'; c.fillRect(-230, -310, 460, 620); c.globalCompositeOperation = 'source-over'; }
      if (o.marks) { c.strokeStyle = '#a9adb8'; c.lineWidth = 3; for (let r = 0; r < 9; r++) for (let i = -5; i <= 5; i++) { const x = (i + (r % 2) * 0.5) * 34, y = -262 + r * 30; if (Math.abs(x) > 172 || Math.hypot(x / 142, (y - 40) / 178) < 1) continue; c.beginPath(); c.arc(x, y, 6.5, 0.3, Math.PI - 0.3); c.stroke(); } } // 体と同じ羽の模様
      let bare; if (o.gums === 3) { // 安らかな寝顔：ハの字の薄いまゆ、閉じた目、ゆるんだ口からのぞく歯
        each(() => {
          c.save(); c.translate(66, 0); blob(0, -2, 34, 20, '232,176,138', 0.75); blob(0, -9, 24, 8, '255,220,190', 0.55);
          stroke(2.4, 'rgba(84,38,30,.85)', -27, -6, -2, -26, 34, 6); stroke(4, '#2a1712', -21, 3, 0, 17, 25, 8); for (let i = 0; i < 7; i++) { const u = i / 6, x = -14 + u * 36, y = 7 + 3 * Math.sin(u * 3); stroke(1.1, '#2a1712', x, y, x + 1.5, y + 3, x + 3 + u * 2, y + 6); } // 閉じたまぶたと、まつげ
          stroke(1.4, 'rgba(100,50,42,.55)', -18, 21, 2, 31, 25, 19);
          for (let i = 0; i < 300; i++) { const u = rnd(), v = rnd() - 0.5, x = -37 + u * 78, y = -58 + 36 * u ** 1.35 - 9 * Math.sin(u * 3.1) + v * 7 * (1 - u * 0.5); c.globalAlpha = 0.45 + rnd() * 0.4; stroke(0.95, o.brow, x, y, x + 5, y + 0.5, x + 9, y + 4.5); } c.globalAlpha = 1; c.restore();
          stroke(6, 'rgba(84,36,30,.2)', 33, 84, 62, 90, 65, 140); stroke(2.4, 'rgba(84,36,30,.75)', 33, 84, 62, 90, 65, 140); blob(86, 62, 34, 24, '226,110,84', 0.32); // ほうれい線と、ほおの赤み
        });
        blob(0, 172, 46, 13, '206,110,96', 0.6); blob(0, 146, 40, 9, '190,100,86', 0.4); stroke(4.2, '#4a1d1a', -52, 141, 0, 180, 52, 141); each(() => stroke(2.4, 'rgba(84,36,30,.8)', 49, 136, 55, 139, 56, 146));
        c.lineWidth = 2; c.strokeStyle = 'rgba(74,29,26,.95)'; c.fillStyle = '#fbf3dc'; c.beginPath(); c.moveTo(-17, 158.5); c.quadraticCurveTo(-3, 162, 10, 159.5); c.quadraticCurveTo(4, 174, -4, 186); c.quadraticCurveTo(-12, 175, -17, 158.5); c.fill(); c.stroke(); c.beginPath(); c.moveTo(21, 157.5); c.lineTo(22, 173); c.quadraticCurveTo(23, 178, 29, 177.5); c.lineTo(37, 176); c.quadraticCurveTo(43, 175, 42.5, 169); c.lineTo(41.5, 148.5); c.closePath(); c.fill(); c.stroke(); // とがった前歯と、丸い歯
      } else if (o.gums === 2) { // 死にたくない顔：ひんむいた目、ハの字のまゆ、のどまで見える口
        [0, 1, 2, 3].forEach(i => { const y = -88 - i * 15; stroke(4, 'rgba(50,30,36,.2)', -56, y + 20, 0, y - 24, 56, y + 20); stroke(1.8, 'rgba(50,30,36,.6)', -52, y + 19, 0, y - 24, 52, y + 19); }); // 困りじわ
        each(() => {
          c.save(); c.translate(70, 0); c.scale(1.28, 1.28); blob(0, 0, 44, 38, '60,28,36', 0.5);
          const eye = () => { c.beginPath(); c.moveTo(-29, 2); c.bezierCurveTo(-24, -34, 14, -32, 30, 6); c.bezierCurveTo(20, 28, -20, 28, -29, 2); c.closePath(); };
          c.fillStyle = '#fbf3ec'; eye(); c.fill(); c.save(); eye(); c.clip();
          for (let i = 0; i < 34; i++) { let a = rnd() * 7, r = 33; c.strokeStyle = 'rgba(200,24,30,.75)'; c.lineWidth = 0.5 + rnd() * 0.8; c.beginPath(); c.moveTo(Math.cos(a) * r, Math.sin(a) * r); while (r > 12 + rnd() * 9) { r -= 3; a += rnd() * 0.5 - 0.25; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.stroke(); } // 血走り
          blob(0, 26, 34, 12, '225,60,60', 0.8); c.restore();
          c.fillStyle = o.iris; c.beginPath(); c.arc(-3, -3, 7.2, 0, 7); c.fill(); c.fillStyle = '#090405'; c.beginPath(); c.arc(-3, -3, 4, 0, 7); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(-5.4, -5.6, 1.9, 0, 7); c.fill(); // 点になった瞳
          c.lineWidth = 3; c.strokeStyle = '#22120f'; eye(); c.stroke(); stroke(1.6, 'rgba(60,28,36,.8)', -30, -8, 0, -46, 33, -4); stroke(2, 'rgba(60,28,36,.6)', -27, 16, 0, 42, 28, 18); stroke(1.5, 'rgba(60,28,36,.5)', -22, 26, 2, 48, 26, 27);
          for (let i = 0; i < 460; i++) { const u = rnd(), v = rnd() - 0.5, x = -42 + u * 80, y = -66 + u * 36 + v * 17 * (1 - u * 0.5); c.globalAlpha = 0.6 + rnd() * 0.4; stroke(1, o.brow, x, y, x + 4, y - 1, x + 9 + rnd() * 4, y + 3.5); } c.globalAlpha = 1; // まゆ毛
          c.restore();
        });
        const hole = (k = 1) => { c.beginPath(); c.ellipse(0, 172, 48 * k, 45 * k, 0, 0, 7); };
        blob(0, 172, 82, 76, '60,28,36', 0.5); c.lineWidth = 13; c.strokeStyle = '#a8606a'; hole(1.06); c.stroke(); c.lineWidth = 3.5; c.strokeStyle = 'rgba(240,170,170,.6)'; hole(1.1); c.stroke();
        c.save(); hole(); c.clip(); c.fillStyle = '#34070f'; c.fillRect(-60, 120, 120, 110); blob(0, 168, 26, 24, '0,0,0', 0.85);
        c.fillStyle = '#c4505e'; c.beginPath(); c.ellipse(0, 122, 52, 19, 0, 0, 7); c.fill(); c.beginPath(); c.ellipse(0, 226, 52, 20, 0, 0, 7); c.fill(); // 歯茎
        c.fillStyle = '#d9707c'; c.beginPath(); c.ellipse(0, 204, 27, 19, 0, 0, 7); c.fill(); stroke(1.6, 'rgba(120,30,44,.7)', 0, 190, 1, 200, 0, 214); // 舌
        c.fillStyle = '#d2606e'; c.beginPath(); c.ellipse(0, 156, 4.5, 10, 0, 0, 7); c.fill(); // のどちんこ
        c.fillStyle = '#f6ecd0'; c.strokeStyle = 'rgba(92,42,34,.6)'; c.lineWidth = 0.7; // 下の歯（上は、でかい前歯だけ）：口の丸みに沿ってきれいに並ぶ、短くそろった歯。dir＝伸びる向き、R＝並びの深さ、h＝長さ
        [[-1, 37.5, 5.5]].forEach(([dir, R, h]) => { const base = x => 172 - dir * R * Math.sqrt(1 - (x / 47) ** 2); if (dir < 0) { const t = c.fillStyle; c.fillStyle = '#c4505e'; c.beginPath(); c.moveTo(-46, 230); for (let x = -46; x <= 46; x += 2) c.lineTo(x, base(x) - 1.5); c.lineTo(46, 230); c.fill(); c.fillStyle = t; } /* 下の歯茎：舌の手前にかぶせる */ for (let i = -4; i <= 4; i++) { const a = i * 8 - 3.9, b = a + 7.8, q = dir * h * (1 - 0.06 * Math.abs(i)); c.beginPath(); c.moveTo(a, base(a)); c.lineTo(a, base(a) + q * 0.6); c.quadraticCurveTo(a, base(a) + q, a + 2.4, base(a + 2.4) + q); c.lineTo(b - 2.4, base(b - 2.4) + q); c.quadraticCurveTo(b, base(b) + q, b, base(b) + q * 0.6); c.lineTo(b, base(b)); c.closePath(); c.fill(); c.stroke(); } });
        c.restore(); c.lineWidth = 1.8; c.strokeStyle = '#4a1d1a'; hole(); c.stroke();
      } else {
      const browHair = () => { for (let i = 0; i < 420; i++) { const u = rnd(), v = rnd() - 0.5, x = -39 + u * 78, y = -19 - Math.sin(u * 2) * 11.5 + v * 15 * (1 - u * 0.66), l = 7 + rnd() * 5; c.globalAlpha = 0.55 + rnd() * 0.45; stroke(0.85, o.brow, x, y, x + l * 0.5, y - 2.6 * (1 - u) - 0.6, x + l, y - 2.2 + u * 3.6); } c.globalAlpha = 1; }; // まゆ毛
      each(s => { // 目：まっすぐ前を見すえる
        c.save(); c.translate(66, 0); const open = () => { c.beginPath(); c.moveTo(-22, 5); c.quadraticCurveTo(-7, -10, 9, -8.5); c.quadraticCurveTo(18, -7, 24, -2); c.quadraticCurveTo(12, 9, -4, 9); c.quadraticCurveTo(-15, 9, -22, 5); c.closePath(); };
        open(); c.save(); c.clip(); c.fillStyle = '#e8ded6'; c.fillRect(-30, -20, 60, 40); blob(-22, 4, 7, 6, '205,95,85', 0.85); blob(25, 0, 13, 13, '120,80,75', 0.45);
        c.save(); c.translate(0, o.gaze || 0); /* gaze：黒目を上へ寄せる（上目づかい） */ const g = c.createRadialGradient(0, -0.5, 2, 0, -0.5, 9.6); g.addColorStop(0, '#120b08'); g.addColorStop(0.38, '#120b08'); g.addColorStop(0.46, o.iris); g.addColorStop(0.8, o.iris); g.addColorStop(1, '#140d0a'); c.fillStyle = g; c.beginPath(); c.arc(0, -0.5, 9.6, 0, 7); c.fill();
        for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2; stroke(0.35, 'rgba(235,190,130,.28)', Math.cos(a) * 4.4, Math.sin(a) * 4.4 - 0.5, Math.cos(a) * 6, Math.sin(a) * 6 - 0.5, Math.cos(a) * 8.2, Math.sin(a) * 8.2 - 0.5); }
        c.fillStyle = 'rgba(255,255,255,.92)'; c.beginPath(); c.arc(-3, -3.6 - (o.gaze || 0) * 0.5, 1.5, 0, 7); c.fill(); c.restore(); stroke(o.gaze ? 5 : 8, 'rgba(45,18,20,.38)', -24, 0, -5, -14, 27, -6); c.restore();
        stroke(2.5, '#22120f', -22, 5, -7, -10, 9, -8.7); stroke(2.9, '#22120f', 9, -8.7, 18, -7.2, 26, -1.2); stroke(0.9, 'rgba(110,50,45,.85)', -22, 5.5, -10, 10, -2, 9.4); stroke(0.9, 'rgba(110,50,45,.85)', -2, 9.4, 13, 9.4, 24, -1.5);
        stroke(1.3, 'rgba(85,38,32,.75)', -21, -3, -5, -17, 29, -9.5); for (let i = 0; i < 11; i++) { const u = i / 10, x = -8 + u * 33, y = -9.4 + Math.pow(Math.max(0, u - 0.35), 2) * 17; stroke(0.55, '#22120f', x, y, x + 1.5, y - 2, x + 2.4 + u * 2, y - 3 + u); }
        blob(2, -13, 34, 9, '40,14,16', 0.6); for (let i = 0; i < 420; i++) { const u = rnd(), v = rnd() - 0.5, x = -39 + u * 78, y = -19 - Math.sin(u * 2) * 11.5 + v * 15 * (1 - u * 0.66), l = 7 + rnd() * 5; c.globalAlpha = 0.55 + rnd() * 0.45; stroke(0.85, o.brow, x, y, x + l * 0.5, y - 2.6 * (1 - u) - 0.6, x + l, y - 2.2 + u * 3.6); } c.globalAlpha = 1; // まゆ毛
        c.restore();
      });
      bare = () => { // 真顔のまま、くちびるだけめくれて歯茎まる見え。gold＝金歯の位置（中央から数えて何本目か。負は向かって左）
        const G = !!o.grin, lips = G ? () => { c.beginPath(); c.moveTo(-62, 133); c.quadraticCurveTo(0, 159, 62, 133); c.quadraticCurveTo(0, 233, -62, 133); c.closePath(); } /* grin：横に大きく広げて、口角をぐっと上げる */ : () => { c.beginPath(); c.moveTo(-42, 159); c.quadraticCurveTo(-27, 133, 0, 134); c.quadraticCurveTo(27, 133, 42, 159); c.quadraticCurveTo(25, 179, 0, 178); c.quadraticCurveTo(-25, 179, -42, 159); c.closePath(); };
        if (G) each(() => { blob(74, 112, 20, 12, '255,200,160', 0.2); }); /* 笑いじわと、持ち上がったほお */
        c.save(); if (G) { c.lineWidth = 12; c.strokeStyle = '#9a4a48'; lips(); c.stroke(); } /* grin：くちびるは1色だけ。影もツヤもふち線も付けない */
        else { blob(0, 156, 76, 52, '70,32,28', 0.35); c.translate(0, 157); c.scale(1.28, 1.42); c.translate(0, -157); c.lineWidth = 7; c.strokeStyle = o.lip || '#a05c4e'; lips(); c.stroke(); c.lineWidth = 3; c.strokeStyle = o.lip ? 'rgba(205,140,115,.4)' : 'rgba(225,150,130,.45)'; lips(); c.stroke(); }
        if (G) { c.globalCompositeOperation = 'destination-out'; c.fillStyle = '#000'; lips(); c.fill(); c.restore(); return; } /* grin：口の中は透明に抜いて、奥に立体の歯を見せる */
        c.save(); lips(); c.clip(); c.fillStyle = '#c4505e'; c.fillRect(-50, 125, 100, 60);
        const row = (xs, root, edge, dir) => each(s => xs.slice(1).forEach((x1, i) => {
          const x0 = xs[i], w = x1 - x0, m = (x0 + x1) / 2, sag = G ? 0 : m * m * 0.0022, lift = G ? m * m * 0.0075 : 0, r = root + sag * 0.9 * dir - lift, e = edge - lift;
          blob(m, r - dir * 4, w * 0.62, 6, '226,120,122', 0.75); blob(m - w * 0.12, r - dir * 5, w * 0.2, 2.1, '255,240,238', 0.95); // 歯茎のふくらみとツヤ
          const g = c.createLinearGradient(0, r, 0, e); (o.gold && o.gold.includes(s * (i + 1) * (dir > 0 ? 1 : 10)) ? ['#a86c08', '#ffc928', '#fff0a0'] : ['#d9c08f', '#f0e6cc', '#fbf7ea']).forEach((k, n) => g.addColorStop([0, 0.35, 1][n], k)); c.fillStyle = g;
          c.beginPath(); c.moveTo(x0 + 0.35, e); c.lineTo(x0 + 0.5, r + dir * 2.6); c.quadraticCurveTo(m, r - dir * 2.6, x1 - 0.5, r + dir * 2.6); c.lineTo(x1 - 0.35, e); c.closePath(); c.fill(); c.lineWidth = 0.7; c.strokeStyle = 'rgba(92,42,34,.75)'; c.stroke();
          blob(m - w * 0.15, r + (e - r) * 0.55, w * 0.16, 3, '255,255,255', 0.9);
        }));
        { row([0, 8.6, 15.4, 22.8, 29.4, 35.4, 41], 148.6, 157, 1); row([0, 5.6, 11.6, 18.4, 25, 31.2, 37], 165.4, 157.6, -1);
        stroke(1.1, '#3a1214', -42, 157.6, 0, 157, 42, 157.6); each(() => blob(43, 158, 13, 20, '40,10,14', 0.85)); } c.restore();
        if (!G) { c.lineWidth = 1.2; c.strokeStyle = '#4a1d1a'; lips(); c.stroke(); } c.restore();
      };
      if (o.gums) { if (!o.tint) bare(); } else {
      // 口：かたく閉じる
      c.fillStyle = 'rgba(146,78,66,.7)'; c.beginPath(); c.moveTo(-39, 152.5); c.quadraticCurveTo(-16, 141, -6, 139.5); c.quadraticCurveTo(0, 142, 6, 139.5); c.quadraticCurveTo(16, 141, 39, 152.5); c.quadraticCurveTo(18, 171, 0, 171); c.quadraticCurveTo(-18, 171, -39, 152.5); c.fill();
      blob(0, 163, 22, 5, '240,170,150', 0.4); stroke(1.9, '#4a1d1a', -41, 153, -14, 151.5, 0, 153); stroke(1.9, '#4a1d1a', 0, 153, 14, 151.5, 41, 153); each(() => blob(43, 154, 7, 6, '90,40,35', 0.5)); blob(0, 184, 30, 8, '105,52,42', 0.34);
      for (let i = -9; i <= 9; i++) stroke(0.4, 'rgba(110,45,42,.4)', i * 3, 156, i * 3.1, 162, i * 2.8, 167);
      }
      }
      if (o.tint) { c.globalCompositeOperation = 'multiply'; c.fillStyle = o.tint; c.beginPath(); c.rect(-230, -310, 460, 620); [-1, 1].forEach(s => { const X = x => s * (66 + x); c.moveTo(X(-22), 5); c.quadraticCurveTo(X(-7), -10, X(9), -8.5); c.quadraticCurveTo(X(18), -7, X(24), -2); c.quadraticCurveTo(X(12), 9, X(-4), 9); c.quadraticCurveTo(X(-15), 9, X(-22), 5); c.closePath(); }); c.fill('evenodd'); c.globalCompositeOperation = 'source-over'; } // 陰影を残したまま、肌の色を重ねる
      if (o.tint) { // 重ねた色で沈んだ、骨の出っぱりの明るさと、くぼみの影を描き足す
        each(() => { blob(120, 40, 32, 11, '232,160,118', 0.42); blob(60, -44, 38, 8, '232,160,118', 0.34); blob(106, 118, 34, 52, '34,14,10', 0.42); blob(20, 92, 7, 6, '232,160,118', 0.25); }); blob(0, 40, 6, 44, '240,175,132', 0.4); blob(0, -100, 60, 26, '232,160,118', 0.18); blob(0, 226, 24, 14, '232,160,118', 0.28); if (o.gums) bare();
      }
      if (o.scar) { // 治った古い傷：北斗七星をなぞって、ひたいから反対のほおへ斜めに走る
        c.save(); c.translate(0, 0); c.scale(0.68, 0.68);
        const stars = STARS;
        const dots = [], wob = i => Math.sin(i * 0.9) * 1.6 + Math.sin(i * 0.37 + 1) * 2.2;
        stars.slice(1).forEach((b, k) => { const a = stars[k], L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L, n = Math.round(L / 2); for (let i = 0; i <= n; i++) { const u = i / n, j = wob(dots.length * 0.7); dots.push([a[0] + (b[0] - a[0]) * u + nx * j, a[1] + (b[1] - a[1]) * u + ny * j, 7]); } });
        const N = dots.length; dots.forEach((d, i) => { d[2] *= Math.min(1, 0.45 + Math.min(i, N - 1 - i) / 14); });
        const paint = (color, grow, dy = 0) => { c.fillStyle = color; dots.forEach(d => { const r = d[2] + grow; if (r > 0) { c.beginPath(); c.arc(d[0], d[1] + dy, r, 0, Math.PI * 2); c.fill(); } }); };
        paint('#c98468', 4); paint('#8d4a3e', 0); paint('#e9b196', -3.8, -1.4);
        const disc = (x, y, r, color) => { c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); };
        stars.forEach(([x, y], k) => { // 7つの星は、ふさがった銃痕
          for (let i = 0; i < 8; i++) { const a = (i + k * 0.37) / 8 * Math.PI * 2, l = 25 + (i * 5 + k * 3) % 7; stroke(3, 'rgba(150,85,65,.45)', x + Math.cos(a) * 14, y + Math.sin(a) * 14, x + Math.cos(a) * 18, y + Math.sin(a) * 18, x + Math.cos(a) * l, y + Math.sin(a) * l); }
          disc(x, y, 19, '#c98468'); disc(x, y - 1.5, 16, '#ecbca2'); disc(x, y, 11.5, '#8d4a3e'); disc(x, y + 2, 9, '#6d352f'); disc(x + 1, y + 5, 4.5, '#a05c4c');
        });
        c.restore();
      }
      const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; return map;
    }
    const realSkin = new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.62 });
    function makeHead(o) {
      const head = new THREE.Group(), inner = new THREE.Group(); inner.position.z = 0.02; head.add(inner);
      const faceMesh = mesh(skullGeo(o.jaw, 230, 300, null, o.gums), new THREE.MeshStandardMaterial({ map: faceTexture(o), roughness: 0.6, ...(o.grin ? { alphaTest: 0.5, alphaToCoverage: true } : {}) }), inner, false);
      if (o.scar) { // カットインで、傷の星がキラリと光り、赤い光の線でつながっていく（duo.strike.star）
        const p = faceMesh.geometry.attributes.position, on = (sx, sy, up) => { const x = sx * 0.00068, y = -sy * 0.00068; let z = 0.2, near = 9; for (let i = 0; i < p.count; i++) if (p.getZ(i) > 0) { const d = (p.getX(i) - x) ** 2 + (p.getY(i) - y) ** 2; if (d < near) { near = d; z = p.getZ(i); } } return V(x, y, z + up); };
        head.userData.stars = STARS.map(([x, y]) => { const k = sparkle(); k.position.copy(on(x, y, 0.03)); k.material.depthTest = false; k.renderOrder = 9; k.visible = false; inner.add(k); return k; });
        const pts = [], CUT = 8; STARS.forEach(([x, y], i) => { if (!i) { pts.push(on(x, y, 0.012)); return; } const [a, b] = STARS[i - 1]; for (let n = 1; n <= CUT; n++) pts.push(on(lerp(a, x, n / CUT), lerp(b, y, n / CUT), 0.012)); });
        const far = [0]; for (let i = 1; i < pts.length; i++) far.push(far[i - 1] + pts[i].distanceTo(pts[i - 1])); const path = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.1), SEG = 240;
        head.userData.trail = { at: STARS.map((_, i) => far[i * CUT] / far[far.length - 1]), SEG, lines: [[0.017, 0xff1208, 0.2], [0.0115, 0xff1208, 0.35], [0.0072, 0xff1a0c, 0.95], [0.0024, 0xffb09a, 1]].map(([r, color, a], i) => { const m = new THREE.Mesh(new THREE.TubeGeometry(path, SEG, r, 8), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: a, depthTest: false, depthWrite: false, fog: false })); m.renderOrder = 5 + i; m.visible = false; inner.add(m); return { m, a }; }) }; // 外側のにじみ、赤い線、白っぽい芯
      }
      // 髪：同じ頭の形を、生えぎわから上だけふくらませる
      const hairline = (cs, x, y, z, ph) => { const rag = Math.sin(ph * 37) * 0.006 + Math.sin(ph * 83 + 1) * 0.004, side = smooth(0.13, 0.02, z), back = smooth(-0.02, -0.12, z), edge = lerp(lerp(0.158 - Math.abs(x) * 0.18, 0.005, side), -0.14, back) + rag; return smooth(edge - 0.007, edge + 0.013, y); };
      const strands = (ph, y) => Math.sin(ph * 61 + y * 30) * 0.0022 + Math.sin(ph * 113 - y * 50) * 0.0015;
      mesh(skullGeo(o.jaw, 260, 120, (cs, x, y, z, ph) => { const m = hairline(cs, x, y, z, ph); return o.slick ? lerp(-0.012 - (o.grin && z > 0 ? 0.035 * (1 - smooth(0.8, 1.5, Math.hypot(x / 0.075, (y + 0.16) / 0.04))) : 0) /* 笑った口の奥に、下地が出ないように引っこめる */, 0.003, m * smooth(0.16, 0.2, y + smooth(0.12, 0, z))) : lerp(-0.012, 0.016 + 0.02 * smooth(0.08, 0.26, y) + strands(ph, y), m); /* slick：編み込みの下地だけなので、うすく */ }), new THREE.MeshStandardMaterial({ color: o.hair, roughness: 0.55 }), inner, false);
      both(s => { // 耳
        const ear = new THREE.Group(); ear.position.set(s * 0.196, -0.03, -0.015); ear.rotation.set(-0.12, s * 0.35, 0); inner.add(ear);
        const a = mesh(new THREE.SphereGeometry(0.036, 20, 16), (o.flesh || realSkin), ear, false); a.scale.set(0.28, 1.22, 0.75); const r = mesh(new THREE.TorusGeometry(0.03, 0.0065, 10, 30, Math.PI * 1.5), (o.flesh || realSkin), ear, false); r.scale.set(0.75, 1.3, 1); r.rotation.set(0, Math.PI / 2, 0); r.position.x = s * 0.008; const l = mesh(new THREE.SphereGeometry(0.013, 12, 10), (o.flesh || realSkin), ear, false); l.scale.x = 0.6; l.position.set(s * 0.004, -0.04, 0.006);
      });
      if (o.glasses !== undefined) { // 丸眼鏡
        const rim = toon(o.glasses), lens = shineLens(), R = 0.047, wire = 0.0048;
        both(s => {
          const g = new THREE.Group(); g.position.set(s * 0.066, -0.004, 0.252); g.rotation.y = s * 0.14; inner.add(g);
          mesh(new THREE.TorusGeometry(R, wire, 10, 48), rim, g, false); g.add(new THREE.Mesh(new THREE.CircleGeometry(R, 32), lens));
          const arm = new THREE.CatmullRomCurve3([V(s * 0.112, 0, 0.245), V(s * 0.17, 0.003, 0.185), V(s * 0.202, 0.006, 0.09), V(s * 0.212, 0.008, 0.0), V(s * 0.206, -0.012, -0.045)]); mesh(new THREE.TubeGeometry(arm, 24, wire * 0.9, 8), rim, inner, false);
        });
        head.userData.glints = [[0.096, 0.03, 1], [-0.04, 0.026, 0.6]].map(([x, y, size]) => { const k = sparkle(); k.position.set(x, y, 0.285); inner.add(k); return { k, size }; });
        mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(V(-0.02, 0.002, 0.257), V(0, 0.014, 0.27), V(0.02, 0.002, 0.257)), 12, wire, 8), rim, inner, false);
      }
      return head;
    }
    function shineLens() { // 眼鏡がギラッと光るレンズ
      const cv = document.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d'), g = c.createLinearGradient(0, 0, 128, 128);
      [[0, '#ffffff'], [0.3, '#f4fcff'], [0.31, '#c4e6f7'], [0.47, '#d8f1fc'], [0.48, '#ffffff'], [0.62, '#ffffff'], [0.63, '#bfe3f5'], [1, '#e9f8ff']].forEach(([p, k]) => g.addColorStop(p, k)); c.fillStyle = g; c.fillRect(0, 0, 128, 128);
      const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; return new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0.93, depthWrite: false });
    }
    function sparkle() { // 十字の光
      const cv = document.createElement('canvas'); cv.width = cv.height = 256; const c = cv.getContext('2d'); c.translate(128, 128);
      const ray = (len, w, rot) => { c.save(); c.rotate(rot); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(len, 0); c.quadraticCurveTo(w, w, 0, len * 0.0 + w); c.quadraticCurveTo(-w, w, -len, 0); c.quadraticCurveTo(-w, -w, 0, -w); c.quadraticCurveTo(w, -w, len, 0); c.fill(); c.restore(); };
      const g = c.createRadialGradient(0, 0, 0, 0, 0, 70); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(215,243,255,.6)'); g.addColorStop(1, 'rgba(190,232,255,0)'); c.fillStyle = g; c.fillRect(-128, -128, 256, 256);
      ray(126, 7, 0); ray(126, 7, Math.PI / 2); ray(58, 5, Math.PI / 4); ray(58, 5, -Math.PI / 4);
      const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; return new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
    }

    // ───────── 体 ─────────
    const UP = V(0, 1, 0), tmp = V(), tmp2 = V();
    // 2本の骨の曲げ計算：a から target へ届くよう、関節を pole の向きへ曲げる
    function bend(a, target, l1, l2, pole) {
      const d = tmp.copy(target).sub(a), L = clamp(d.length(), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3); d.normalize();
      const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
      const side = tmp2.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
      return { mid: a.clone().addScaledVector(d, x).addScaledVector(side, h), end: a.clone().addScaledVector(d, L) };
    }
    const aim = (obj, a, b) => { obj.position.copy(a); obj.quaternion.setFromUnitVectors(UP, tmp.copy(b).sub(a).normalize()); };
    const bone = (r, len, mat, parent) => { const g = new THREE.CapsuleGeometry(r, len, 6, 16); g.translate(0, len / 2, 0); return mesh(g, mat, parent); };
    const sleeve = (r0, r1, len, mat, parent) => lathe([[0, -r0], [r0 * 0.72, -r0 * 0.68], [r0, 0], [r1, len * 0.94], [r1 * 0.96, len], [r1 * 0.8, len], [0, len * 0.97]], mat, parent);

    function makeBoy(o, dim) {
      const g = new THREE.Group(), torso = new THREE.Group(); g.add(torso);
      const H = dim.torso, W = dim.width, Z = 0.78, top = CLOTH[o.top], jacket = CLOTH[o.jacket], pants = CLOTH[o.pants];
      const inner = fit(lathe([[0, -0.03], [W * 0.98, -0.03], [W, H * 0.2], [W * 0.97, H * 0.45], [W, H * 0.68], [W * 0.92, H * 0.84], [W * 0.62, H * 0.96], [W * 0.3, H], [0, H]], top, torso), W); inner.scale.z = Z;
      const neckline = mesh(new THREE.TorusGeometry(W * 0.42, 0.02, 10, 24), toon(o.collar), torso); neckline.rotation.x = Math.PI / 2; neckline.position.y = H * 0.99;
      // 上着：前を開けて、中の服を見せる
      const OPEN = o.open, prof = [[W * 1.13, -0.075], [W * 1.15, -0.06], [W * 1.13, H * 0.25], [W * 1.1, H * 0.5], [W * 1.12, H * 0.68], [W * 1.03, H * 0.86], [W * 0.72, H * 0.98], [W * 0.55, H * 1.03]];
      const coat = fit(mesh(new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(p[0], p[1])), 32, OPEN, Math.PI * 2 - OPEN * 2), jacket, torso), W * 1.12); coat.scale.z = Z;
      const edgeMat = toon(o.edge);
      both(s => { // 前の合わせ（ジッパー／へり）と、えり
        const pts = prof.map(([r, y]) => V(s * Math.sin(OPEN) * r, y, Math.cos(OPEN) * r * Z));
        mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.0085, 8), edgeMat, torso);
      });
      const collar = mesh(new THREE.TorusGeometry(W * 0.56, 0.026, 10, 30, Math.PI * 2 - OPEN * 2.6), jacket, torso); collar.rotation.set(Math.PI / 2, 0, Math.PI / 2 + OPEN * 1.3); collar.position.y = H * 1.0; collar.scale.y = 0.92;
      if (o.top === 'beigeCheck') [0.25, 0.5, 0.75].forEach(k => { const b = mesh(new THREE.SphereGeometry(0.009, 10, 8), toon(0xffffff), torso, false); b.position.set(0, H * k, W * Z * 1.0); });
      ball(W * 0.98, toon(pants === CLOTH.denim ? 0x3a5079 : 0x806b41), torso, 1, 0.72, 0.82).position.y = -0.035;
      const neck = mesh(new THREE.CylinderGeometry(0.066, 0.07, 0.27, 24), realSkin, torso, false); neck.position.y = H + 0.095;
      const neckJoint = new THREE.Group(), skull = makeHead(o); neckJoint.position.y = H + 0.045; torso.add(neckJoint); skull.position.y = 0.262; neckJoint.add(skull); // 首を中心に傾くように

      const shoeMat = toon(o.shoe), sole = toon(0xf3efe6);
      const legs = [-1, 1].map(s => {
        const thigh = new THREE.Group(), shin = new THREE.Group(), foot = new THREE.Group(); g.add(thigh, shin, foot);
        fit(bone(0.066, dim.thigh, pants, thigh), 0.066); fit(sleeve(0.082, 0.07, dim.thigh * 0.9, pants, thigh), 0.076);
        fit(sleeve(0.064, 0.07, dim.shin * 0.93, pants, shin), 0.066); bone(0.04, dim.shin, skin, shin);
        ball(0.075, shoeMat, foot, 0.85, 0.78, 1.45).position.set(0, -0.012, 0.045);
        ball(0.08, sole, foot, 0.9, 0.3, 1.5).position.set(0, -0.05, 0.047);
        return { s, thigh, shin, foot, l1: dim.thigh, l2: dim.shin };
      });
      const arms = [-1, 1].map(s => {
        const upper = new THREE.Group(), fore = new THREE.Group(), hand = new THREE.Group(); g.add(upper, fore, hand);
        fit(bone(0.055, dim.upper, jacket, upper), 0.055); fit(sleeve(0.066, 0.058, dim.upper * 0.9, jacket, upper), 0.06);
        fit(sleeve(0.053, 0.057, dim.fore * 0.86, jacket, fore), 0.055); bone(0.034, dim.fore, skin, fore);
        ball(0.052, skin, hand, 1, 0.92, 1.05); ball(0.02, skin, hand, 1, 1, 1.7).position.set(-s * 0.042, 0.012, 0.024);
        return { s, upper, fore, hand, l1: dim.upper, l2: dim.fore };
      });
      const joint = (L, a, target, pole) => { const r = bend(a, target, L.l1, L.l2, pole), [p, q, e] = L.thigh ? [L.thigh, L.shin, L.foot] : [L.upper, L.fore, L.hand]; aim(p, a, r.mid); aim(q, r.mid, r.end); e.position.copy(r.end); };
      return { group: g, torso, neck: neckJoint, skull, legs, arms, joint, dim };
    }

    // ───────── 手荷物カート＋でかいトランク ─────────
    const root = new THREE.Group(), cart = new THREE.Group(); root.add(cart);
    const DECK = { y: 0.19, x: 0.36, z0: -0.5, z1: 0.68 }, TRUNK = { w: 0.84, h: 0.42, d: 1.04, z: 0.1 };
    const SEAT = DECK.y + 0.02 + TRUNK.h, HANDLE = { y: 0.98, z: -0.7, x: 0.36 };
    const rod = (a, b, r, mat) => { const m = bone(r, a.distanceTo(b), mat, cart); aim(m, a, b); return m; };
    const frame = toon(C.cart.frame), metal = toon(C.cart.metal);
    // 角の丸い箱
    const roundBox = (w, h, d, r, mat, parent, line = true) => {
      const n = 4, S = n * 2 + 1, geo = new THREE.BoxGeometry(1, 1, 1, S, S, S), p = geo.attributes.position, nor = geo.attributes.normal, half = [w / 2 - r, h / 2 - r, d / 2 - r];
      for (let i = 0; i < p.count; i++) {
        const u = [p.getX(i), p.getY(i), p.getZ(i)].map(v => { const k = Math.round((v + 0.5) * S); return k <= n ? [-1, (k - n) / n] : [1, (k - n - 1) / n]; });
        const o = V(u[0][1], u[1][1], u[2][1]).normalize();
        nor.setXYZ(i, o.x, o.y, o.z); p.setXYZ(i, u[0][0] * half[0] + o.x * r, u[1][0] * half[1] + o.y * r, u[2][0] * half[2] + o.z * r);
      }
      return mesh(geo, mat, parent, line);
    };
    // カート：低い台、後ろに立つ枠、押し手
    both(s => {
      rod(V(s * DECK.x, DECK.y, DECK.z0), V(s * DECK.x, DECK.y, DECK.z1), 0.024, frame);
      rod(V(s * DECK.x, DECK.y, DECK.z0), V(s * HANDLE.x, 0.82, DECK.z0 - 0.04), 0.024, frame);
      rod(V(s * HANDLE.x, 0.82, DECK.z0 - 0.04), V(s * HANDLE.x, HANDLE.y, HANDLE.z), 0.024, frame);
    });
    [0.42, 0.62, 0.82].forEach(y => rod(V(-DECK.x, y, DECK.z0 - 0.04 * (y - DECK.y) / 0.63), V(DECK.x, y, DECK.z0 - 0.04 * (y - DECK.y) / 0.63), 0.015, frame));
    [-0.24, -0.12, 0, 0.12, 0.24].forEach(x => rod(V(x, DECK.y, DECK.z0), V(x, DECK.y, DECK.z1), 0.012, toon(C.cart.plate)));
    rod(V(-DECK.x, DECK.y, DECK.z0), V(DECK.x, DECK.y, DECK.z0), 0.024, frame);
    rod(V(-DECK.x, DECK.y, DECK.z1), V(DECK.x, DECK.y, DECK.z1), 0.024, frame);
    rod(V(-HANDLE.x - 0.03, HANDLE.y, HANDLE.z), V(HANDLE.x + 0.03, HANDLE.y, HANDLE.z), 0.03, toon(C.cart.grip));
    // トランク：革ばり、ベルト2本、金具つき
    const trunk = new THREE.Group(); trunk.position.set(0, DECK.y + 0.02 + TRUNK.h / 2, TRUNK.z); cart.add(trunk);
    const { w: TW, h: TH, d: TD } = TRUNK, strapMat = toon(C.cart.strap);
    roundBox(TW, TH, TD, 0.045, toon(C.cart.trunk), trunk);
    const seam = roundBox(TW + 0.012, 0.022, TD + 0.012, 0.01, metal, trunk, false); seam.position.y = TH * 0.16; // ふたの合わせ目
    both(s => { roundBox(0.075, TH + 0.022, TD + 0.03, 0.02, strapMat, trunk).position.x = s * 0.235; });
    both(x => both(y => both(z => roundBox(0.11, 0.11, 0.11, 0.045, metal, trunk).position.set(x * (TW / 2 - 0.045), y * (TH / 2 - 0.047), z * (TD / 2 - 0.045)))));
    both(z => {
      both(s => roundBox(0.1, 0.075, 0.03, 0.012, metal, trunk).position.set(s * 0.235, TH * 0.13, z * (TD / 2 + 0.018)));
      const grip = mesh(new THREE.TorusGeometry(0.075, 0.016, 10, 20, Math.PI), strapMat, trunk); grip.position.set(0, -0.015, z * (TD / 2 + 0.012)); grip.rotation.x = z > 0 ? Math.PI * 0.94 : Math.PI * 1.06;
    });
    // 名前タグ：トランクの正面、ふたから革ひもで下がり、走る風でひらひらする
    const tag = (() => {
      const W = 0.35, H = 0.19, c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 1400; c.height = 760;
      const plate = (m, r, color) => { g.fillStyle = color; g.beginPath(); g.roundRect(m, m, 1400 - m * 2, 760 - m * 2, r); g.fill(); };
      plate(4, 92, '#33202a'); plate(20, 78, '#b23a26'); g.strokeStyle = '#ffdf9a'; g.lineWidth = 6; g.setLineDash([26, 16]); g.beginPath(); g.roundRect(44, 44, 1312, 672, 58); g.stroke(); g.setLineDash([]); plate(70, 40, '#33202a'); plate(80, 32, '#fbf3dc');
      g.fillStyle = '#b9a98a'; g.fillRect(130, 377, 1140, 6); g.fillStyle = '#2b2a30'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.font = '900 215px "Arial Black", Arial, sans-serif';
      [['HARIMOTO', 318], ['UEZURI', 622]].forEach(([s, y]) => g.fillText(s, 700, y, 1130));
      const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
      const group = new THREE.Group(); group.position.set(0, 0.085, TD / 2 + 0.024); trunk.add(group);
      const geo = new THREE.PlaneGeometry(W, H, 20, 12).translate(0, -H / 2, 0), p = geo.attributes.position, face = new THREE.Mesh(geo, toon(0xffffff, { map, alphaTest: 0.5 })), rear = new THREE.Mesh(geo, toon(0x8a2c1e, { map, alphaTest: 0.5, side: THREE.BackSide })); face.castShadow = true; face.frustumCulled = rear.frustumCulled = false; group.add(face, rear);
      const strap = roundBox(0.04, 0.085, 0.014, 0.006, strapMat, group); strap.position.set(0, 0.02, 0.004); both(s => { const r = mesh(new THREE.SphereGeometry(0.009, 14, 10), metal, group, false); r.scale.z = 0.5; r.position.set(0, 0.02 + s * 0.027, 0.012); });
      return { group, W, H, wave(t, k) { // k：風の強さ 0〜1
        for (let i = 0; i < p.count; i++) { const x = p.getX(i), d = -p.getY(i), u = d / H; p.setZ(i, d * k * (0.34 + 0.2 * Math.sin(t * 7.3) + 0.09 * Math.sin(t * 17.1)) + u * k * (0.013 * Math.sin(t * 19 - d * 26 + x * 7) + x * 0.13 * Math.sin(t * 5.1 + 1))); }
        p.needsUpdate = true; geo.computeVertexNormals();
      } };
    })();
    const wheels = [], WR = 0.078;
    both(s => [DECK.z0 + 0.1, DECK.z1 - 0.12].forEach(z => {
      const x = s * (DECK.x - 0.02);
      both(k => rod(V(x + k * 0.04, DECK.y - 0.01, z), V(x + k * 0.04, WR, z), 0.011, frame));
      const w = new THREE.Group(); w.position.set(x, WR, z); cart.add(w);
      const tire = mesh(new THREE.TorusGeometry(WR - 0.025, 0.025, 12, 24), toon(C.cart.wheel), w); tire.rotation.y = Math.PI / 2;
      const hub = mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 6), toon(0xffc928), w, false); hub.rotation.z = Math.PI / 2;
      wheels.push(w);
    }));

    // ───────── 動物の頭：主人公2人と同じ人間くさい顔。顔から頭まで段差なしのひとつながりで、くちばしや耳を付ける ─────────
    const real = (color, roughness, extra) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
    const plain = (geo, mat, parent, x = 0, y = 0, z = 0) => { const m = mesh(geo, mat, parent, false); m.position.set(x, y, z); return m; };
    const orb = r => new THREE.SphereGeometry(r, 32, 24);
    function beastHead(o, head) {
      const inner = new THREE.Group(); inner.scale.setScalar(o.size); head.add(inner);
      const map = faceTexture(o), face = real(0xffffff, 0.65, { map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: o.glow });
      const geo = skullGeo(o.jaw, 230, 300, (cs, x, y) => { const a = smooth(0.7, 1.7, Math.hypot(x / 0.158, (y + 0.045) / 0.212)), b = smooth(0.6, -0.2, cs); return o.puff * (1 - (1 - a) * (1 - b)); }, o.gums); // 顔のまわりから後ろへ、なだらかにふくらむ
      const p = geo.attributes.position, drop = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) drop[i * 3 + 1] = Math.min(0, p.getY(i) + 0.14) * 0.45; // あごが外れるほど開く変形
      geo.morphAttributes.position = [new THREE.Float32BufferAttribute(drop, 3)]; geo.morphTargetsRelative = true;
      return { inner, face, skull: mesh(geo, face, inner, false) };
    }

    // 涙の濁流：目から噴き出した水が、宙を飛んで地面を流れていく。点の列を物理で動かして、太い水の帯にする
    const waterMat = (() => {
      const cv = document.createElement('canvas'); cv.width = 128; cv.height = 256; const c = cv.getContext('2d'); c.fillStyle = '#5cc0f0'; c.fillRect(0, 0, 128, 256); c.lineCap = 'round';
      let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 46; i++) { const x = rnd() * 128, y = rnd() * 256, l = 24 + rnd() * 70, w = 3 + rnd() * 8, col = ['#ffffff', '#2f95d6', '#c4ecff'][i % 3]; [-256, 0, 256].forEach(d => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x, y + d); c.quadraticCurveTo(x + 14, y + d + l / 2, x, y + d + l); c.stroke(); }); }
      const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping; return toon(0xffffff, { map, emissive: 0x2a7fb0, emissiveIntensity: 0.25 });
    })(), foamMat = toon(0xf4fcff);
    function torrent(parent) {
      const N = 44, K = 14, STEP = 1 / 45, geo = new THREE.BufferGeometry(), idx = [], pts = []; let acc = 0, count = 0;
      const make = size => new THREE.BufferAttribute(new Float32Array((N + 1) * (K + 1) * size), size), P = make(3), Q = make(3), U = make(2);
      for (let i = 0; i < N; i++) for (let j = 0; j < K; j++) { const n = i * (K + 1) + j, m = n + K + 1; idx.push(n, m, n + 1, n + 1, m, m + 1); }
      geo.setAttribute('position', P); geo.setAttribute('normal', Q); geo.setAttribute('uv', U); geo.setIndex(idx);
      const m = mesh(geo, waterMat, parent); m.frustumCulled = false; m.children[0].frustumCulled = false; m.children[0].material = lineMat.clone(); m.children[0].material.uniforms.c.value.set(0x2079b8); // 水のふちは濃い青
      const foam = Array.from({ length: 9 }, () => { const b = mesh(new THREE.IcosahedronGeometry(1, 1), foamMat, parent, false); return b; });
      return (eye, dir, dt, wind, size, time) => {
        const fresh = () => ({ p: eye.clone(), v: dir.clone(), id: count });
        if (!pts.length) for (let i = 0; i <= N; i++) pts.push(fresh());
        for (acc += dt; acc >= STEP; acc -= STEP) { count++; pts.unshift(fresh()); pts.pop(); }
        pts.forEach((q, i) => {
          if (!i) { q.p.copy(eye); q.v.copy(dir); q.id = count + acc / STEP; return; }
          q.v.y -= 7.5 * dt; q.v.z += (-2.6 * wind - q.v.z) * (1 - Math.exp(-dt * (q.wet ? 5 : 1))); q.p.addScaledVector(q.v, dt);
          if (q.p.y < 0.025) { q.p.y = 0.025; q.v.y = 0; q.v.x *= Math.exp(-dt * 4); if (!q.wet) q.wet = true; }
        });
        const T = V(), S = V(), W = V(), hit = pts.find(q => q.wet);
        pts.forEach((q, i) => {
          T.copy(pts[Math.min(N, i + 1)].p).sub(pts[Math.max(0, i - 1)].p); if (T.lengthSq() < 1e-8) T.set(0, -1, 0); T.normalize();
          if (!i) S.crossVectors(T, UP); else S.addScaledVector(T, -S.dot(T)); if (S.lengthSq() < 1e-3) S.set(1, 0, 0); S.normalize(); W.crossVectors(S, T); // 前の輪の向きを引きついで、ねじれを防ぐ
          const u = clamp((i + acc / STEP) / N, 0, 1), low = smooth(0.14, 0.02, q.p.y), r = size * (0.017 + 0.05 * smooth(0, 0.45, u)) * (1 + 0.24 * Math.sin(q.id * 1.3) + 0.14 * Math.sin(q.id * 2.9)) * smooth(1, 0.7, u) + 1e-4, ra = r * (1 + low * 0.9), rb = r * (1 - low * 0.55);
          for (let j = 0; j <= K; j++) { const a = j / K * Math.PI * 2, n = i * (K + 1) + j, ca = Math.cos(a), sa = Math.sin(a); P.setXYZ(n, q.p.x + S.x * ca * ra + W.x * sa * rb, Math.max(0.006, q.p.y + S.y * ca * ra + W.y * sa * rb), q.p.z + S.z * ca * ra + W.z * sa * rb); Q.setXYZ(n, S.x * ca + W.x * sa, S.y * ca + W.y * sa, S.z * ca + W.z * sa); U.setXY(n, j / K * 2, q.id * 0.09); }
        });
        P.needsUpdate = Q.needsUpdate = U.needsUpdate = true;
        foam.forEach((b, k) => { b.visible = !!hit; if (!hit) return; const u = (time * 3.4 + k * 0.37) % 1, a = k * 2.4 + Math.floor(time * 3.4 + k * 0.37) * 1.7; b.position.set(hit.p.x + Math.cos(a) * u * 0.2 * size, 0.03 + Math.sin(u * Math.PI) * 0.15 * size, hit.p.z + Math.sin(a) * u * 0.2 * size - u * 0.25 * wind); b.scale.set(1, 0.75, 1.3).multiplyScalar(0.032 * size * (1 - u) + 0.002); }); // 地面にぶつかったしぶき
      };
    }
    // ───────── 白いフクロウ：カートの横を、足で走る ─────────
    const owl = (() => {
      const g = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group(); g.position.set(1.12, 0, 0.25); root.add(g); g.add(body, head);
      const white = toon(0xffffff), shade = toon(0xe9edf2), dark = toon(0x2d2a33), foot = toon(0x6d6470), gold = toon(0xffc21f);
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256; const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, 512, 256); c.strokeStyle = '#a9adb8'; c.lineWidth = 4; c.lineCap = 'round';
      for (let r = 0; r < 6; r++) for (let i = 0; i < 14; i++) { const x = (i + (r % 2) * 0.5) * 512 / 14 + 8, y = 78 + r * 24; c.beginPath(); c.arc(x, y, 6, 0.3, Math.PI - 0.3); c.stroke(); } // 羽のうろこ模様
      const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; const feather = toon(0xffffff, { map });
      ball(0.17, feather, body, 1, 1.22, 0.95);
      const tail = ball(0.1, feather, body, 0.8, 1.25, 0.28); tail.position.set(0, -0.14, -0.17); tail.rotation.x = 0.85;
      const wings = [-1, 1].map(s => { const w = new THREE.Group(); w.position.set(s * 0.15, 0.1, -0.01); body.add(w); const m = ball(0.13, feather, w, 0.3, 1.45, 0.85); m.position.set(s * 0.015, -0.13, -0.02); return { s, w }; });
      const { inner, skull } = beastHead({ skin: '#ffffff', marks: true, brow: '#2a2320', iris: '#eda312', jaw: 1.05, size: 0.78, puff: 0.05, glow: 0.2 }, head);
      { // くちばし：鼻のかわり。先が下へ曲がる
        const geo = new THREE.SphereGeometry(1, 40, 40), p = geo.attributes.position;
        for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = (1 - y) / 2, w = 1 - 0.85 * Math.pow(k, 1.8); p.setXYZ(i, p.getX(i) * 0.037 * w, y * 0.066, p.getZ(i) * 0.042 * w + 0.036 * Math.sin(k * 2.6)); }
        geo.computeVertexNormals(); plain(geo, real(0xe0a02a, 0.35), inner, 0, -0.068, 0.222);
        both(s => plain(orb(0.0055), real(0x3a2408, 0.9), inner, s * 0.017, -0.042, 0.272));
      }
      const legs = [-1, 1].map(s => {
        const thigh = new THREE.Group(), shin = new THREE.Group(), toes = new THREE.Group(); g.add(thigh, shin, toes);
        sleeve(0.058, 0.032, 0.14, white, thigh); bone(0.022, 0.14, white, shin);
        [-0.5, 0, 0.5].forEach(a => { const t = bone(0.013, 0.055, foot, toes); t.rotation.set(Math.PI / 2, 0, -a); }); const back = bone(0.012, 0.03, foot, toes); back.rotation.x = -Math.PI / 2;
        return { s, thigh, shin, toes };
      });
      // 筋骨隆々の体：頭はそのまま、首から下だけ入れ替わる。muscles は順番にふくらむ
      const M = new THREE.Group(), T = new THREE.Group(), muscles = []; M.visible = false; g.add(M); M.add(T);
      const red = toon(0xd8232f), mus = (r, mat, parent, x, y, z, sx, sy, sz, delay) => { const m = ball(r, mat, parent, sx, sy, sz); m.position.set(x, y, z); muscles.push({ m, s: m.scale.clone(), delay }); return m; };
      mus(0.21, red, T, 0, 0, 0, 1.15, 0.72, 0.85, 0.1); mus(0.2, white, T, 0, 0.22, -0.01, 1.05, 1.25, 0.74, 0.1); mus(0.3, white, T, 0, 0.58, -0.02, 1.25, 0.86, 0.78, 0.2); mus(0.12, white, T, 0, 0.86, 0, 1, 1, 1, 0.3);
      both(s => { [0.12, 0.24, 0.36].forEach((y, i) => mus(0.068, white, T, s * 0.066, y, 0.125 + i * 0.012, 1, 0.84, 0.55, 0.45 - i * 0.05)); mus(0.18, white, T, s * 0.16, 0.62, 0.14, 1.06, 0.8, 0.62, 0.35); mus(0.2, white, T, s * 0.3, 0.47, -0.05, 0.62, 1.35, 0.62, 0.3); mus(0.14, white, T, s * 0.16, 0.82, -0.04, 1.25, 0.8, 0.8, 0.3); mus(0.17, white, T, s * 0.44, 0.75, 0, 1, 1.02, 1, 0.4); });
      const mArms = [-1, 1].map(s => {
        const upper = new THREE.Group(), fore = new THREE.Group(), hand = new THREE.Group(), fingers = new THREE.Group(); M.add(upper, fore, hand); hand.add(fingers);
        mus(0.125, white, upper, 0, 0.19, 0.025, 1, 1.55, 1.1, 0.5); mus(0.1, white, upper, 0, 0.17, -0.06, 1, 1.6, 1, 0.5); mus(0.1, white, fore, 0, 0.12, 0, 1.05, 1.65, 1.05, 0.55); bone(0.055, 0.34, white, fore);
        ball(0.085, white, hand, 1.05, 1, 0.6); [-1.5, -0.5, 0.5, 1.5].forEach(k => { const f = bone(0.022, 0.09, white, fingers); f.position.set(k * 0.045, 0.06, 0); f.rotation.z = -k * 0.1; }); const th = bone(0.024, 0.07, white, fingers); th.position.set(-s * 0.075, 0, 0); th.rotation.z = s * 1; return { s, upper, fore, hand, fingers };
      });
      const mLegs = [-1, 1].map(s => {
        const thigh = new THREE.Group(), shin = new THREE.Group(), toes = new THREE.Group(); M.add(thigh, shin, toes);
        mus(0.17, white, thigh, 0, 0.2, 0, 1, 1.65, 1.08, 0.3); mus(0.09, white, thigh, 0, 0.36, 0.07, 1.1, 1.3, 0.9, 0.45); mus(0.105, white, shin, 0, 0.15, -0.03, 1, 1.6, 1.1, 0.45); bone(0.055, 0.4, white, shin);
        [-0.5, 0, 0.5].forEach(a => { const q = bone(0.032, 0.15, foot, toes); q.rotation.set(Math.PI / 2, 0, -a); }); const back = bone(0.03, 0.08, foot, toes); back.rotation.x = -Math.PI / 2; return { s, thigh, shin, toes };
      });
      
      const gape = plain(orb(1), real(0x1c0d10, 0.9), inner, 0, -0.17, 0.165); gape.scale.set(0.05, 0.07, 0.06); gape.visible = false; /* ぽかんと開いた口（驚き顔の画だけで出す） */ // 指さす手（驚き顔の画だけで出す）：人さし指を伸ばし、親指を立て、残りの指は握る
      const point = new THREE.Group(); point.visible = false; M.add(point); { ball(0.085, white, point, 1, 1.05, 0.72).position.y = 0.05; const f = bone(0.027, 0.2, white, point); f.position.set(0.045, 0.09, 0); const th = bone(0.028, 0.09, white, point); th.position.set(0.06, 0.02, 0.01); th.rotation.z = -0.75; [0, 1, 2].forEach(i => { ball(0.034, white, point, 0.85, 1.25, 1).position.set(0.005 - i * 0.042, 0.1 - i * 0.012, 0.045); }); }
      // 驚き顔の画のマッチョ：首の付け根を neck に合わせて、大きさ k の筋肉体を置き、hand（g の中での場所）を指さす。puff＝筋肉のふくらみ（1 でふつう）
      const flexAt = (neck, k, yaw, hand, dir, puff) => { // dir＝人さし指の向き（腕を後ろへひねって指すので、親指は下）
        body.visible = false; legs.forEach(L => { L.thigh.visible = L.shin.visible = L.toes.visible = false; }); mLegs.forEach(L => { L.thigh.visible = L.shin.visible = L.toes.visible = false; }); M.visible = point.visible = true;
        M.scale.setScalar(k); M.position.copy(neck).add(V(0, -0.93 * k, 0)); T.position.set(0, 0, 0); T.rotation.set(0.04, yaw, 0.05); T.updateMatrix(); muscles.forEach(q => q.m.scale.copy(q.s).multiplyScalar(puff));
        const to = hand.clone().sub(M.position).divideScalar(k);
        mArms.forEach(A => { const lead = A.s < 0, sh = V(A.s * 0.46, 0.75, 0).applyMatrix4(T.matrix), b = bend(sh, lead ? to : V(0.5, 0.1, 0.12), 0.36, 0.36, lead ? V(-0.3, -1, 0.1) : V(1, 0, -0.3)); aim(A.upper, sh, b.mid); aim(A.fore, b.mid, b.end); A.hand.position.copy(b.end); A.hand.visible = !lead; A.fingers.scale.setScalar(0.35); if (lead) { const Y = dir.clone().normalize(); point.scale.setScalar(1.3); point.position.copy(b.end).addScaledVector(b.end.clone().sub(b.mid).normalize(), 0.05).addScaledVector(Y, 0.05); const X = V(0, -1, 0).addScaledVector(Y, Y.y).normalize(); point.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, X.clone().cross(Y))); } });
      }, flexEnd = () => { M.position.set(0, 0, 0); point.visible = false; mArms.forEach(A => { A.hand.visible = true; }); mLegs.forEach(L => { L.thigh.visible = L.shin.visible = L.toes.visible = true; }); };
      return { group: g, body, head, wings, legs, skull, gape, flexAt, flexEnd, phase: 0, macho: { group: M, torso: T, muscles, arms: mArms, legs: mLegs } };
    })();

    // ───────── 太ったネズミ：トランクから伸びたリードで宙吊り（胴輪つき） ─────────
    const rope = (n, r0, r1, mat, parent) => { // 点の列をつなぐひも。set(i番目の点を返す関数) で形を変える
      const seg = Array.from({ length: n }, (_, i) => { const r = lerp(r0, r1, i / n), q = new THREE.CylinderGeometry(lerp(r0, r1, (i + 1) / n), r, 1, 8, 1, true); q.translate(0, 0.5, 0); const m = mesh(q, mat, parent, false); const k = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), mat); m.add(k); return { m, k }; });
      return f => { let a = f(0); seg.forEach(({ m, k }, i) => { const b = f((i + 1) / n), L = Math.max(1e-4, a.distanceTo(b)); if (L > 2e-4) aim(m, a, b); else m.position.copy(a); m.scale.y = L; k.scale.y = 1 / L; a = b; }); };
    };
    const rat = (() => {
      const g = new THREE.Group(); root.add(g);
      const fur = toon(0x8f8793), belly = toon(0xd9d1d3), pink = toon(0xf2a3a3), red = toon(0xe8382f), white = toon(0xffffff), dark = toon(0x2d2228);
      ball(0.17, fur, g, 1.08, 0.98, 1.2);
      ball(0.15, belly, g, 0.98, 0.95, 1.18).position.set(0, -0.034, 0.012);
      const head = new THREE.Group(); head.position.set(0, 0.14, 0.2); g.add(head);
      const { inner, face, skull } = beastHead({ skin: '#c2b8c0', brow: '#231d1f', iris: '#5a3a24', jaw: 1.08, gums: 2, size: 0.7, puff: 0.03, glow: 0.2 }, head), hide = real(0xb1a7af, 0.65, { emissive: 0xb1a7af, emissiveIntensity: 0.15 }), ears = [];
      const flood = new THREE.Group(); root.add(flood); const tears = [-1, 1].map(s => ({ s, flow: torrent(flood) }));
      plain(orb(0.03), real(0xe88f8f, 0.3), inner, 0, -0.08, 0.262).scale.set(1.15, 0.85, 0.8); // 鼻先
      both(s => {
        roundBox(0.027, 0.06, 0.02, 0.005, real(0xfff0bd, 0.3, { emissive: 0xfff0bd, emissiveIntensity: 0.25 }), inner, false).position.set(s * 0.014, -0.153, 0.172); // でかい前歯：上の歯茎から生えて、くちびる（z 0.21）より奥に収まる
        const ear = new THREE.Group(); ear.position.set(s * 0.15, 0.19, -0.01); ear.rotation.z = -s * 0.5; inner.add(ear); ears.push(ear);
        plain(orb(0.1), hide, ear, 0, 0.07, 0).scale.z = 0.22; plain(orb(0.078), real(0xe39a9a, 0.6), ear, 0, 0.066, 0.013).scale.z = 0.18;
        for (let i = 0; i < 3; i++) { const y = -0.1 - i * 0.014, up = (1 - i) * 0.035; plain(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(V(s * 0.062, y, 0.2), V(s * 0.16, y + up + 0.02, 0.25), V(s * 0.27, y + up * 2 - 0.01, 0.19)), 12, 0.0022, 6), real(0x2d2629, 0.6), inner); } // ひげ
      });
      const belt = mesh(new THREE.TorusGeometry(0.172, 0.016, 10, 36), red, g); belt.scale.set(1.08, 0.98, 1); const ring = mesh(new THREE.TorusGeometry(0.022, 0.006, 8, 16), metal, g, false); ring.position.y = 0.195;
      const legs = [[-1, 0.12], [1, 0.12], [-1, -0.1], [1, -0.1]].map(([s, z], i) => { const l = new THREE.Group(); l.position.set(s * 0.105, -0.09, z); g.add(l); bone(0.03, 0.06, fur, l); ball(0.03, pink, l, 0.9, 0.7, 1.4).position.y = 0.09; return { l, s, i }; });
      // リードは、トランクの後ろ側の持ち手に結んである（カート後ろの枠の、横棒のあいだを通る）
      const hook = V(0, DECK.y + 0.02 + TH / 2 - 0.09, TRUNK.z - TD / 2 - 0.03), loop = mesh(new THREE.TorusGeometry(0.026, 0.0105, 10, 20), red, cart, false); loop.position.copy(hook); loop.rotation.y = Math.PI / 2;
      hook.add(V(-0.012, 0, -0.03)); const knot = ball(0.021, red, cart); knot.position.copy(hook); // 結び目
      return { group: g, head, inner, skull, face, ears, tears, flood, legs, hook, knot: [loop, knot] /* リードの結び目（図鑑では隠す） */, tail: rope(9, 0.019, 0.006, pink, g), leash: rope(14, 0.0105, 0.0105, red, root), pos: null, vel: V() };
    })();

    const pusher = makeBoy(C.pusher, { torso: 0.4, width: 0.155, thigh: 0.3, shin: 0.3, upper: 0.21, fore: 0.21 }); root.add(pusher.group);
    const rider = makeBoy(C.rider, { torso: 0.33, width: 0.145, thigh: 0.29, shin: 0.29, upper: 0.2, fore: 0.2 }); cart.add(rider.group);
    rider.skull.scale.setScalar(0.95);

    // ───────── 座る子の木刀：禍々しい緑の炎をまとう。ふだんは消えていて、duo.strike で現れる ─────────
    const SWORD = 1.08, sword = new THREE.Group(); sword.visible = false; cart.add(sword);
    {
      const g = new THREE.CylinderGeometry(0.019, 0.024, SWORD, 14, 40); g.translate(0, SWORD / 2, 0); const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const u = p.getY(i) / SWORD, tip = u > 0.93 ? Math.sqrt(Math.max(0, 1 - ((u - 0.93) / 0.07) ** 2)) : 1; p.setXYZ(i, p.getX(i) * 0.72 * tip, p.getY(i), p.getZ(i) * 1.15 * tip - 0.07 * u * u); }
      g.computeVertexNormals(); mesh(g, toon(0x9a6431), sword);
    }
    const flameTime = { value: 0 }, flameOn = { value: 0 };
    const flame = (r, swell, inner, outer, blending, gain) => { // 刀身を包む炎の筒：ゆらぎながら先へ流れる
      const g = new THREE.CylinderGeometry(r * 0.55, r, 0.98, 22, 44, true); g.translate(0, 0.72, 0);
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending, side: THREE.DoubleSide,
        uniforms: { t: flameTime, on: flameOn, swell: { value: swell }, a: { value: new THREE.Color(inner) }, b: { value: new THREE.Color(outer) }, gain: { value: gain } },
        vertexShader: `uniform float t, on, swell; varying vec3 n, e; varying vec2 q; varying float w;
          void main() { q = vec2(atan(position.x, position.z), position.y); float u = (position.y - .23) / .98; w = sin(q.y * 17. - t * 23. + sin(q.x * 2. + t * 5.) * 1.6) * .5 + sin(q.y * 31. - t * 37. + q.x * 3.) * .3;
            vec3 p = position + normalize(vec3(position.x, 0., position.z)) * swell * (w + .4) * (.35 + u); p.z -= .07 * position.y * position.y; p.y += u * swell * (1.5 + w); vec4 v = modelViewMatrix * vec4(p, 1.); n = normalize(normalMatrix * normal); e = normalize(-v.xyz); gl_Position = projectionMatrix * v; }`,
        fragmentShader: `uniform float t, on, gain; uniform vec3 a, b; varying vec3 n, e; varying vec2 q; varying float w;
          void main() { float f = pow(abs(dot(normalize(n), normalize(e))), 1.6), s = .62 + .38 * sin(q.x * 4. + q.y * 13. - t * 29.), ends = smoothstep(.18, .34, q.y) * (1. - smoothstep(1.05, 1.32, q.y)); gl_FragColor = vec4(mix(b, a, f), clamp(f * s * ends * on * gain, 0., 1.)); }` }));
      m.frustumCulled = false; sword.add(m); return m;
    };
    flame(0.15, 0.09, 0x0a3d1c, 0x010a05, THREE.NormalBlending, 0.8).renderOrder = 3; // 外側の、どす黒い緑
    flame(0.085, 0.05, 0x2bff5a, 0x067a2a, THREE.AdditiveBlending, 1).renderOrder = 4;
    flame(0.036, 0.012, 0xd8ffc0, 0x3dff62, THREE.AdditiveBlending, 1.5).renderOrder = 5;
    const swordLight = new THREE.PointLight(0x35ff5c, 0, 9, 1.6); root.add(swordLight); // いつも置いておき、明るさだけ変える
    const READY = { at: V(-0.23, 0.27, 0.2), q: new THREE.Quaternion().setFromUnitVectors(UP, V(-0.3, 0.95, -0.12).normalize()) }, DONE = { at: V(-0.03, 0.3, 0.36), q: new THREE.Quaternion().setFromUnitVectors(UP, V(0.06, -0.1, 1).normalize()) };

    // ───────── 動き ─────────
    let phase = 0, time = 0, hitT = 9, speed = 0, steer = 0, hop = 0, hopV = 0;
    const footRun = p => { // 走りの足の軌道：接地して後ろへ蹴る → かかとを上げて前へ戻す
      if (p < 0.4) { const u = p / 0.4; return { z: lerp(0.27, -0.33, u), y: 0, pitch: u < 0.25 ? lerp(-0.35, 0, u * 4) : lerp(0, 0.75, (u - 0.25) / 0.75) }; }
      const u = (p - 0.4) / 0.6, e = u * u * (3 - 2 * u); return { z: lerp(-0.33, 0.27, e), y: Math.sin(Math.PI * Math.pow(u, 0.75)) * 0.3, pitch: lerp(1.15, -0.35, e) };
    };
    const ANKLE = 0.075;

    // ───────── モジャモジャの大男：身長は子供たちの約2倍。白いロープで駅の屋根からスイングする ─────────
    const man = (() => {
      const world = new THREE.Group(), g = new THREE.Group(), coatC = 0x2b2b33; world.visible = false; world.add(g); // g の原点は腰
      const tank = toon(0xf3f1ea), crimson = toon(0x641422), coat = toon(coatC, { side: THREE.DoubleSide }), coatDark = toon(0x3d3d48), leather = toon(0x3a2720), brass = toon(0xd9a93a), white = toon(0xffffff);
      const torso = new THREE.Group(); g.add(torso);
      // 体：タンクトップを、暗い紅色のズボンにしまい込んで、ベルトで締める
      const flat = m => { m.scale.z = 0.92; return m; };
      flat(lathe([[0, 0], [0.37, 0], [0.425, 0.13], [0.435, 0.28], [0.41, 0.42], [0.37, 0.54], [0.31, 0.62], [0.2, 0.68], [0, 0.68]], tank, torso));
      const belly = ball(0.41, tank, torso, 1.02, 0.76, 1); belly.position.set(0, 0.3, 0.17); // どーんと突き出たお腹
      flat(lathe([[0.21, 0.66], [0.325, 0.605], [0.28, 0.7], [0.17, 0.77], [0.13, 0.84], [0, 0.84]], skin, torso));
      both(s => { const st = ball(0.055, tank, torso, 1, 1.9, 0.6); st.position.set(s * 0.17, 0.655, 0.19); st.rotation.x = -0.7; const p = ball(0.15, tank, torso, 1.08, 0.72, 0.6); p.position.set(s * 0.15, 0.5, 0.29); }); // 肩ひもと、たるんだ胸
      flat(lathe([[0, -0.27], [0.27, -0.24], [0.37, -0.12], [0.392, 0.05], [0, 0.05]], crimson, torso)); flat(lathe([[0.38, -0.005], [0.402, 0], [0.404, 0.065], [0.385, 0.07]], leather, torso));
      { const b = mesh(new THREE.BoxGeometry(0.105, 0.085, 0.035), brass, torso); b.position.set(0, 0.03, 0.375); }
      // トレンチコート：お腹がつかえて前は閉まらない。上半身＋風にはためくすそ
      const OPEN = 0.86, up = mesh(new THREE.LatheGeometry([[0.462, 0.02], [0.48, 0.2], [0.468, 0.4], [0.435, 0.56], [0.345, 0.7], [0.21, 0.79]].map(p => new THREE.Vector2(...p)), 34, OPEN, Math.PI * 2 - OPEN * 2), coat, torso); up.scale.z = 0.95;
      both(s => { // えり、前の合わせ、ボタン、肩当て
        const lapel = mesh(new THREE.BoxGeometry(0.15, 0.36, 0.028), coatDark, torso); lapel.position.set(s * 0.335, 0.53, 0.275); lapel.rotation.set(-0.2, s * 0.75, s * -0.2); const col = mesh(new THREE.BoxGeometry(0.17, 0.15, 0.03), coat, torso); col.position.set(s * 0.2, 0.77, 0.14); col.rotation.set(-0.3, s * 0.7, s * -0.5);
        [0.3, 0.14].forEach(y => { const b = ball(0.024, leather, torso, 1, 1, 0.5); b.position.set(s * 0.385, y, 0.29); }); const ep = mesh(new THREE.BoxGeometry(0.2, 0.024, 0.11), coatDark, torso); ep.position.set(s * 0.36, 0.735, 0); ep.rotation.z = -s * 0.45;
      });
      const back = mesh(new THREE.TorusGeometry(0.19, 0.045, 10, 24, Math.PI), coat, torso); back.position.set(0, 0.78, -0.02); back.rotation.set(Math.PI / 2 + 0.2, 0, Math.PI);
      const CU = 34, CV = 12, tail = new THREE.PlaneGeometry(1, 1, CU, CV), tailM = mesh(tail, coat, torso); tailM.frustumCulled = false; tailM.children[0].frustumCulled = false;
      const flap = (t, wind, ahead = 1) => { // ahead：1＝前向き、-1＝うしろ向き（風は体の前へ抜ける）
        const p = tail.attributes.position; for (let j = 0; j <= CV; j++) for (let i = 0; i <= CU; i++) { const v = j / CV, a = OPEN + (Math.PI * 2 - OPEN * 2) * i / CU, edge = Math.abs(i / CU - 0.5) * 2, r = lerp(0.464, 0.64, v), wave = Math.sin(t * 11 - v * 5 + a * 2.3) * 0.06 + Math.sin(t * 17 - v * 7 + a * 4) * 0.03; p.setXYZ(j * (CU + 1) + i, Math.sin(a) * (r + v * wave * 1.6) + Math.sin(a) * edge * v * 0.12 * wind, 0.04 - v * 0.98 + v * v * 0.42 * wind, Math.cos(a) * r * 0.95 - Math.pow(v, 1.4) * ((ahead > 0 ? 0.62 : 0.2) * ahead * wind + wave * (1.3 + 0.9 * ahead))); } p.needsUpdate = true; tail.computeVertexNormals(); };
      flap(0, 0.5);

      // 頭：チリチリの縮れ毛が、モコモコにふくらんだかたまり。顔はまったく見えない
      const head = new THREE.Group(); head.position.set(0, 1.1, 0.03); head.scale.set(1.08, 1.2, 1.08); torso.add(head); torso.scale.set(1.2, 1, 1.2); // 胴を横と前後に太く
      {
        let seed = 77; const rr = (a, b) => a + (seed = (seed * 16807) % 2147483647) / 2147483647 * (b - a), sphere = i => { const y = rr(-1, 1), a = i * 2.39996, w = Math.sqrt(1 - y * y); return V(Math.cos(a) * w, y, Math.sin(a) * w); };
        const big = [[0, 0.13, -0.04, 0.33], [0.2, 0.05, -0.02, 0.24], [-0.2, 0.05, -0.02, 0.24], [0, 0, 0.1, 0.25], [0.15, -0.16, 0.1, 0.2], [-0.15, -0.16, 0.1, 0.2], [0, -0.22, 0.2, 0.22], [0, -0.4, 0.25, 0.16]]; // 髪の山、もみあげ、ヒゲ
        const lumps = []; big.forEach(([x, y, z, r]) => { lumps.push([V(x, y, z), r]); for (let i = 0; i < 15; i++) lumps.push([sphere(i).multiplyScalar(r * 0.86).add(V(x, y, z)), r * rr(0.28, 0.44)]); });
        const o = new THREE.Object3D(), c = new THREE.Color(), im = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.castShadow = true; m.frustumCulled = false; head.add(m); return m; };
        const fluff = im(new THREE.IcosahedronGeometry(1, 2), toon(0xffffff), lumps.length); lumps.forEach(([p, r], i) => { o.position.copy(p); o.rotation.set(0, 0, 0); o.scale.setScalar(r); o.updateMatrix(); fluff.setMatrixAt(i, o.matrix); fluff.setColorAt(i, c.setHSL(0.64, 0.08, rr(0.045, 0.075))); });
        // 縮れ毛1本：くるくる巻いた細いバネ。表面にびっしり植える
        const N = 1500, coil = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 22 }, (_, i) => { const u = i / 21, a = u * Math.PI * 2 * 2.6, r = 0.024 * (0.65 + 0.5 * Math.sin(u * Math.PI)); return V(Math.cos(a) * r, u * 0.1, Math.sin(a) * r); })), 30, 0.0062, 3);
        const curls = im(coil, toon(0x6a6a72), N); let k = 0, guard = 0;
        while (k < N && guard++ < 40000) {
          const [p, r] = lumps[Math.floor(rr(0, lumps.length - 0.001))], d = sphere(guard), at = d.clone().multiplyScalar(r * 0.97).add(p); if (lumps.some(([q, s]) => at.distanceTo(q) < s * 0.93)) continue; // 中に埋もれる所には植えない
          o.position.copy(at); o.quaternion.setFromUnitVectors(UP, d.add(V(rr(-0.7, 0.7), rr(-0.7, 0.7), rr(-0.7, 0.7))).normalize()); o.rotateY(rr(0, 6.28)); o.scale.set(rr(0.8, 1.5), rr(0.6, 1.25), rr(0.8, 1.5)); o.updateMatrix(); curls.setMatrixAt(k, o.matrix); curls.setColorAt(k++, c.setHSL(0.64, 0.07, guard % 5 === 0 ? 0.26 : rr(0.09, 0.19)));
        }
        curls.count = k;
      }
      const L1 = 0.43, L2 = 0.42, T1 = 0.6, T2 = 0.58;
      const arms = [-1, 1].map(s => { const upper = new THREE.Group(), fore = new THREE.Group(), hand = new THREE.Group(); g.add(upper, fore, hand); ball(0.165, coat, upper, 1.05, 1, 1); sleeve(0.162, 0.135, L1, coat, upper); sleeve(0.134, 0.115, L2 * 0.92, coat, fore); lathe([[0.116, L2 * 0.72], [0.134, L2 * 0.72], [0.136, L2 * 0.92], [0.114, L2 * 0.92]], coatDark, fore); bone(0.066, L2, skin, fore); ball(0.095, skin, hand, 1, 1.05, 0.9); ball(0.033, skin, hand, 1, 1.7, 1).position.set(-s * 0.06, 0.01, 0.03); return { s, upper, fore, hand }; });
      const legs = [-1, 1].map(s => { const thigh = new THREE.Group(), shin = new THREE.Group(), foot = new THREE.Group(); g.add(thigh, shin, foot); ball(0.2, crimson, thigh); sleeve(0.205, 0.148, T1, crimson, thigh); ball(0.147, crimson, shin); sleeve(0.147, 0.125, T2 * 0.92, crimson, shin); lathe([[0, T2 * 0.72], [0.132, T2 * 0.72], [0.128, T2 * 1.05], [0, T2 * 1.05]], leather, shin); ball(0.125, leather, foot, 0.9, 0.75, 1.75).position.set(0, -0.045, 0.075); return { s, thigh, shin, foot }; });

      // ロープ：手から屋根の鉄骨へ。左右の手で1本ずつ
      const ropes = [-1, 1].map(() => { const geo = new THREE.CylinderGeometry(0.026, 0.026, 1, 10); geo.translate(0, 0.5, 0); const m = mesh(geo, white, world), k = ball(0.085, white, world, 1.2, 0.7, 1.2); m.frustumCulled = m.children[0].frustumCulled = false; return { m, k }; });
      const stretch = (r, a, b) => { const d = a.distanceTo(b); r.m.visible = d > 0.05; if (r.m.visible) { aim(r.m, a, b); r.m.scale.set(1, d, 1); } };
      // 巨大な傘：閉じたまま、槍のように投げる。先は +Z、原点は持つ所。REACH＝持つ所から先端まで
      const REACH = 2.9, umbrella = (() => {
        const u = new THREE.Group(); u.visible = false; const cloth = toon(0x8f1d2e, { side: THREE.DoubleSide }), wood = toon(0x7a4a26), rod = (r0, r1, a, b, mat) => { const q = new THREE.CylinderGeometry(r0, r1, b - a, 16); q.rotateX(Math.PI / 2); const m = mesh(q, mat, u); m.position.z = (a + b) / 2; m.frustumCulled = false; return m; };
        const A = 64, B = 18, q = new THREE.PlaneGeometry(1, 1, A, B), p = q.attributes.position; for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) { const v = j / B, a = i / A * Math.PI * 2, r = (0.05 + 0.25 * Math.sin(v * 1.9) ** 0.9 * (1 - 0.22 * Math.exp(-(((v - 0.72) / 0.05) ** 2)))) * (1 + 0.2 * Math.abs(Math.sin(a * 4 + v * 1.4)) * Math.min(1, v * 4)); p.setXYZ(j * (A + 1) + i, -Math.cos(a) * r, Math.sin(a) * r, 2.35 - v * 3.2 - 0.1 * v * v * Math.abs(Math.sin(a * 4 + 1.4))); } q.computeVertexNormals(); mesh(q, cloth, u).frustumCulled = false; // たたんだ布のひだ
        const band = mesh(new THREE.TorusGeometry(0.255, 0.03, 8, 30), toon(0x5e1220), u); band.position.z = 0.05; const stud = ball(0.05, brass, u); stud.position.set(0, 0.28, 0.05);
        rod(0.012, 0.055, 2.3, REACH, toon(0xdfe5ee)); rod(0.075, 0.075, 2.2, 2.34, brass); rod(0.05, 0.05, -1.7, 0.4, toon(0x33333c)); rod(0.075, 0.075, -1.75, -1.25, wood); const hook = mesh(new THREE.TorusGeometry(0.24, 0.075, 12, 26, Math.PI * 1.1), wood, u); hook.rotation.set(0, Math.PI / 2, 0); hook.rotation.order = 'YXZ'; hook.rotation.set(0, -Math.PI / 2, Math.PI); hook.position.set(0, 0.24, -1.75); hook.rotation.z = Math.PI / 2; return u;
      })();
      const CYCLE = 36, HOLD = 0.8, LOW = 2.65, RISE = 1.9, SWAY = 2.2, /* 1回のスイングで進む距離（柱の間隔12mの倍数。長いほどゆったり）、ロープを握っている割合、いちばん低い所、振れ幅の高さ、前後の振れ幅 */ HOME = V(-2.1, 0, 2.9); let t = 0;
      return {
        group: world, body: g, umbrella, REACH, // umbrella：scene.add しておく。投げたあとの場所は、呼ぶ側が決める
        update(dt, travel, off, pin = null) { // travel=走った距離、off=本来の位置からのずれ（合流・離脱）、pin＝体をその高さに止めて、動きだけ見せる（図鑑用）
          t += dt; const along = (travel + HOME.z + off.z) / CYCLE + HOLD / 2, n = Math.floor(along), ph = along - n, side = n % 2 ? 1 : -1, q = clamp(ph / HOLD, 0, 1), r = clamp((ph - HOLD) / (1 - HOLD), 0, 1), fly = Math.sin(r * Math.PI);
          const shift = pin === null ? V() : V(HOME.x + off.x, LOW + off.y - pin, HOME.z + off.z), hookAt = m => V(HOME.x + off.x * 0.4 + (m % 2 ? 1 : -1) * 0.55, man.sky ? 24 : 7.35, pin === null ? m * CYCLE - travel : (m - along) * 3 + shift.z).sub(shift); /* pin のときは、ロープの先を頭の上の近くに置く */ // 柱の真上の鉄骨。踏切の上は、手を離して飛びこえる
          const now = hookAt(n), next = hookAt(n + 1);
          g.position.set(HOME.x + off.x + side * 0.28 * Math.cos(ph * Math.PI), LOW + off.y + (ph < HOLD ? RISE * (2 * q - 1) ** 2 : RISE + 0.43 * 4 * r * (1 - r)), HOME.z + off.z + Math.sin((ph - HOLD / 2) * Math.PI * 2) * SWAY); if (pin !== null) g.position.set(0, pin, 0);
          const swing = 0.78 * (1 - 2 * q), e = r * r * (3 - 2 * r), yaw = Math.PI * ((n % 2 ? 1 : 0) + e) + 0.3 * (n % 2 ? 1 - e : e), ahead = Math.cos(yaw); /* 持ち替えるたびに半回転ひねる：1回おきにこちらを向く */ g.rotation.set(ph < HOLD ? swing : lerp(-0.78, 0.78, e), side * 0.22 * Math.cos(ph * Math.PI) + yaw, side * -0.12 * Math.cos(ph * Math.PI)); g.updateMatrix(); const inv = g.matrix.clone().invert();
          torso.rotation.set(0.12 * fly, Math.sin(ph * 6.28) * 0.12, 0); torso.updateMatrix(); head.rotation.set(-g.rotation.x * (ph < HOLD ? 0.55 * ahead : 0.1), 0, Math.sin(t * 3) * 0.04);
          arms.forEach((A, i) => {
            const mine = A.s === side, w = mine ? 1 - smooth(HOLD, HOLD + 0.09, ph) : smooth(0.83, 0.95, ph), hook = mine ? now : next, sh = V(A.s * 0.4, 0.63, 0).applyMatrix4(torso.matrix), dir = hook.clone().applyMatrix4(inv).sub(sh).normalize();
            const rest = V(A.s * lerp(0.96, 1.08, fly), lerp(0.12, 0.62, fly), lerp(-0.34, 0.05, fly)), b = bend(sh, rest.lerp(sh.clone().addScaledVector(dir, 0.82), w), L1, L2, V(A.s, -0.2, -0.6)); aim(A.upper, sh, b.mid); aim(A.fore, b.mid, b.end); A.hand.position.copy(b.end); A.hand.quaternion.copy(A.fore.quaternion);
            const at = b.end.clone().applyMatrix4(g.matrix), R = ropes[i];
            if (mine) { if (ph < HOLD) stretch(R, at, now); else stretch(R, now.clone().lerp(at, 0.75 * (1 - r) ** 2).add(V(0, -0.5 * fly, 0)), now); } else stretch(R, at, at.clone().lerp(next, smooth(0.88, 0.985, ph))); // 離したロープは縮んで消え、次の手から新しいロープが飛ぶ
            R.k.visible = R.m.visible && (mine || ph > 0.975); R.k.position.copy(mine ? now : next);
          });
          legs.forEach(L => { const hip = V(L.s * 0.21, -0.12, 0), kick = L.s * Math.sin(t * 2.2) * 0.05, to = V(L.s * 0.23, lerp(-1.08, -1.0, q) + L.s * 0.07, lerp(0.42, -0.5, q) * ahead + L.s * 0.13 + kick).lerp(V(L.s * 0.34, -0.62 - L.s * 0.1, 0.16 + L.s * 0.16), fly); const b = bend(hip, to, T1, T2, V(L.s * 0.25, 0.1, 1)); aim(L.thigh, hip, b.mid); aim(L.shin, b.mid, b.end); L.foot.position.copy(b.end); L.foot.rotation.set(0.5 + 0.3 * q, L.s * 0.15, 0); });
          flap(t, 0.75 + 0.35 * fly, ahead);
        },
        // 投てき：side の側を向き、傘を槍のように振りかぶって投げる。drop=着地までの高さ(m)、dip=沈みこみ(m)、cock=振りかぶり、go=投げ切り（0〜1）、held=まだ持っている、wind=風
        // 傘の先で、コンコンと叩く：yaw＝体の向き、poke＝突き出し（0〜1）、nod＝うなずき、turn＝顔の向き、lift＝傘（0＝杖のように床へ、1＝まっすぐ前へ）
        tap(dt, x, z, yaw, { poke = 0, nod = 0, turn = 0, lift = 1 }) {
          t += dt; const br = Math.sin(t * 1.7) * 0.012; g.position.set(x, 1.02 + br, z); g.rotation.set(0, yaw, 0); torso.rotation.set(0.04 + 0.07 * poke, turn * 0.3, 0); torso.rotation.x += 0.1 * nod; torso.updateMatrix(); head.rotation.order = 'YXZ'; head.rotation.set(0.6 * nod, turn * 0.7, 0);
          const palm = V(); arms.forEach((A, i) => { const main = A.s > 0, sh = V(A.s * 0.4, 0.63, 0).applyMatrix4(torso.matrix), to = main ? V(A.s * 0.5, 0.36 + 0.08 * lift, 0.5 + 0.24 * poke) : V(A.s * 0.72, -0.02, 0.12), b = bend(sh, to, L1, L2, V(A.s, -0.6, -0.5)); aim(A.upper, sh, b.mid); aim(A.fore, b.mid, b.end); A.hand.position.copy(b.end); A.hand.quaternion.copy(A.fore.quaternion); if (main) palm.copy(b.end); ropes[i].m.visible = ropes[i].k.visible = false; });
          legs.forEach(L => { const hip = V(L.s * 0.21, -0.12, 0), b = bend(hip, V(L.s * 0.29, -0.9 - br, L.s * 0.08), T1, T2, V(L.s * 0.35, 0, 1)); aim(L.thigh, hip, b.mid); aim(L.shin, b.mid, b.end); L.foot.position.copy(b.end); L.foot.rotation.set(0, L.s * 0.25, 0); });
          g.updateMatrix(); umbrella.visible = true; umbrella.position.copy(palm).applyMatrix4(g.matrix); umbrella.rotation.set(0.5 * (1 - lift), yaw, 0, 'YXZ'); flap(t, 0.12, 1);
        },
        hurl(dt, side, x, z, { drop, dip, cock, go, held, wind }) {
          t += dt; g.position.set(x + side * (0.55 * go - 0.22 * cock * (1 - go)), 1.02 + drop - dip - 0.12 * cock - 0.06 * go, z); g.rotation.set(0, side * Math.PI / 2, 0); torso.rotation.set(-0.16 * cock * (1 - go) + 0.42 * go, side * (-0.55 * cock * (1 - go) + 0.5 * go), 0); torso.updateMatrix(); head.rotation.set(0.05 - 0.3 * go, -torso.rotation.y * 0.8, 0);
          const palm = V(); arms.forEach((A, i) => {
            const main = A.s === -side, sh = V(A.s * 0.4, 0.63, 0).applyMatrix4(torso.matrix), to = main ? V(A.s * 0.68, 0.5, 0.3).lerp(V(A.s * 0.7, 0.98, -0.42), cock).lerp(V(A.s * 0.25, 0.62, 1.05), go) : V(A.s * 0.62, 0.02, 0.2).lerp(V(A.s * 0.3, 0.86, 0.86), cock).lerp(V(A.s * 0.85, 0.2, -0.45), go);
            const b = bend(sh, to, L1, L2, V(A.s, main ? -0.5 : -0.2, -0.6)); aim(A.upper, sh, b.mid); aim(A.fore, b.mid, b.end); A.hand.position.copy(b.end); A.hand.quaternion.copy(A.fore.quaternion); if (main) palm.copy(b.end); ropes[i].m.visible = ropes[i].k.visible = false;
          });
          legs.forEach(L => { const ahead = L.s === side ? 1 : -1, hip = V(L.s * 0.21, -0.12, 0), b = bend(hip, V(L.s * 0.3, -0.9 + dip + 0.12 * cock + 0.06 * go, ahead * (0.12 + 0.42 * cock) - 0.35 * go), T1, T2, V(L.s * 0.35, 0, 1)); aim(L.thigh, hip, b.mid); aim(L.shin, b.mid, b.end); L.foot.position.copy(b.end); L.foot.rotation.set(ahead < 0 ? 0.35 * go : 0, L.s * 0.25, 0); });
          if (held) { g.updateMatrix(); umbrella.visible = true; umbrella.position.copy(palm.add(V(0, 0.24, 0))).applyMatrix4(g.matrix); umbrella.rotation.set(-0.05, side * Math.PI / 2, 0, 'YXZ'); }
          flap(t, wind, 1);
        },      };
    })();

    // ───────── 須根井（すねい）先生。スケボーの男：主人公たちと同じ彫りの真顔、ドレッド、サングラス、金歯、ジャラジャラの金銀、肩にラジカセ ─────────
    const skater = (() => {
      const S2 = options.skater2 !== false, SHX = 0.265, SHY = S2 ? 0.335 : 0.4; // S2：作り直した体と、にやけた顔（見本で前の体と比べるときだけ false）。SHX, SHY：肩の付け根
      const world = new THREE.Group(), R = new THREE.Group(), T = new THREE.Group(); world.visible = false; world.add(R); R.add(T);
      const flesh = toon(0x8f5a3e), real = new THREE.MeshStandardMaterial({ color: 0x86563d, roughness: 0.6 }), gold = toon(0xffc62e), silver = toon(0xe3e9f0), black = toon(0x23232b), white = toon(0xf8f7f3), red = toon(0xe31c28), dark = toon(0x15151a);
      const denim = cloth(0.07, g => { fill(g, '#5c80b4'); for (let i = 0; i < 128; i += 16) fill(g, 'rgba(190,215,245,.2)', i, 0, 5, 128); });
      const torus = (r, w, mat, parent, n = 28) => mesh(new THREE.TorusGeometry(r, w, 8, n), mat, parent, false);
      // スケボー
      const B = new THREE.Group(); R.add(B); const under = toon(0xff3d8b), grip = toon(0x2a2a30); { const d = roundBox(0.25, 0.024, 0.62, 0.011, under, B), top = roundBox(0.24, 0.01, 0.62, 0.004, grip, B, false); d.position.y = 0; top.position.y = 0.014; both(s => { const k = roundBox(0.25, 0.024, 0.2, 0.011, under, B), q = roundBox(0.24, 0.01, 0.2, 0.004, grip, B, false); [k, q].forEach((m, i) => { m.position.set(0, 0.03 + i * 0.014, s * 0.385); m.rotation.x = -s * 0.36; }); }); }
      const wheels = []; both(z => { roundBox(0.17, 0.03, 0.04, 0.01, silver, B).position.set(0, -0.038, z * 0.23); both(s => { const w = new THREE.Group(); w.position.set(s * 0.1, -0.058, z * 0.23); B.add(w); const m = mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.045, 18), toon(0xffd23a), w); m.rotation.z = Math.PI / 2; both(k => { const b = mesh(new THREE.BoxGeometry(0.047, 0.05, 0.012), dark, w, false); b.rotation.x = k * 0.78; }); wheels.push(w); }); });
      // 床屋の椅子と、パーマ待ちの黒いケープ（図鑑の立ち姿だけで出す）
      const CH = new THREE.Group(); CH.visible = false; R.add(CH); const chrome = toon(0xdfe5ec), seatM = toon(0x7a1f24), SEAT_Y = 0.58;
      { const base = mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.06, 32), chrome, CH); base.position.y = 0.03; const pole = mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.4, 20), chrome, CH); pole.position.y = 0.26;
        roundBox(0.56, 0.1, 0.52, 0.04, chrome, CH).position.set(0, SEAT_Y - 0.1, -0.02); roundBox(0.54, 0.12, 0.5, 0.05, seatM, CH).position.set(0, SEAT_Y, -0.02); // 座面
        const back = roundBox(0.52, 0.66, 0.1, 0.05, seatM, CH); back.position.set(0, SEAT_Y + 0.38, -0.3); back.rotation.x = -0.12; const rest = roundBox(0.28, 0.16, 0.1, 0.05, seatM, CH); rest.position.set(0, SEAT_Y + 0.86, -0.36); rest.rotation.x = -0.12; // 背もたれと、頭のせ
        both(s => { roundBox(0.08, 0.06, 0.44, 0.03, seatM, CH).position.set(s * 0.31, SEAT_Y + 0.22, 0.02); roundBox(0.03, 0.2, 0.03, 0.01, chrome, CH).position.set(s * 0.31, SEAT_Y + 0.1, 0.16); roundBox(0.03, 0.2, 0.03, 0.01, chrome, CH).position.set(s * 0.31, SEAT_Y + 0.1, -0.16); }); // ひじかけ
        const rod = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.42, 10), chrome, CH); rod.position.set(0, 0.36, 0.28); rod.rotation.x = 0.5; roundBox(0.4, 0.03, 0.16, 0.012, chrome, CH).position.set(0, 0.17, 0.42); } // 足のせ
      const CAPE = new THREE.Group(); CAPE.visible = false; T.add(CAPE); { const cloth = toon(0x1b1b21, { side: THREE.DoubleSide }), FIT = [[0.53, 0.11, 0.11, 0.11], [0.48, 0.25, 0.19, 0.19], [0.4, 0.36, 0.22, 0.23], [0.2, 0.37, 0.25, 0.21], [0.04, 0.37, 0.4, 0.2], [-0.08, 0.39, 0.68, 0.21], [-0.26, 0.4, 0.82, 0.23], [-0.5, 0.39, 0.86, 0.25], [-0.82, 0.4, 0.9, 0.28]] /* 高さ、横幅、前、後ろ（体の線：首→肩→胸→ひざの上→すね→すそ） */, geo = new THREE.LatheGeometry(FIT.map(([y]) => new THREE.Vector2(1, y)), 40), pos = geo.attributes.position; for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); let k = 0; while (k < FIT.length - 2 && y < FIT[k + 1][0]) k++; const [y0, w0, f0, b0] = FIT[k], [y1, w1, f1, b1] = FIT[k + 1], u = clamp((y - y0) / (y1 - y0), 0, 1), z = pos.getZ(i); pos.setX(i, pos.getX(i) * lerp(w0, w1, u)); pos.setZ(i, z * (z > 0 ? lerp(f0, f1, u) : lerp(b0, b1, u))); } geo.computeVertexNormals(); const m = mesh(geo, cloth, CAPE); /* 首から下を、体の線に沿って足先まで */ const band = torus(0.1, 0.022, white, CAPE); band.rotation.x = Math.PI / 2; band.position.y = 0.53; } // 首にはタオルを巻いて、すっぽり包む      // 体：白い長Tシャツの上に、黒い半袖
      const flat = m => { m.scale.z = 0.8; return m; };
      if (!S2) { flat(lathe([[0, -0.37], [0.31, -0.37], [0.315, -0.34], [0.295, -0.15], [0.27, -0.02], [0, -0.02]], white, T)); flat(lathe([[0, -0.15], [0.305, -0.15], [0.31, -0.12], [0.285, 0.1], [0.285, 0.3], [0.275, 0.4], [0.2, 0.485], [0.1, 0.52], [0, 0.52]], black, T)); }
      else { /* 作り直した体：なで肩から厚い胸へ、おなかで少しすぼまり、大きめのTシャツのすそがふわっと広がる。平たい筒にしない */ const torso = (pts, mat, k) => { const m = lathe(pts, mat, T); m.scale.z = k; return m; };
        torso([[0, -0.37], [0.17, -0.385], [0.245, -0.365], [0.262, -0.31], [0.25, -0.18], [0.228, -0.06], [0, -0.06]], white, 0.8); torso([[0, -0.17], [0.262, -0.175], [0.282, -0.15], [0.262, -0.06], [0.232, 0.05], [0.245, 0.15], [0.275, 0.25], [0.283, 0.31], [0.262, 0.37], [0.21, 0.425], [0.14, 0.47], [0.085, 0.5], [0, 0.51]], black, 0.74);
        { const chest = ball(0.2, black, T, 1.25, 0.8, 0.62); chest.position.set(0, 0.26, 0.04); } /* 胸の厚み */ { const tr = lathe([[0.15, 0.44], [0.11, 0.5], [0.078, 0.56], [0, 0.56]], real, T); tr.scale.z = 0.75; } /* 首の付け根の、なだらかな筋肉 */ }
      const nl = torus(0.095, 0.017, white, T); nl.rotation.x = Math.PI / 2; nl.position.y = 0.512; const neck = mesh(new THREE.CylinderGeometry(S2 ? 0.072 : 0.066, S2 ? 0.086 : 0.075, 0.27, 24), real, T, false); neck.position.y = 0.59;
      const joint = new THREE.Group(), LOOKS = { gaze: -1.6, jaw: 0.95, slick: true, hair: 0x0b0b0e, brow: '#140d0b', iris: '#5a3418', tint: '#a08371', lip: '#7d463a', gold: [1, -2, 4, 20, -30], flesh: real }, skull = makeHead({ ...LOOKS, gums: S2 ? 4 : 1, ...(S2 ? { grin: true } : {}) }), smile = skull.children[0].children[0], stern = mesh(skullGeo(LOOKS.jaw, 230, 300), new THREE.MeshStandardMaterial({ map: faceTexture(LOOKS), roughness: 0.6 }), skull.children[0], false); stern.visible = false; if (S2) { /* 立体の歯：上下とも片側4本。1本ずつ傾けず、全部を同じ弧に沿って曲げるので、段差もすき間も出ない。金歯は上下の犬歯 */
        const ivory = toon(0xfbf4e2), goldT = toon(0xffc21f), teeth = new THREE.Group(); smile.add(teeth);
        const bite = x => -0.166 + 8 * x * x, roof = x => -0.135 + 3 * x * x, base = x => -0.191 + 13 * x * x; // かみ合わせ、上の歯の根もと、下の歯の根もと（根もとは、くちびるの裏に隠れる）
        const arch = (x0, x1, lo, hi, front, back, mat, r) => { const w = x1 - x0, h = 0.022, m = roundBox(w, h, 0.01, r, mat, teeth, false), q = m.geometry.attributes.position; for (let i = 0; i < q.count; i++) { const x = (x0 + x1) / 2 + q.getX(i), v = q.getY(i) / h + 0.5; q.setXYZ(i, x, lerp(lo(x), hi(x), v), lerp(back, front, v) - 0.005 + q.getZ(i) - 4.2 * x * x); } q.needsUpdate = true; m.geometry.computeBoundingSphere(); }; // front, back：上端と下端の、前へ出る量
        [[[0.0145, 0.027, 0.039, 0.05], bite, roof, 0.2015, 0.197], [[0.0115, 0.0225, 0.0335, 0.0445], base, x => bite(x) - 0.0004, 0.1955, 0.187]].forEach(([xs, lo, hi, front, back]) => both(sd => xs.forEach((x1, i) => { const x0 = i ? xs[i - 1] : 0; arch(Math.min(sd * x0, sd * x1), Math.max(sd * x0, sd * x1), lo, hi, front, back, i === 2 ? goldT : ivory, 0.0022); })));
        { const g = new THREE.PlaneGeometry(0.17, 0.09, 24, 6), q = g.attributes.position; for (let i = 0; i < q.count; i++) { const x = q.getX(i); q.setXYZ(i, x, q.getY(i) - 0.16, 0.18 - 4.2 * x * x); } const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x2c070a })); teeth.add(m); } } // 口の奥の暗がり
      const shades = new THREE.Group(); skull.add(shades); joint.position.y = 0.535; T.add(joint); skull.position.y = 0.262; joint.add(skull);
      { // サングラス
        const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d'), g = c.createLinearGradient(0, 0, 64, 64); [[0, '#3a3f55'], [0.25, '#14151d'], [0.36, '#14151d'], [0.37, '#aebbd6'], [0.46, '#aebbd6'], [0.47, '#101118'], [0.54, '#101118'], [0.55, '#6f7b99'], [0.58, '#6f7b99'], [0.59, '#0c0c12'], [1, '#07070b']].forEach(([p, k]) => g.addColorStop(p, k)); c.fillStyle = g; c.fillRect(0, 0, 64, 64); const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; const lens = new THREE.MeshBasicMaterial({ map });
        both(s => { const q = new THREE.Group(); q.position.set(s * 0.068, 0, 0.285); q.rotation.set(-0.06, s * 0.2, -s * 0.04); shades.add(q); const egg = (w, h) => { const sh = new THREE.Shape(); for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2, x = w * Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.8, y = h * (Math.sin(a) > 0 ? 0.8 : 1.1) * Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.8; if (i) sh.lineTo(x, y); else sh.moveTo(x, y); } return sh; }, rim = new THREE.ExtrudeGeometry(egg(0.057, 0.04), { depth: 0.01, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 4 }); rim.translate(0, 0, -0.005); mesh(rim, dark, q, false); const lg = new THREE.ShapeGeometry(egg(0.052, 0.035)), uv = lg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 0.105 + 0.5, uv.getY(i) / 0.075 + 0.5); const l = new THREE.Mesh(lg, lens); l.position.z = 0.0118; q.add(l); mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(s * 0.125, 0.018, 0.27), V(s * 0.182, 0.016, 0.2), V(s * 0.212, 0.012, 0.1), V(s * 0.214, 0, -0.02)]), 20, 0.0085, 8), dark, shades, false); const e = torus(0.03, 0.0065, gold, skull); e.position.set(s * 0.212, -0.115, 0.005); e.rotation.y = 0.5; });
        roundBox(0.04, 0.016, 0.018, 0.007, dark, shades, false).position.set(0, 0.014, 0.297);
      }
      // ドレッド：細い束をたくさん。前髪はかき上げて頭の上にこぶが並び、横と後ろは頭の丸みに沿って、まとまって垂れる
      const THICK = 0.0195, SEG = 0.056, M = 12, HANG = 9, ELL = V(0.205, 0.285, 0.235), roots = [];
      for (let i = 0; i < 130; i++) { const y = 1 - (i + 0.5) / 130 * 1.4, a = i * 2.39996, w = Math.sqrt(1 - y * y), d = V(Math.cos(a) * w, y, Math.sin(a) * w); if ((d.z > 0.2 && d.y < 0.66) || (d.y < 0 && d.z > -0.15)) continue; roots.push({ d, bangs: d.z > 0.3 }); }
      for (let i = 0; i <= 14; i++) { const a = (i / 7 - 1) * 1.45, y = 0.66 - 0.3 * Math.abs(i / 7 - 1) ** 3, w = Math.sqrt(1 - y * y), d = V(Math.sin(a) * w, y, Math.cos(a) * w); roots.push({ d, bangs: d.z > 0.3 }); } // 生えぎわの列
      both(s => [[1.06, 0.5, 0.208], [1.12, 0.46, 0.243], [1.2, 0.42, 0.222], [1.3, 0.4, 0.25], [1.4, 0.36, 0.238], [1.5, 0.43, 0.25], [1.62, 0.36, 0.238], [1.74, 0.43, 0.25], [1.86, 0.36, 0.238]].forEach(([a, y, ear]) => { const w = Math.sqrt(1 - y * y); roots.push({ d: V(s * Math.sin(a) * w, y, Math.cos(a) * w), bangs: false, ear }); })); // ear：耳の高さで、顔の中心からどれだけ横を通るか // こめかみの列：耳の前に垂れて、耳を隠す
      const dreads = (() => { const geo = new THREE.CapsuleGeometry(THICK, SEG, 4, 8); geo.translate(0, SEG / 2, 0); const m = new THREE.InstancedMesh(geo, toon(0xffffff), roots.length * M), c = new THREE.Color(); roots.forEach((_, i) => { for (let k = 0; k < M; k++) m.setColorAt(i * M + k, c.setHSL(0.64, 0.1, 0.007 + 0.007 * (i % 3))); }); m.castShadow = true; m.frustumCulled = false; skull.add(m); return m; })();
      const o = new THREE.Object3D(), dir = V(), p = V(), nx = V(), e0 = V(), fall = V(), comb = (wind, t) => { roots.forEach(({ d, bangs, ear }, i) => { p.copy(d).multiply(ELL).multiplyScalar(bangs ? 1.03 : 1); const side = Math.sign(d.x) || 1, flat = Math.hypot(d.x, d.z), n = bangs ? M : HANG, shell = bangs ? 1.12 + 0.05 * (i % 3) : 1.03 + 0.025 * (i % 3), puff = ear ? 0.2 : 0.3 + 0.25 * Math.max(0, d.y); // puff：根元が外へふくらむ強さ
        for (let k = 0; k < M; k++) { const u = k / n;
          if (k >= n) { o.position.copy(p); o.scale.setScalar(0); o.updateMatrix(); dreads.setMatrixAt(i * M + k, o.matrix); continue; }
          if (!bangs) { const b = smooth(0, 0.4, u), sw = 0.05 * u; dir.set((d.x / flat + (d.z > 0 && !ear ? side * 0.4 : 0)) * lerp(puff, -0.16, b), lerp(0.1, -1, b), d.z / flat * lerp(puff, -0.16, b)).addScaledVector(wind, 0.6 * u); dir.x += Math.sin(t * 5.25 + i * 0.9 - k * 0.35) * sw; dir.z += Math.cos(t * 4.6 + i * 1.3 - k * 0.35) * sw; }
          else { e0.set(p.x / ELL.x ** 2, p.y / ELL.y ** 2, p.z / ELL.z ** 2).normalize(); const drop = smooth(-0.1, -0.24, p.z); fall.set(d.x * 0.35 * (1 - drop), lerp(0.05, -1, drop), lerp(-1, -0.25, drop)); if (drop < 1) fall.addScaledVector(e0, -Math.min(0, fall.dot(e0)) * (1 - drop)); dir.copy(d).lerp(fall.normalize(), k ? 1 : 0.35); }
          nx.copy(p).addScaledVector(dir.normalize(), SEG); const e = Math.hypot(nx.x / ELL.x, nx.y / ELL.y, nx.z / ELL.z); if (e < shell) nx.multiplyScalar(lerp(1, shell / e, k ? 1 : 0.6)); if (!bangs && !ear && nx.z > 0.03 && nx.y < 0.16 && Math.abs(nx.x) < 0.222) nx.x = side * 0.222; if (ear) nx.x = lerp(nx.x, side * ear, smooth(0.14, 0.05, nx.y)); // 顔にはかぶせない
          dir.copy(nx).sub(p); const L = dir.length(); o.position.copy(p); o.quaternion.setFromUnitVectors(UP, dir.normalize()); o.scale.set(1, L / SEG, 1); o.updateMatrix(); dreads.setMatrixAt(i * M + k, o.matrix); p.copy(nx); } }); dreads.instanceMatrix.needsUpdate = true; };
      // 首かざり：輪をつないだ鎖が、体のゆれに遅れて揺れる
      const shirtMs = T.children.filter(m => m.isMesh && m !== nl && m !== neck), probeRay = new THREE.Raycaster(), ribs = V(0, 0.2, 0), onShirt = (q, gap) => { if (!S2) return q; const dir = V(q.x, q.y + 0.5, q.z).sub(ribs), far = dir.length(); dir.normalize(); probeRay.set(ribs.clone().addScaledVector(dir, 2), dir.clone().negate()); const h = probeRay.intersectObjects(shirtMs, false)[0], out = h ? 2 - h.distance + gap : 0; return out > far ? ribs.clone().addScaledVector(dir, out).sub(V(0, 0.5, 0)) : q; }; T.updateMatrixWorld(true); // onShirt：鎖がTシャツに埋まらないように、体の表面の上へ出す
      const chain = (mat, r, w, D, A, n) => { const piv = new THREE.Group(); piv.position.y = 0.5; T.add(piv); let at = a => onShirt(V(A * Math.sin(a), 0.01 - D * (1 - Math.cos(a)) / 2, -0.09 + (S2 ? 0.3 : 0.355) * smooth(0.12, 0.42, (1 - Math.cos(a)) / 2)), r + 0.006); if (S2) { const loop = new THREE.CatmullRomCurve3(Array.from({ length: 28 }, (_, i) => at(i / 28 * Math.PI * 2)), true); loop.arcLengthDivisions = 400; n = 2 * Math.round(loop.getLength() / (r * 1.45) / 2); at = a => loop.getPointAt((a / (Math.PI * 2)) % 1); } /* 輪と輪の間が空かないように、道のりで等間隔に並べる */ const m = new THREE.InstancedMesh(new THREE.TorusGeometry(r, w, 6, 14), mat, n); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, q = at(a); o.position.copy(q); o.quaternion.setFromUnitVectors(V(1, 0, 0), at(a + 0.05).sub(q).normalize()); o.rotateX(i % 2 ? 0.95 : -0.55); o.scale.set(1.3, 0.85, 1); o.updateMatrix(); m.setMatrixAt(i, o.matrix); } m.frustumCulled = false; m.castShadow = true; piv.add(m); return piv; };
      const chains = [chain(gold, 0.021, 0.0085, 0.17, 0.125, 30), chain(silver, 0.016, 0.006, 0.27, 0.145, 46), chain(gold, 0.017, 0.0065, 0.36, 0.16, 54)];
      { const pd = new THREE.Group(); pd.position.set(0, -0.42, S2 ? 0.235 : 0.285); chains[2].add(pd); const d = mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.018, 28), gold, pd); d.rotation.x = Math.PI / 2; torus(0.06, 0.008, silver, pd).position.z = 0.012; const g = mesh(new THREE.OctahedronGeometry(0.034, 0), toon(0xeafcff), pd); g.position.z = 0.014; g.scale.z = 0.6; }
      const l1 = 0.31, l2 = 0.3, arms = [-1, 1].map(s => { const upper = new THREE.Group(), fore = new THREE.Group(), hand = new THREE.Group(); R.add(upper, fore, hand); if (!S2) { sleeve(0.068, 0.066, l1 * 0.95, white, upper); sleeve(0.108, 0.125, l1 * 0.68, black, upper); sleeve(0.066, 0.064, l2 * 0.8, white, fore); bone(0.036, l2, flesh, fore); }
        else { sleeve(0.082, 0.072, l1 * 0.95, white, upper); sleeve(0.118, 0.132, l1 * 0.62, black, upper); ball(0.105, black, upper, 1, 1.05, 1).position.y = 0.02; /* 肩の丸み：胴と腕をなめらかにつなぐ */ ball(0.074, white, fore, 1, 1, 1); /* ひじ */ sleeve(0.074, 0.064, l2 * 0.8, white, fore); bone(0.042, l2, flesh, fore); }
        [gold, silver, gold].forEach((m, i) => { const q = torus(0.052, 0.0095, m, fore); q.rotation.set(Math.PI / 2 + (i - 1) * 0.16, 0, 0); q.position.y = l2 * 0.82 + i * 0.021; }); if (!S2) { ball(0.056, flesh, hand, 1, 1.05, 0.85); ball(0.021, flesh, hand, 1, 1.8, 1).position.set(-s * 0.047, 0.012, 0.022); [-1, 0, 1].forEach(i => { const f = ball(0.019, flesh, hand, 1, 1.9, 1); f.position.set(i * 0.032, 0.058, 0); const r = torus(0.02, 0.0065, i ? gold : silver, hand, 14); r.position.set(i * 0.032, 0.048, 0); r.rotation.x = Math.PI / 2; }); }
        else { ball(0.05, flesh, hand, 1.05, 1.15, 0.62).position.y = 0.02; /* 手のひら */ const th = new THREE.Group(); th.position.set(-s * 0.042, 0.0, 0.02); th.rotation.set(0.3, 0, s * 0.7); hand.add(th); bone(0.016, 0.035, flesh, th); /* 親指 */ [-1.5, -0.5, 0.5, 1.5].forEach((i, k) => { const f = new THREE.Group(); f.position.set(i * 0.02, 0.07, 0); f.rotation.x = 0.45; hand.add(f); bone(0.0145, 0.03 + (k === 1 || k === 2 ? 0.01 : 0), flesh, f); if (k < 3) { const r = torus(0.017, 0.0055, k === 1 ? silver : gold, f, 14); r.position.y = 0.012; r.rotation.x = Math.PI / 2; } }); /* 指は4本、少し曲げる */ } return { s, upper, fore, hand }; });
      // ダボダボのデニム：すそが靴の上にたまる。赤いバッシュは、かかとの明かりがちらつく
      const h1 = 0.44, h2 = 0.42, lamps = [], legs = [-1, 1].map(s => { const thigh = new THREE.Group(), shin = new THREE.Group(), foot = new THREE.Group(); R.add(thigh, shin, foot); fit(sleeve(0.165, 0.15, h1, denim, thigh), 0.15); fit(lathe([[0, -0.15], [0.11, -0.12], [0.15, 0], [0.15, 0.12], [0.14, 0.2], [0.172, 0.26], [0.146, 0.295], [0.182, 0.33], [0.15, 0.36], [0.178, 0.395], [0.16, 0.42], [0, 0.42]], denim, shin), 0.15);
        const shoe = new THREE.Group(); shoe.scale.setScalar(1.25); shoe.position.set(0, 0.012, 0.05); foot.add(shoe); ball(0.078, red, shoe, 0.92, 0.75, 1.7).position.set(0, -0.012, 0.105); ball(0.074, white, shoe, 0.95, 0.62, 0.8).position.set(0, -0.018, 0.192); ball(0.08, white, shoe, 1.02, 0.28, 1.9).position.set(0, -0.052, 0.105); [0, 1, 2].forEach(i => { const l = mesh(new THREE.CapsuleGeometry(0.0065, 0.05, 4, 6), white, shoe, false); l.rotation.z = Math.PI / 2; l.position.set(0, 0.045 - i * 0.004, 0.09 + i * 0.027); }); both(k => { const l = new THREE.Mesh(new THREE.SphereGeometry(0.019, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff2030 })); l.position.set(k * 0.074, -0.045, 0.1); shoe.add(l); lamps.push(l); });
        return { s, thigh, shin, foot }; });
      { const w = new THREE.Group(); T.add(w); for (let i = 0; i < 15; i++) { const a = i / 14, q = torus(0.017, 0.0055, silver, w, 12); const z = lerp(0.14, -0.13, a); q.position.set(S2 ? -0.295 * Math.sqrt(1 - (z / 0.23) ** 2) - Math.sin(a * Math.PI) * 0.03 : -0.3 - Math.sin(a * Math.PI) * 0.05, -0.13 - Math.sin(a * Math.PI) * 0.24, z); q.rotation.set(i % 2 ? 1.2 : 0, 0.8, a * 3); } } // 腰の鎖
      // ラジカセ：スピーカーが拍に合わせてふくらみ、目盛りの明かりが踊る
      const BB = new THREE.Group(), cones = [], bars = []; BB.position.set(0.5, 0.69, 0); BB.rotation.set(0, 0.42, -0.1); T.add(BB); roundBox(0.66, 0.34, 0.17, 0.028, toon(0xc9d0da), BB); roundBox(0.62, 0.3, 0.02, 0.009, dark, BB, false).position.z = 0.082;
      both(s => { const q = new THREE.Group(); q.position.set(s * 0.205, -0.025, 0.094); BB.add(q); torus(0.093, 0.011, silver, q); const c = mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.012, 28), toon(0x3b3b46), q, false); c.rotation.x = Math.PI / 2; const d = mesh(new THREE.SphereGeometry(0.036, 16, 12), gold, q, false); d.scale.z = 0.5; d.position.z = 0.008; cones.push(q); mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 10), black, BB).position.set(s * 0.2, 0.21, 0).setY(0.205); });
      { roundBox(0.15, 0.1, 0.014, 0.006, toon(0x6d7686), BB, false).position.set(0, -0.055, 0.095); both(s => { const r = torus(0.02, 0.006, white, BB, 14); r.position.set(s * 0.034, -0.055, 0.105); }); const h = mesh(new THREE.CapsuleGeometry(0.018, 0.42, 4, 12), black, BB); h.rotation.z = Math.PI / 2; h.position.y = 0.3; const an = mesh(new THREE.CylinderGeometry(0.004, 0.006, 0.5, 8), silver, BB, false); an.position.set(0.36, 0.38, -0.05); an.rotation.z = -0.35; for (let i = 0; i < 7; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.07, 0.006), new THREE.MeshBasicMaterial({ color: [0x3dff62, 0x3dff62, 0xb8ff3d, 0xffe23d, 0xffa53a, 0xff5a3a, 0xff2a3a][i] })); b.geometry.translate(0, 0.035, 0); b.position.set((i - 3) * 0.021, 0.025, 0.096); BB.add(b); bars.push(b); } }
      const glints = [[skull, 0.022, -0.118, 0.3, 0.2], [chains[2], 0.04, -0.38, S2 ? 0.265 : 0.32, 0.24], [chains[0], -0.07, -0.13, S2 ? 0.25 : 0.29, 0.17], [skull, -0.08, 0.02, 0.32, 0.17]].map(([par, x, y, z, size], i) => { const k = sparkle(); k.position.set(x, y, z); if (i !== 1) k.material.color.setHex(i === 3 ? 0xffffff : 0xfff0b0); par.add(k); return { k, size }; });
      // 一斉射撃の武器：両手のミニガン、両肩の4連ロケットランチャー、背中の弾倉。どれも前（+Z）向きで、カットインのときだけ出る
      const arms2 = new THREE.Group(), steel = toon(0x4a505c), iron = toon(0x2c3038), olive = toon(0x5d6b3c), hot = c => new THREE.MeshBasicMaterial({ color: c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }); arms2.visible = false; T.add(arms2);
      const pipe = (r0, r1, len, mat, parent, z, line = true, n = 20) => { const g = new THREE.CylinderGeometry(r1, r0, len, n); g.rotateX(Math.PI / 2); const m = mesh(g, mat, parent, line); m.position.z = z; return m; };
      const guns = [-1, 1].map(s => {
        const g = new THREE.Group(), rotor = new THREE.Group(), flash = new THREE.Group(), star = sparkle(); g.position.set(s * 0.5, 0, 0.16); arms2.add(g); g.add(rotor, flash);
        roundBox(0.17, 0.19, 0.3, 0.03, steel, g).position.set(0, -0.03, 0.18); roundBox(0.1, 0.12, 0.2, 0.02, iron, g).position.set(s * 0.12, -0.05, 0.15); pipe(0.1, 0.1, 0.07, iron, g, 0.36); pipe(0.085, 0.07, 0.14, steel, g, 0.0); // 機関部、弾の入り口、モーター
        { const h = mesh(new THREE.TorusGeometry(0.085, 0.017, 8, 20, Math.PI), iron, g); h.rotation.y = Math.PI / 2; h.position.set(0, 0.045, 0.02); } // 握り
        for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2, b = pipe(0.0215, 0.0215, 0.66, steel, rotor, 0.7, true, 10); b.position.x = Math.cos(a) * 0.06; b.position.y = Math.sin(a) * 0.06; const e = pipe(0.0135, 0.0135, 0.012, dark, rotor, 1.03, false, 10); e.position.x = b.position.x; e.position.y = b.position.y; }
        [0.52, 0.76, 0.98].forEach(z => pipe(0.094, 0.094, 0.032, iron, rotor, z)); pipe(0.02, 0.02, 0.6, iron, rotor, 0.7, false);
        flash.position.z = 1.04; [[0.1, 0.62, 0xff7a1c, 0.75], [0.055, 0.42, 0xfff0a0, 1]].forEach(([r, l, c, a]) => { const q = new THREE.ConeGeometry(r, l, 12, 1, true); q.rotateX(Math.PI / 2); q.translate(0, 0, l / 2); const m = new THREE.Mesh(q, hot(c)); m.material.opacity = a; flash.add(m); }); star.material.color.setHex(0xffd27a); star.position.z = 0.06; flash.add(star); flash.visible = false;
        const belt = new THREE.CatmullRomCurve3([V(s * 0.16, 0.16, -0.36), V(s * 0.42, 0.02, -0.34), V(s * 0.72, -0.16, -0.08), V(s * 0.7, -0.12, 0.24), V(s * 0.62, -0.05, 0.31)]), links = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.013, 0.075, 3, 8), gold, 30), o2 = new THREE.Object3D(); for (let i = 0; i < 30; i++) { const u = i / 29, d = belt.getTangent(u); o2.position.copy(belt.getPoint(u)); o2.quaternion.setFromUnitVectors(UP, V(d.y, -d.x, 0.4 * d.x).addScaledVector(V(0, 0, 1), 0.3).normalize()); o2.updateMatrix(); links.setMatrixAt(i, o2.matrix); } links.castShadow = true; links.frustumCulled = false; arms2.add(links); // 給弾ベルト
        return { s, g, rotor, flash, star };
      });
      { const p = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.42, 24), olive, arms2); p.position.set(0, 0.2, -0.42); [-0.12, 0.12].forEach(y => { const q = mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.035, 24), iron, arms2); q.position.set(0, 0.2 + y, -0.42); }); }
      const RED2 = toon(0xe0281e), pods = [-1, 1].map(s => { // 肩のランチャー：背中から起き上がって、肩に載る
        const pivot = new THREE.Group(), box = new THREE.Group(); pivot.position.set(s * 0.43, 0.42, -0.2); arms2.add(pivot); box.position.set(0, 0.27, 0.22); pivot.add(box); roundBox(0.34, 0.34, 0.6, 0.03, olive, box); roundBox(0.36, 0.36, 0.07, 0.02, iron, box).position.z = 0.27; roundBox(0.36, 0.36, 0.07, 0.02, iron, box).position.z = -0.24; roundBox(0.09, 0.2, 0.1, 0.02, iron, pivot).position.set(0, 0.05, 0.12);
        const holes = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([a, b]) => { const h = new THREE.Group(); h.position.set(a * 0.078, b * 0.078, 0.31); box.add(h); const c = mesh(new THREE.CircleGeometry(0.064, 22), dark, h, false); c.position.z = 0.002; torus(0.066, 0.01, steel, h); const tip = pipe(0.05, 0.004, 0.13, RED2, h, 0.055); return { h, tip }; }); return { s, pivot, holes };
      });
      const holes = [0, 1, 2, 3].flatMap(i => [pods[1].holes[i], pods[0].holes[i]]); // 右左交互に撃つ
      const rockets = holes.map(() => { const g = new THREE.Group(); g.visible = false; world.add(g); pipe(0.05, 0.05, 0.34, white, g, 0); pipe(0.05, 0.003, 0.15, RED2, g, 0.245); [0, 1].forEach(i => { const f = mesh(new THREE.BoxGeometry(0.2, 0.012, 0.1), RED2, g); f.position.z = -0.14; f.rotation.z = i * Math.PI / 2; }); const q = new THREE.ConeGeometry(0.055, 0.55, 12, 1, true); q.rotateX(-Math.PI / 2); q.translate(0, 0, -0.44); g.add(new THREE.Mesh(q, hot(0xffa030))); return g; });
      const TR = 22, tracers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.022, 0.022, 1.5), hot(0xffd98a), TR); tracers.frustumCulled = false; tracers.visible = false; arms2.add(tracers);
      // 頭の真上の火炎放射器：背中の弾倉から腕が起き上がって、頭ごしに前を向く。炎は、玉がふくらみながら黄→だいだい→赤→すすと色を変えて飛んでいく
      const FLAME = { y: 0.94, tilt: 0.05, n: 160, life: 0.6 }, burner = new THREE.Group(), torch = new THREE.Group(), pilot = new THREE.Group(), mast = V(0, 0.36, -0.44); burner.position.copy(mast); arms2.add(burner); torch.position.set(0, FLAME.y, 0.2); torch.rotation.x = FLAME.tilt; burner.add(torch);
      { const post = roundBox(0.09, FLAME.y, 0.08, 0.02, iron, burner); post.position.y = FLAME.y / 2; both(q => { const r = mesh(new THREE.CylinderGeometry(0.015, 0.015, FLAME.y * 0.8, 10), steel, burner); r.position.set(q * 0.07, FLAME.y * 0.46, 0); }); const hinge = mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.2, 18), steel, burner); hinge.rotation.z = Math.PI / 2;
        roundBox(0.19, 0.17, 0.42, 0.03, olive, torch).position.z = 0; both(q => { const c = mesh(new THREE.CapsuleGeometry(0.075, 0.26, 6, 16), RED2, torch); c.rotation.x = Math.PI / 2; c.position.set(q * 0.155, 0.05, -0.04); pipe(0.079, 0.079, 0.03, iron, torch, 0.05).position.set(q * 0.155, 0.05, 0.05); }); // 本体と、赤い燃料ボンベ2本
        pipe(0.05, 0.05, 0.5, steel, torch, 0.42); [0.3, 0.38, 0.46, 0.54].forEach(z => pipe(0.072, 0.072, 0.03, iron, torch, z)); pipe(0.055, 0.105, 0.16, iron, torch, 0.72); pipe(0.085, 0.085, 0.012, dark, torch, 0.797, false); const lit = pipe(0.014, 0.014, 0.3, silver, torch, 0.66); lit.position.y = -0.105;
        const q = new THREE.ConeGeometry(0.026, 0.12, 10, 1, true); q.rotateX(Math.PI / 2); q.translate(0, 0, 0.06); pilot.add(new THREE.Mesh(q, hot(0x58a8ff))); pilot.position.set(0, -0.105, 0.81); torch.add(pilot); }
      const jet = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), FLAME.n), core = new THREE.Mesh((() => { const q = new THREE.ConeGeometry(0.16, 1.5, 14, 1, true); q.rotateX(-Math.PI / 2); q.translate(0, 0, 0.75); return q; })(), hot(0xfff0b0)), HEAT = [[0, 0xfffbe0], [0.16, 0xffe35a], [0.4, 0xff9a1e], [0.68, 0xf2440f], [0.88, 0x8a2412], [1, 0x3a2622]].map(([u, c]) => [u, new THREE.Color(c)]), tone = new THREE.Color(); jet.frustumCulled = false; for (let i = 0; i < FLAME.n; i++) jet.setColorAt(i, tone); jet.position.z = core.position.z = 0.8; torch.add(jet, core);
      let lit0 = 9, lit1 = 9, burning = false;
      const burn = (on, reach, lift) => { if (on && !burning) { lit0 = t; lit1 = 1e9; } if (!on && burning) lit1 = t; burning = on;
        const e = lift < 1 ? 1 - (1 - lift) ** 2 * Math.cos(lift * 5) : 1; burner.rotation.x = lerp(-2.7, 0, e); burner.scale.setScalar(0.001 + smooth(0, 0.3, lift)); pilot.visible = lift >= 1; pilot.scale.setScalar(0.8 + Math.random() * 0.5); core.visible = on; core.scale.set(0.8 + Math.random() * 0.5, 0.8 + Math.random() * 0.5, Math.min(1, (t - lit0) * 8) * (0.8 + Math.random() * 0.4)); let any = false;
        for (let i = 0; i < FLAME.n; i++) { const c = t / FLAME.life + i / FLAME.n, u = c - Math.floor(c), born = t - u * FLAME.life, h = Math.sin((Math.floor(c) * 7.3 + i) * 12.9898) * 43758.5453, r1 = h - Math.floor(h), r2 = (r1 * 57.31) % 1, r3 = (r1 * 131.7) % 1;
          if (born < lit0 || born > lit1) { o.position.set(0, 0, 0); o.scale.setScalar(0); } else { any = true; const w = 1 - (1 - u) ** 1.5, rad = (0.07 + 0.62 * w * (0.6 + reach / 14)) * (0.55 + 0.6 * r3) * (u > 0.82 ? 1 - (u - 0.82) / 0.18 : 1), a = r1 * Math.PI * 2, sp = 0.42 * w * r2; o.position.set(Math.cos(a) * sp, Math.sin(a) * sp + 0.5 * u * u, reach * w); o.scale.setScalar(rad); }
          o.quaternion.setFromAxisAngle(UP, r2 * 6 + t * 3); o.updateMatrix(); jet.setMatrixAt(i, o.matrix); const v = clamp(u + (r3 - 0.5) * 0.22, 0, 1); let q = 0; while (q < HEAT.length - 2 && v > HEAT[q + 1][0]) q++; jet.setColorAt(i, tone.lerpColors(HEAT[q][1], HEAT[q + 1][1], clamp((v - HEAT[q][0]) / (HEAT[q + 1][0] - HEAT[q][0]), 0, 1))); }
        jet.visible = any; jet.instanceMatrix.needsUpdate = true; jet.instanceColor.needsUpdate = true; };
      // 両脇のオートタレット：黒い円盤が飛んで着地し、足・柱・砲塔がバシャッと開いて、グレネードを左右交互に連射する
      const coal = toon(0x17181d), TURRET = { x: 1.0, z: 0.2, gap: 0.036, fly: 0.68, max: 40 }, turrets = [-1, 1].map(s => {
        const g = new THREE.Group(), post = new THREE.Group(), head = new THREE.Group(), drum = new THREE.Group(), tube = new THREE.Group(), flash = new THREE.Group(); R.add(g); g.visible = false; g.add(post, head);
        { const a = mesh(new THREE.CylinderGeometry(0.25, 0.28, 0.07, 32), coal, g), b = mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.035, 28), iron, g); a.position.y = 0.036; b.position.y = 0.085; const r = torus(0.215, 0.008, silver, g); r.rotation.x = Math.PI / 2; r.position.y = 0.073; }
        const lamp = new THREE.MeshBasicMaterial({ color: 0xff2a20 }); [0, 1, 2, 3].forEach(i => { const q = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), lamp), a = i * Math.PI / 2 + Math.PI / 4; q.position.set(Math.cos(a) * 0.262, 0.045, Math.sin(a) * 0.262); g.add(q); });
        const feet = [0, 1, 2, 3].map(i => { const p = new THREE.Group(); p.position.y = 0.055; p.rotation.y = i * Math.PI / 2 + Math.PI / 4; g.add(p); const q = new THREE.Group(); p.add(q); roundBox(0.07, 0.035, 0.24, 0.012, iron, q).position.z = 0.3; const t2 = roundBox(0.11, 0.05, 0.08, 0.015, coal, q); t2.position.set(0, -0.02, 0.42); return q; });
        mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.4, 18), steel, post).position.y = 0.2; mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 20), iron, post).position.y = 0.4;
        both(q => { roundBox(0.035, 0.2, 0.13, 0.012, iron, head).position.set(q * 0.15, 0.06, 0); }); const gun = new THREE.Group(); gun.position.y = 0.13; gun.rotation.x = -0.78; head.add(gun); // 砲身は、放物線の打ち出しに合わせて上を向く
        roundBox(0.23, 0.17, 0.2, 0.03, olive, gun).position.z = -0.13; gun.add(drum, tube, flash); pipe(0.135, 0.135, 0.17, coal, drum, 0.06, true, 24); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2, q = pipe(0.034, 0.034, 0.012, gold, drum, 0.15, false, 14); q.position.x = Math.cos(a) * 0.088; q.position.y = Math.sin(a) * 0.088; }
        pipe(0.062, 0.062, 0.36, steel, tube, 0.3); pipe(0.08, 0.08, 0.08, iron, tube, 0.47); pipe(0.056, 0.056, 0.012, dark, tube, 0.508, false); const eye = roundBox(0.09, 0.07, 0.09, 0.015, coal, gun); eye.position.set(0, 0.15, -0.08); const lens = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 10), lamp); lens.position.set(0, 0.15, -0.03); gun.add(lens);
        const q = new THREE.ConeGeometry(0.1, 0.34, 12, 1, true); q.rotateX(Math.PI / 2); q.translate(0, 0, 0.17); flash.add(new THREE.Mesh(q, hot(0xffb040))); const st = sparkle(); st.material.color.setHex(0xffd890); st.scale.setScalar(0.34); flash.add(st); flash.position.z = 0.5; flash.visible = false;
        return { s, g, feet, post, head, gun, drum, tube, flash, lamp, kick: 0, mouth: V() }; });
      const shells = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 18, 14), toon(0x08090c), TURRET.max); /* 黒い玉 */ shells.frustumCulled = false; shells.visible = false; world.add(shells);
      const tailGeo = new THREE.ConeGeometry(0.05, 0.6, 8, 1, true); tailGeo.rotateX(-Math.PI / 2); tailGeo.translate(0, 0, -0.35); const tails = new THREE.InstancedMesh(tailGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false }), TURRET.max); /* 白い煙の尾 */ tails.frustumCulled = false; shells.add(tails);
      let nades = [], due = 0, shotN = 0; const bursts = [], arc = (n, u, p) => p.lerpVectors(n.from, n.to, u).setY(lerp(n.from.y, n.to.y, u) + n.h * 4 * u * (1 - u)), p2 = V();
      const sentry = (dt, { place, open, shoot, target }) => { const spring = open < 1 ? 1 - (1 - open) ** 2 * Math.cos(open * 7) : 1; bursts.length = 0;
        turrets.forEach(q => { q.g.visible = place > 0; q.kick *= Math.exp(-dt * 26); q.g.position.set(q.s * lerp(0.3, TURRET.x, place), place < 1 ? 0.95 * (1 - place) + 0.9 * place * (1 - place) : 0, TURRET.z); q.g.rotation.set(1.15 * (1 - place ** 3), 0, q.s * (1 - place) * -0.4); // 面をこちらに見せて、床へ
          q.feet.forEach(p => p.scale.set(1, 1, 0.3 + 0.7 * spring)); q.post.scale.y = 0.001 + spring; q.post.visible = q.head.visible = open > 0; q.head.position.y = 0.08 + 0.4 * spring; q.head.scale.setScalar(0.25 + 0.75 * spring); q.head.rotation.y = (1 - smooth(0, 1, open)) * q.s * 4 + (shoot ? Math.sin(t * 9 + q.s) * 0.09 : 0); q.gun.position.z = -0.05 * q.kick; q.tube.position.z = -0.1 * q.kick; q.flash.visible = q.kick > 0.22; q.flash.scale.setScalar(1.1 + Math.random() * 0.8); if (shoot) q.drum.rotation.z += dt * 24; q.lamp.color.setHex(open >= 1 || Math.sin(t * 60) > 0 ? 0xff2a20 : 0x5a0c08); });
        world.updateMatrixWorld(true); turrets.forEach(q => q.tube.localToWorld(q.mouth.set(0, 0, 0.55)));
        if (shoot) { due += dt; while (due >= TURRET.gap) { due -= TURRET.gap; const q = turrets[shotN++ % 2]; q.kick = 1; if (nades.length < TURRET.max) nades.push({ u: due / TURRET.fly, from: q.mouth.clone(), to: target(shotN), h: 2.7 + Math.random() * 1.1 }); } } else due = 0;
        nades = nades.filter(n => { n.u += dt / TURRET.fly; if (n.u >= 1) bursts.push(n.to); return n.u < 1; }); shells.visible = nades.length > 0; shells.count = nades.length;
        nades.forEach((n, i) => { arc(n, n.u, o.position); arc(n, n.u + 0.02, p2); o.scale.setScalar(1.8); o.lookAt(p2); o.updateMatrix(); shells.setMatrixAt(i, o.matrix); o.scale.z = 1.5 * Math.min(1, n.u * 5); o.updateMatrix(); tails.setMatrixAt(i, o.matrix); }); tails.count = nades.length; shells.instanceMatrix.needsUpdate = tails.instanceMatrix.needsUpdate = true; };
      const muzzles = [V(), V()], tubes = holes.map(() => V()); let turnA = 0;
      const wind = V(), qt = new THREE.Quaternion(); let t = 0, land = 9, was = -1;
      const bling = [...chains], inside = (m, g) => { for (let q = m; q; q = q.parent) if (q === g) return true; return false; }; [T, ...arms.flatMap(A => [A.upper, A.fore, A.hand])].forEach(g => g.traverse(m => { if (m.isMesh && (m.material === gold || m.material === silver) && !inside(m, BB) && !inside(m, arms2) && !chains.some(c => inside(m, c))) bling.push(m); })); bling.push(shades, ...glints.map(g => g.k)); const jewels = on => bling.forEach(m => { m.visible = on; }); // 首かざり・腕輪・指輪・腰の鎖・サングラス（床屋で待つときは外す）
      return {
        group: world, skull, muzzles, tubes, rockets, turrets, bursts, // bursts：この瞬間に着弾したグレネードの場所。 muzzles：左右の銃口、tubes：ロケット8発の発射口（どちらも世界座標）、rockets：飛んでいく8発（場所は呼ぶ側が決める）
        reload() { nades = []; bursts.length = 0; due = shotN = 0; shells.visible = false; turrets.forEach(q => { q.g.visible = false; q.kick = 0; }); burning = false; lit0 = lit1 = 9e9; holes.forEach(h => { h.tip.visible = true; }); rockets.forEach(r => { r.visible = false; }); }, launch(i) { holes[i].tip.visible = false; },
        // 一斉射撃：side の側へ体ごと向けて仁王立ち。deploy 0〜1＝ランチャーが起き上がる、spin 0〜1＝銃身の回転、firing＝撃っている、kick＝ロケットの反動 0〜1
        arsenal(dt, side, x, z, { deploy, spin, firing, kick = 0, lift = 1, flame = false, reach = 7, turret = null }) { // lift 0〜1＝火炎放射器が頭の上へ起き上がる、flame＝火を噴いている、reach＝炎の届く距離（m）
          t += dt; const j = firing ? 1 : 0, r = () => (Math.random() - 0.5) * j; B.visible = true; CH.visible = CAPE.visible = false; jewels(true); R.position.set(x, 0, z); R.rotation.set(0, side * Math.PI / 2, 0); B.position.set(0, 0.1, 0); B.rotation.set(0, Math.PI / 2, 0); wheels.forEach(w => { w.rotation.x += 0; });
          BB.visible = false; arms2.visible = true; smile.visible = firing; stern.visible = !firing; shades.position.set(0, -0.03, 0.0105); shades.rotation.x = 0.013;
          T.position.set(r() * 0.012, 0.9 - 0.03 * kick, -0.03 * j - 0.05 * kick); T.rotation.set(0.05 - 0.05 * j - 0.1 * kick, r() * 0.012, r() * 0.015); T.updateMatrix(); joint.rotation.set(0.08 + 0.05 * j + r() * 0.02, r() * 0.02, 0);
          legs.forEach(L => { const hip = V(L.s * 0.11, -0.2, 0).applyMatrix4(T.matrix), b = bend(hip, V(L.s * 0.34, 0.19, L.s * 0.06), h1, h2, V(L.s * 0.55, 0.1, 1)); aim(L.thigh, hip, b.mid); aim(L.shin, b.mid, b.end); L.foot.position.copy(b.end); L.foot.rotation.set(0, L.s * 0.45, 0); });
          turnA += dt * 42 * spin; guns.forEach(G => { G.g.position.set(G.s * 0.5 + r() * 0.012, r() * 0.014, 0.16 - 0.03 * j * Math.random()); G.g.rotation.set(-0.03 + r() * 0.02, -G.s * 0.03, 0); G.rotor.rotation.z = G.s * turnA; G.flash.visible = firing; const q = 0.65 + Math.random() * 0.6; G.flash.scale.set(q, q, 0.6 + Math.random() * 0.9); G.star.scale.setScalar(0.5 + Math.random() * 0.45); G.star.material.rotation = t * 50; });
          arms.forEach((A, i) => { const sh = V(A.s * SHX, SHY, 0).applyMatrix4(T.matrix), p = guns[i].g.position, b = bend(sh, V(p.x, p.y + 0.125, p.z + 0.02).applyMatrix4(T.matrix), l1, l2, V(A.s, -0.1, -0.9)); aim(A.upper, sh, b.mid); aim(A.fore, b.mid, b.end); A.hand.position.copy(b.end); A.hand.quaternion.copy(A.fore.quaternion); });
          const up = deploy < 1 ? 1 - (1 - deploy) ** 2 * Math.cos(deploy * 5) : 1; pods.forEach(P => { P.pivot.rotation.x = lerp(-2.5, 0, up) - 0.12 * kick; P.pivot.scale.setScalar(0.001 + smooth(0, 0.3, deploy)); });
          burn(flame, reach, lift); if (turret) sentry(dt, turret);
          tracers.visible = firing; if (firing) for (let i = 0; i < TR; i++) { const s = i % 2 ? 1 : -1, d = 1.9 + Math.random() * 17; o.position.set(s * 0.5 + (Math.random() - 0.5) * 0.03 * d, (Math.random() - 0.5) * 0.03 * d, d); o.quaternion.identity(); o.scale.set(1, 1, 0.5 + Math.random()); o.updateMatrix(); tracers.setMatrixAt(i, o.matrix); } tracers.instanceMatrix.needsUpdate = true;
          chains.forEach((q, i) => { q.rotation.set(-0.05, 0, Math.sin(t * 38 - i) * 0.05 * j); }); lamps.forEach(l => l.scale.setScalar(0.9)); glints.forEach(({ k }, i) => k.scale.setScalar(i === 0 && firing ? 0.1 + 0.08 * Math.abs(Math.sin(t * 9)) : 0.001));
          world.updateMatrixWorld(true); guns.forEach((G, i) => G.g.localToWorld(muzzles[i].set(0, 0, 1.06))); holes.forEach((h, i) => h.h.localToWorld(tubes[i].set(0, 0, 0.1)));
          skull.getWorldQuaternion(qt).invert(); comb(wind.set(-side * (0.15 + 0.75 * j + 0.5 * kick), 0.2 * j, 0).applyQuaternion(qt), t);
        },
        stand(dt, look = null) { /* look：この場所（世界の座標）にいる相手の目を、身じろぎもせず見つめる */ // 図鑑の立ち姿：黒いケープをかけて床屋の椅子に座り、パーマの順番をぼんやり待つ
          arms2.visible = smile.visible = shells.visible = B.visible = BB.visible = false; turrets.forEach(q => { q.g.visible = false; }); stern.visible = CH.visible = CAPE.visible = true; jewels(false); rockets.forEach(r => { r.visible = false; }); shades.position.set(0, -0.03, 0.0105); shades.rotation.x = 0.013;
          t += dt; const br = look ? 0 : Math.sin(t * 1.3); R.position.set(0, 0, 0); R.rotation.set(0, 0, 0); T.position.set(0, SEAT_Y + 0.26 + 0.005 * br, 0.02); T.rotation.set(-0.16, 0, 0.02); T.updateMatrix(); joint.rotation.set(0.05 + 0.006 * br, 0.55, 0.03); /* 本人から見て左斜め前を、じっと見つめ続ける */ if (look) { const from = skull.getWorldPosition(V()), d = look.clone().sub(from); d.y -= 0.05 * d.length(); /* 上目づかいの分だけ、あごを引く */ joint.lookAt(joint.getWorldPosition(V()).add(d)); }
          legs.forEach(L => { const hip = V(L.s * 0.11, -0.2, 0).applyMatrix4(T.matrix), b = bend(hip, V(L.s * 0.13, 0.25, 0.46), h1, h2, V(L.s * 0.1, 1, 0.6)); aim(L.thigh, hip, b.mid); aim(L.shin, b.mid, b.end); L.foot.position.copy(b.end); L.foot.rotation.set(-0.2, L.s * 0.15, 0); });
          arms.forEach(A => { const sh = V(A.s * SHX, SHY, 0).applyMatrix4(T.matrix), to = V(A.s * 0.12, -0.16, 0.3).applyMatrix4(T.matrix), b = bend(sh, to, l1, l2, V(A.s * 0.15, -1, 0.2)); aim(A.upper, sh, b.mid); aim(A.fore, b.mid, b.end); A.hand.position.copy(b.end); A.hand.quaternion.copy(A.fore.quaternion); }); // 手はケープの中で、ひざの上に重ねる
          chains.forEach(q => { q.rotation.set(-0.05, 0, 0); }); cones.forEach(q => q.scale.setScalar(1));
          glints.forEach(({ k, size }, i) => { const f = Math.max(0, Math.sin(t * 2.6 + i * 1.9)) ** 6; k.scale.setScalar(0.001 + size * f); k.material.rotation = t + i; });
          world.updateMatrixWorld(true); skull.getWorldQuaternion(qt).invert(); comb(wind.set(0, 0, -0.05).applyQuaternion(qt), look ? 0 : t);
        },        ride(dt, x, z, hop, high = 1.1) { // high：ジャンプの高さ（m）。 hop：0〜1＝新幹線を飛び越えるジャンプの進み、-1＝地面
          B.visible = true; CH.visible = CAPE.visible = false; jewels(true); arms2.visible = shells.visible = false; smile.visible = S2; turrets.forEach(q => { q.g.visible = false; }); BB.visible = true; stern.visible = !S2; rockets.forEach(r => { r.visible = false; }); shades.position.set(0, -0.03, 0.0105); shades.rotation.x = 0.013; /* ずらしたサングラスの上から、にらむ（S2：金歯を見せて笑う） */
          t += dt; land += dt; if (was >= 0 && hop < 0) land = 0; was = hop; const air = hop >= 0, tuck = air ? Math.sin(hop * Math.PI) : 0, beat = Math.max(0, Math.sin(t * 10.5)) ** 2, dip = 0.2 * Math.exp(-land * 6) * Math.cos(land * 9), c = Math.cos(t * 1.5) * (1 - tuck);
          R.position.set(x + 0.3 * Math.sin(t * 1.5), air ? high * Math.pow(4 * hop * (1 - hop), lerp(1, 0.4, clamp((high - 1.1) / 3, 0, 1))) : 0, z + 0.25 * Math.sin(t * 0.9)); R.rotation.set(0, 0.2 * c + (air ? smooth(0.05, 0.95, hop) * Math.PI * 2 : 0), -0.11 * c);
          B.position.set(0, 0.1 - tuck * 0.1, 0); B.rotation.set(air ? -0.25 * Math.cos(hop * Math.PI) : 0, 0, air ? smooth(0.08, 0.7, hop) * Math.PI * 2 : 0); wheels.forEach(w => { w.rotation.x += dt * 60; });
          T.position.set(0.02, 1.0 - Math.max(-0.05, dip) - beat * 0.035 + tuck * 0.08, 0); T.rotation.set(0.1 + beat * 0.03, -2.6 + 0.12 * Math.sin(t * 1.1), 0.05 * Math.sin(t * 5.25)); T.updateMatrix(); joint.rotation.set(beat * 0.1 - 0.04, -0.32 + 0.3 * Math.sin(t * 0.8), 0.1 * Math.sin(t * 5.25));
          legs.forEach(L => { const hip = V(L.s * 0.11, -0.2, 0).applyMatrix4(T.matrix), f = V(0.02, 0.19 + tuck * 0.3, L.s * 0.26), b = bend(hip, f, h1, h2, V(-1, 0.15, L.s * 0.6)); aim(L.thigh, hip, b.mid); aim(L.shin, b.mid, b.end); L.foot.position.copy(b.end); L.foot.rotation.set(0, -1.95 - L.s * 0.25, 0); });
          arms.forEach(A => { const sh = V(A.s * SHX, SHY, 0).applyMatrix4(T.matrix), to = (A.s > 0 ? V(0.72, 0.62, 0.14) : S2 ? V(-0.5 - tuck * 0.05, 0.02 + 0.07 * Math.sin(t * 5.25) + tuck * 0.35, 0.3) : V(-0.58 - tuck * 0.05, 0.2 + 0.09 * Math.sin(t * 5.25) + tuck * 0.35, 0.24)).applyMatrix4(T.matrix), b = bend(sh, to, l1, l2, V(0, -1, 0)); aim(A.upper, sh, b.mid); aim(A.fore, b.mid, b.end); A.hand.position.copy(b.end); A.hand.quaternion.copy(A.fore.quaternion); });
          chains.forEach((q, i) => { q.rotation.set(-0.05 - 0.1 * beat - tuck * 0.35, 0, Math.sin(t * 5.25 - 0.7 - i * 0.5) * 0.13); }); cones.forEach(q => q.scale.setScalar(1 + beat * 0.09)); bars.forEach((b, i) => { b.scale.y = 0.25 + 0.75 * Math.abs(Math.sin(t * (6 + i * 1.3) + i * 2)); }); lamps.forEach((l, i) => { const on = Math.sin(t * 17 + (i >> 1) * 2.4) > 0.1; l.material.color.setHex(on ? 0xff3040 : 0x5a0a10); l.scale.setScalar(on ? 1.35 : 0.9); });
          glints.forEach(({ k, size }, i) => { const f = Math.max(0, Math.sin(t * 2.6 + i * 1.9)) ** 6; k.scale.setScalar(0.001 + size * f); k.material.rotation = t + i; });
          world.updateMatrixWorld(true); skull.getWorldQuaternion(qt).invert(); comb(wind.set(0, tuck * 1.6, -0.25).applyQuaternion(qt), t);
        },
      };
    })();

    const duo = {
      skater, // スケボーの男。scene.add(duo.skater.group) して、duo.skater.ride(dt, x, z, hop) で動かす
      man, // 大男。duo.root とは別に scene.add(duo.man.group) して、duo.man.update(dt, 走った距離, ずれ) で動かす
      kit: { toon, sparkle, mesh, ball, lathe, bone, sleeve, bend, aim, skin, realSkin, skullGeo, faceTexture }, // ほかのファイルでも同じ質感を使えるように
      root, cart, trunk, deck: DECK.y + 0.02, tag, pusher, rider, owl, rat, frontZ: DECK.z1 + 0.025, speed: 0, steer: 0,
      agape: { on: false, at: V(), t: 0 }, // ネズミのあんぐり：at=浮いている所、t=固まってからの時間（秒）
      macho: { on: false, at: V(), side: 1, pump: 0, stop: 0 }, // フクロウの変身：pump=ニュッと伸び上がる、stop=片手を突き出す（どれも 0〜1）
      aiki: { on: false, at: V(), side: 1, guard: 0, flow: 0 }, // 押す子の合気道：at=立つ所、side=相手の来る側、guard=構え（0〜1）、flow=下から受けて空へ流す（0〜1）
      strike: { on: 0, swing: 0, star: -1 /* 傷の星が光りはじめてからの秒数。-1 は光らない */ }, sword, // 木刀：on=構え（0〜1）、swing=振り下ろし（0〜1）
      smash(power = 1) { hitT = 0; hopV = 1.9 * power; rat.vel.add(V(-0.8, 2.8, 2.4).multiplyScalar(power)); },
      setHead(who, object) { const k = duo[who].skull; k.clear(); k.add(object); },
      update(dt) {
        dt = Math.min(dt, 0.05); time += dt; hitT += dt;
        speed += (duo.speed - speed) * (1 - Math.exp(-dt * 5)); steer += (duo.steer - steer) * (1 - Math.exp(-dt * 9));
        const s = clamp(speed, 0, 1), jolt = Math.exp(-hitT * 7);
        phase = (phase + dt * (0.6 + 2.9 * speed) * clamp(speed * 8, 0, 1)) % 1;
        const w = phase * Math.PI * 2, step = Math.sin(w * 2);

        // カート：ガタガタ揺れ＋ぶつかった衝撃
        cart.position.set(0, Math.abs(Math.sin(time * 31)) * 0.012 * s + jolt * 0.05, -jolt * 0.09 * Math.cos(hitT * 30));
        cart.rotation.set(Math.sin(time * 23) * 0.012 * s + jolt * 0.12 * Math.cos(hitT * 24), steer * 0.22, Math.sin(time * 19) * 0.013 * s - steer * 0.1);
        cart.updateMatrix(); wheels.forEach(k => { k.rotation.x += dt * speed * 34; }); tag.wave(time, s);

        // 押す少年
        const P = pusher, lean = lerp(0.16, 0.5, s) + jolt * 0.12;
        P.group.rotation.y = steer * 0.22;
        P.torso.position.set(0, lerp(0.655, 0.6, s) + step * 0.028 * s + Math.sin(time * 2.4) * 0.004 * (1 - s), lerp(-1.03, -1.2, s));
        P.torso.rotation.set(lean, Math.sin(w) * 0.16 * s, Math.sin(w) * 0.05 * s - steer * 0.1);
        P.neck.rotation.set(-lean * 0.82 + step * 0.05 * s, -Math.sin(w) * 0.13 * s + steer * 0.2, 0);
        P.torso.updateMatrix();
        P.legs.forEach((L, i) => {
          const r = footRun((phase + i * 0.5) % 1), hip = V(L.s * 0.082, -0.04, 0).applyMatrix4(P.torso.matrix);
          P.joint(L, hip, V(L.s * lerp(0.11, 0.085, s), ANKLE + r.y * s, P.torso.position.z + lerp(L.s * 0.05, r.z, s)), V(L.s * 0.12, 0, 1));
          L.foot.rotation.set(r.pitch * s, L.s * 0.12, 0);
        });
        const inv = P.group.rotation.y;
        P.arms.forEach(A => { // 手はいつも持ち手の上
          const sh = V(A.s * 0.158, P.dim.torso * 0.8, 0).applyMatrix4(P.torso.matrix);
          const grip = V(A.s * 0.25, HANDLE.y + 0.012, HANDLE.z).applyMatrix4(cart.matrix).applyAxisAngle(UP, -inv);
          P.joint(A, sh, grip, V(A.s * 0.8, -0.7, -0.35)); A.hand.rotation.set(0.35, 0, 0);
        });

        // 合気道：カートを離れて半身に構え、下から受けて頭の上へ流し、片手を空へ向けて残心
        P.group.position.set(0, 0, 0);
        if (duo.aiki.on) {
          const { at, side, guard: g, flow: f } = duo.aiki, up = smooth(0, 0.45, f), out = smooth(0.4, 1, f), sink = Math.sin(clamp(f / 0.5, 0, 1) * Math.PI);
          P.group.position.copy(at); P.group.rotation.y = side * lerp(Math.PI / 2, -0.2, smooth(0.1, 0.9, f)); // 相手の側から、正面へ向き直る
          P.torso.position.set(-side * 0.05 * out, lerp(0.62, 0.54, g) - sink * 0.07 - out * 0.03, 0); P.torso.rotation.set(0.06 + sink * 0.14 - 0.08 * out, side * lerp(0, -0.35, g * (1 - f)), side * 0.13 * out); P.neck.rotation.set(-0.06 - 0.24 * up, side * (lerp(0, 0.3, g * (1 - f)) - 0.42 * out), -side * 0.1 * out); P.torso.updateMatrix(); // 最後は、流した先の空をにらむ
          P.legs.forEach(L => { const lead = L.s === -side; P.joint(L, V(L.s * 0.082, -0.04, 0).applyMatrix4(P.torso.matrix), V(L.s * lerp(lerp(0.1, 0.17, g), lead ? 0.3 : 0.36, out), ANKLE, lerp(lead ? 1 : -1, lead ? 0.6 : -0.3, out) * lerp(0.02, 0.2, g)), V(L.s * lerp(0.3, lead ? 0.9 : 0.4, out), 0, 1)); L.foot.rotation.set(0, L.s * lerp(0.4, 0.8, out), 0); });
          P.arms.forEach(A => { const lead = A.s === -side, sh = V(A.s * 0.158, P.dim.torso * 0.8, 0).applyMatrix4(P.torso.matrix); // lead：流す先の側の手
            const to = (lead ? V(A.s * 0.18, 0.62, 0.1).lerp(V(A.s * 0.02, 0.98, 0.42), g) : V(A.s * 0.18, 0.6, 0.08).lerp(V(A.s * 0.07, 0.72, 0.3), g)).lerp(lead ? V(A.s * 0.26, 1.3, 0.34) : V(A.s * 0.24, 1.24, 0.36), up).lerp(lead ? V(A.s * 0.72, 1.3, 0.2) : V(A.s * 0.58, 0.56, 0.24), out); // 下から受けて、両手で頭の上へ送り、片手を空へ残す
            P.joint(A, sh, to, V(A.s * 0.6, -0.9 + 0.7 * up, -0.1)); A.hand.rotation.set(lerp(-1.1, lead ? -0.4 : -0.9, up), 0, -A.s * (lead ? 0.7 : 1.5) * out); });
        }
        // フクロウ：足をせわしなく回し、体ははずむ。頭だけは高さがほとんどぶれない
        const O = owl; O.phase = (O.phase + dt * (1 + 3.9 * speed) * clamp(speed * 8, 0, 1)) % 1;
        const ow = O.phase * Math.PI * 2, bob = Math.sin(ow * 2) * 0.022 * s, up = Math.sin(clamp(hitT / 0.45, 0, 1) * Math.PI) * 0.16;
        O.group.rotation.set(0, steer * 0.22, -steer * 0.12);
        O.body.position.set(0, lerp(0.4, 0.38, s) + bob + up, 0); O.body.rotation.set(lerp(0.08, 0.5, s), Math.sin(ow) * 0.14 * s, Math.sin(ow) * 0.1 * s);
        O.head.position.set(0, lerp(0.76, 0.71, s) + bob * 0.2 + up, lerp(0.03, 0.15, s));
        O.head.rotation.set(0, lerp(Math.sin(time * 0.9) * 0.9, -Math.pow(Math.max(0, Math.sin(time * 0.8)), 6) * 1.1, s), Math.sin(time * 1.3) * 0.08); // ときどき2人の方を見る
        O.wings.forEach(W => { W.w.rotation.set(lerp(0, 0.35, s), 0, W.s * (0.08 + s * (0.42 + Math.sin(ow * 2) * 0.16) + up * 7)); });
        O.body.updateMatrix();
        O.legs.forEach((L, i) => {
          const r = footRun((O.phase + i * 0.5) % 1), hip = V(L.s * 0.075, -0.13, 0).applyMatrix4(O.body.matrix), b = bend(hip, V(L.s * 0.07, 0.018 + r.y * 0.42 * s + up * 0.8, r.z * 0.55 * s), 0.14, 0.14, V(0, 0, 1));
          aim(L.thigh, hip, b.mid); aim(L.shin, b.mid, b.end); L.toes.position.copy(b.end); L.toes.rotation.x = r.pitch * s;
        });

        // フクロウの変身：突然ムキムキになって、片手で相手を止める
        const X = O.macho, mo = duo.macho, big = mo.on && mo.pump > 0; O.body.visible = !big; O.legs.forEach(L => { L.thigh.visible = L.shin.visible = L.toes.visible = !big; }); X.group.visible = big; O.group.position.set(1.12, 0, 0.25); O.head.scale.setScalar(1);
        if (mo.on) {
          O.group.position.copy(mo.at); O.group.rotation.set(0, mo.side * Math.PI / 2, 0); O.head.rotation.set(0, 0, 0); O.head.position.z = 0.06; O.body.rotation.set(0.05, 0, 0);
          if (big) {
            const back = u => { u = clamp(u, 0, 1) - 1; return 1 + 3.2 * u * u * u + 2.2 * u * u; }, k = mo.stop, tall = lerp(0.26, 1, back(mo.pump)), wide = lerp(0.3, 1, smooth(0.3, 1, mo.pump)), /* 顔はそのまま、体だけが先に縦へニュッと伸び、遅れて横に太くなる */ hip = lerp(0.93, 0.84, k);
            X.group.scale.set(wide, tall, wide); X.muscles.forEach(q => q.m.scale.copy(q.s).multiplyScalar(lerp(0.5, 1, back((mo.pump - q.delay * 0.9) / 0.5))));
            X.torso.position.set(0, hip, 0); X.torso.rotation.set(lerp(-0.06, 0.12, k), 0.42 * k, 0); X.torso.updateMatrix();
            X.legs.forEach(L => { const b = bend(V(L.s * 0.13, -0.05, 0).applyMatrix4(X.torso.matrix), V(L.s * lerp(0.27, 0.32, k), 0.05, lerp(0, L.s > 0 ? -0.3 : 0.22, k) * 1), 0.45, 0.42, V(L.s * 0.5, 0, 1)); aim(L.thigh, V(L.s * 0.13, -0.05, 0).applyMatrix4(X.torso.matrix), b.mid); aim(L.shin, b.mid, b.end); L.toes.position.copy(b.end).setY(0.035); L.toes.rotation.y = L.s * 0.35; });
            X.arms.forEach(A => { const lead = A.s < 0, sh = V(A.s * 0.44, 0.74, 0).applyMatrix4(X.torso.matrix), up = V(A.s * 0.64, 0.07, 0.1).applyMatrix4(X.torso.matrix), to = lead ? V(-0.14, 1.42, 0.68) : V(0.4, hip + 0.08, 0.06);
              const b = bend(sh, up.lerp(to, k), 0.36, 0.36, V(A.s, lead ? -0.1 - k : -0.1, lead ? 0 : -0.4 * k)); aim(A.upper, sh, b.mid); aim(A.fore, b.mid, b.end); A.hand.position.copy(b.end); A.fingers.scale.setScalar(lead ? lerp(0.35, 1, k) : 0.35); A.hand.scale.setScalar(lead ? 1 + 0.25 * k : 1); });
            O.head.scale.setScalar(lerp(1, 1.12, mo.pump)); O.head.position.copy(V(0, 1.06, 0.05).applyMatrix4(X.torso.matrix)).multiply(X.group.scale);
          }
        }

        // ネズミ：後ろ向きのままリードに引っ張られ、足をかいて踏ん張る。地面すれすれで、ときどき足がつく
        const M = rat, REACH = 1, hk = M.hook.clone().applyMatrix4(cart.matrix), air = clamp(speed * 1.3, 0, 1);
        const goal = V(lerp(-0.72, -0.82, air) + Math.sin(time * 4.3) * 0.08 * air, 0, lerp(-0.2, -0.52, air) + Math.sin(time * 3.1) * 0.07 * air).add(hk); goal.y = lerp(0.16, 0.25 + Math.sin(time * 9.7) * 0.05 + Math.sin(time * 5.1) * 0.05, air);
        if (!M.pos) M.pos = goal.clone();
        M.vel.addScaledVector(goal.sub(M.pos), 90 * dt).multiplyScalar(Math.exp(-dt * 6)); M.pos.addScaledVector(M.vel, dt);
        const pull = M.pos.clone().sub(hk); if (pull.length() > REACH) M.pos.copy(hk).add(pull.setLength(REACH));
        M.pos.y = Math.max(0.16 + 0.03 * air, M.pos.y); const roll = clamp(hitT / 0.6, 0, 1);
        M.group.position.copy(M.pos);
        M.group.rotation.set((-0.34 + Math.sin(time * 11.3) * 0.09) * air, Math.PI + 0.4 + (Math.sin(time * 6.9) * 0.24 + 0.2) * air, Math.sin(time * 8.7) * 0.2 * air + (1 - Math.pow(1 - roll, 2)) * Math.PI * 2 * air); // おしりから引かれて、頭が下がる
        M.head.rotation.set((-0.35 + Math.sin(time * 13) * 0.08) * air, Math.sin(time * 1.1) * 0.35 * (1 - air) + Math.sin(time * 7) * 0.15 * air, 0);
        M.face.color.setRGB(lerp(1, 0.86, air), lerp(1, 0.95, air), lerp(1, 1.12, air)); // 血の気が引く
        M.skull.morphTargetInfluences[0] = lerp(0.1, 0.95 + Math.sin(time * 33) * 0.2, air); // あごをガクガクさせて絶叫
        M.ears.forEach(e => { e.rotation.x = (-0.4 + Math.sin(time * 27) * 0.12) * air; });
        M.legs.forEach(({ l, s: q, i }) => l.rotation.set(Math.PI + ((i < 2 ? -0.75 : -0.1) + Math.sin(time * 38 + i * 2.4) * 0.65) * air, 0, q * lerp(-0.1, -0.32, air))); // 逃げる向きへ必死に足をかく
        M.tail(u => V((1 - air) * u * u * 0.12 + Math.sin(time * 14 - u * 5) * 0.1 * u * air, lerp(-0.08 - Math.min(u, 0.3) * 0.2, -0.03 + Math.sin(u * 2.2) * 0.34, air), lerp(-0.18 - u * 0.4, -0.18 - Math.sin(u * 3.0) * 0.17, air))); // しっぽは風にあおられて立つ
        const ag = duo.agape; M.flood.visible = !ag.on;
        if (ag.on) { // 時が止まったように固まり、あごだけがゆっくり落ちていく。耳は風圧でうしろへ
          M.pos.copy(ag.at); M.vel.set(0, 0, 0); M.group.position.copy(ag.at); M.group.rotation.set(-0.05, Math.PI + 0.92, 0.1); M.head.rotation.set(-0.06, 0, -0.06);
          M.skull.morphTargetInfluences[0] = lerp(0.1, 2.5, smooth(0.08, 0.5, ag.t)) + Math.sin(ag.t * 70) * 0.03; M.face.color.setRGB(0.82, 0.93, 1.12);
          M.ears.forEach((e, i) => { e.rotation.x = -0.75 + Math.sin(ag.t * 85 + i) * 0.16; }); M.legs.forEach(({ l, s: q, i }) => l.rotation.set(Math.PI + (i < 2 ? -1.2 : 0.5), 0, -q * 0.7));
        }
        M.group.updateMatrix(); M.head.updateMatrix();
        if (!ag.on) M.tears.forEach(({ s: q, flow }) => { // 目の下のふちから噴き出す
          const at = (x, y, z) => V(x, y, z).multiplyScalar(M.inner.scale.x).applyMatrix4(M.head.matrix).applyMatrix4(M.group.matrix), eye = at(q * 0.084, -0.034, 0.205), dir = at(q * 0.084 + q * 0.95, -0.034 - 0.1, 0.205 + 0.5).sub(eye).normalize().multiplyScalar(lerp(0.4, 1.15, air));
          flow(eye, dir, dt, speed, lerp(0.75, 1.1, air), time + q);
        });
        const end = V(0, 0.2, 0).applyMatrix4(M.group.matrix), slack = Math.max(0, REACH * 0.94 - hk.distanceTo(end));
        M.leash(u => hk.clone().lerp(end, u).add(V(0, (-slack * 0.35 + Math.sin(time * 60) * 0.006 * air) * Math.sin(u * Math.PI), 0))); // ピンと張って細かく震える
        { const GAP = 0.055, now = duo.strike.star, all = now - GAP * 6 - 0.05, g = all < 0 ? 0 : Math.min(1, all / 0.025) * Math.exp(-Math.max(0, all - 0.025) * 9); // GAP：次の星へ届くまでの秒数。g：7つそろった最後のひと光り
          (rider.skull.userData.stars || []).forEach((k, i) => { const a = now - i * GAP, f = a < 0 ? 0 : Math.min(1, a / 0.025) * Math.exp(-Math.max(0, a - 0.025) * 13); k.visible = now >= 0 && a >= 0; if (!k.visible) return; k.scale.setScalar(0.05 + 0.17 * f + 0.05 * g); k.material.color.setRGB(1, 0.86 + 0.14 * Math.max(f, g), 0.82 + 0.18 * Math.max(f, g)); k.material.rotation = 0.5 * a; });
          const w = rider.skull.userData.trail; if (w) { const u = clamp(now / GAP, 0, 6), i = Math.min(5, Math.floor(u)), end = lerp(w.at[i], w.at[i + 1], u - i); w.lines.forEach(({ m, a }, n) => { m.visible = now > 0; m.geometry.setDrawRange(0, Math.round(end * w.SEG) * 48); m.material.opacity = Math.min(1, a * (1 + 1.3 * g)); }); } } // 赤い光が、星から星へ走ってつながる
        (rider.skull.userData.glints || []).forEach(({ k, size }, i) => { const f = Math.pow(Math.max(0, Math.sin(time * 1.9 - i * 0.35)), 8) + Math.exp(-hitT * 4) * 0.9; k.scale.setScalar(size * (0.1 + 0.3 * f)); k.material.rotation = time * 0.25; if (duo.strike.on > 0) { k.scale.setScalar(size * (0.1 + 0.24 * duo.strike.on) * (duo.strike.star > -0.1 ? 0.25 : 1)); /* 傷の星が光る間は、眼鏡はひかえめ */ k.material.color.setRGB(1 - 0.65 * duo.strike.on, 1, 1 - 0.5 * duo.strike.on); } else k.material.color.set(0xffffff); }); // 眼鏡のきらめき。ぶつかると強く光る
        // トランクの上の少年：体育座りのまま、衝撃でぽんと浮く
        hopV -= dt * 13; hop += hopV * dt; if (hop < 0) { hop = 0; hopV = 0; }
        const R = rider, by = SEAT + 0.115 + hop + Math.abs(Math.sin(time * 31 - 0.7)) * 0.01 * s, bz = -0.13;
        R.torso.position.set(0, by, bz); R.torso.rotation.set(0.05 - jolt * 0.15 + Math.sin(time * 15) * 0.012 * s, 0, steer * 0.12);
        const { on, swing } = duo.strike; R.torso.rotation.y = on * lerp(-0.28, 0.16, swing); R.torso.rotation.x += on * lerp(-0.08, 0.16, swing);
        R.neck.rotation.set(-0.03 + jolt * 0.4 * Math.cos(hitT * 16) + Math.sin(time * 27) * 0.022 * s, Math.sin(time * 0.7) * 0.1 * (1 - s), Math.sin(time * 17) * 0.03 * s + steer * 0.16);
        R.neck.rotation.y -= R.torso.rotation.y; R.neck.rotation.x -= on * lerp(-0.08, 0.16, swing); R.torso.updateMatrix();
        sword.visible = on > 0.01; flameTime.value += Math.max(dt, on > 0 ? 1 / 90 : 0); flameOn.value = on;
        sword.position.lerpVectors(READY.at, DONE.at, swing).add(V(0, by, bz)); sword.quaternion.slerpQuaternions(READY.q, DONE.q, swing); sword.scale.set(1 + swing * 0.8, Math.max(0.01, on * (1 + swing * 1.3)), 1 + swing * 0.8); /* 振り下ろすと刀身が伸びる */ sword.updateMatrix();
        swordLight.intensity = on * (2.6 + Math.sin(flameTime.value * 40) * 0.5); swordLight.position.set(0, 0.6, 0.1).applyMatrix4(sword.matrix).applyMatrix4(cart.matrix);
        R.legs.forEach(L => {
          const hip = V(L.s * 0.075, -0.03, 0.02).applyMatrix4(R.torso.matrix);
          R.joint(L, hip, V(L.s * 0.072, by - 0.045 + hop * 0.15, bz + 0.27), V(L.s * 0.06, 1, 0.1)); L.foot.rotation.set(-hop * 1.2, L.s * 0.1, 0);
        });
        R.arms.forEach(A => { // すねの前で手を組む
          const sh = V(A.s * 0.142, R.dim.torso * 0.78, 0).applyMatrix4(R.torso.matrix);
          R.joint(A, sh, V(A.s * 0.036, by + 0.12 + A.s * 0.012, bz + 0.325).lerp(V(0, A.s < 0 ? 0.2 : 0.07, 0).applyQuaternion(sword.quaternion).add(sword.position), on), V(A.s, -0.45, 0)); A.hand.rotation.set(0.2, -A.s * 0.6, 0);
        });
      },
    };
    duo.update(0);
    return duo;
  }

  window.KagoModel = { create, DEFAULTS };
})();
