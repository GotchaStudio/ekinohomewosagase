/* ボス戦：ヤマタノオロチワワ。暴走新幹線の横っ腹を突き破って、チワワの頭が8つ出てくる

   使い方：
     const boss = KagoBoss.create(THREE, { scene, stage, duo, fx, just, graze });
     boss.begin()                    登場シーンから始める
     boss.update(dt, real, v)        毎フレーム（dt=ゲーム内の時間、real=実時間）
     boss.press(px, py)              クリック。px, py は画面の真ん中からのずれ（ピクセル）
     boss.aim(nx)                    カーソルの横位置（-1〜1）
     boss.camera(cam, k, tall)       ボス戦の間のカメラ。k＝揺れの強さ
     boss.on / boss.x / boss.flow    戦闘中か、主人公たちの横位置、走る速さの倍率
   流れ（phase）：intro 登場 → demo お手本（ヨダレ柱をよけると床が溶ける／黄金柱はスローで止まってジャストを待ち、クリックで打ち返す） → ready「ここをクリック」 → fight（新幹線の向こうから柱を取り出して投げてくる。ヨダレ柱2本はマウスの左右でよける、3本目の黄金柱はジャストで打ち返す。当たった頭は気絶）
     → topple 全頭気絶で勝手に吹っ飛び、行く手に落ちる → wall 障壁が迫る → brace 寸前でスロー、クリック待ち → final みんなの一撃で粉砕 → end そのまま止まって締め */
(function () {
  'use strict';

  function create(THREE, { scene, stage, duo, fx, just: JUST, graze: GRAZE }) {
    // ───────── 手ざわりの調整はここ ─────────
    const T = {
      brick: 8, bites: 3,              // レンガ壊しの長さ（秒）、そのあとに続けて来る頭突きの数
      ready: 0.9, gap: [1.3, 0.9],     // 攻撃に切り替わってから最初の頭突きまで、続けて来る頭突きの間隔（はじめ→最後、秒）
      wind: 1.3, lunge: 0.66,         // 頭突きの溜め、飛んでくる時間（秒）
      lastWind: 2, more: 3, again: 4,  // 一斉攻撃の溜め、その前のレンガ壊しを速度不足のとき何秒のばすか、一斉攻撃を外したあとのレンガ壊し（秒）
      stub: [0.62, 0.42], reach: 5.4,  // 柱が降ってくる間隔（はじめ→最後、秒）、左右に動ける幅（m）
      start: 120, need: 3, up: 20, hurt: 40, scratch: 15, line: 200, fast: 300, max: 9999, boost: 1.5, bite: 0.2, // fast＝見た目の速さとメーターの針が振り切れる速度（これより上は数字だけ伸びる）、boost＝line から先は1回の加速で何倍になるか、bite＝速いときは頭突きで何割減るか
      // 速度（km/h）：はじめ、何本壊すごとに、いくつ上がるか、頭突きを食らうと、かすると、押し切れる線、上限。0になっても敗北
      calm: 3.4,                       // 余韻の長さ（秒）
      toss: 0.8, back: 0.3,            // 頭が柱を放ってから届くまで、打ち返した柱が頭に当たるまで（秒）
      fly: 1.8, near: 12, hitAt: 0.85, end: 2.8, // 全頭気絶して吹っ飛ぶ長さ（秒）、障壁がここまで迫ったら止まってクリック待ち（m）、クリックから最後の一撃が当たるまで、当たってから締めまで（秒）
      fetch: 0.8, windS: 0.6, lob: 1.05, splash: 1.8, gapS: 0.15, gapG: 0.5, // 新幹線の向こうから柱を取り出す長さ、ヨダレ柱の溜め、ヨダレ柱が落ちてくるまで（秒）、当たる幅（m）、次の柱までの間（ヨダレ／黄金のあと、秒）
      points: { just: 1000, dodge: 300, hit: -200 }, // 点数：黄金柱を打ち返す、ヨダレ柱をよける、柱をくらう
    };
    const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), lerp = (a, b, u) => a + (b - a) * u, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), rnd = (a, b) => a + Math.random() * (b - a);
    const smooth = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); }, ease = u => 1 - Math.pow(1 - clamp(u, 0, 1), 3), both = f => { f(-1); f(1); };
    const { toon, sparkle } = duo.kit;

    // ───────── 太めの黒ふち（インスタンスにも使える） ─────────
    const line = new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { w: { value: 0.035 } },
      vertexShader: 'uniform float w; void main() { vec4 p = vec4(position, 1.); vec3 n = normal;\n#ifdef USE_INSTANCING\np = instanceMatrix * p; n = mat3(instanceMatrix) * n;\n#endif\np = modelViewMatrix * p; p.xyz += normalize(normalMatrix * n) * w; gl_Position = projectionMatrix * p; }',
      fragmentShader: 'void main() { gl_FragColor = vec4(.23, .14, .19, 1.); }' });
    const mesh = (geo, mat, parent, outline = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; if (outline) m.add(new THREE.Mesh(geo, line)); parent.add(m); return m; };
    const BALL = new THREE.SphereGeometry(1, 28, 20), ball = (mat, parent, x, y, z, sx, sy = sx, sz = sx, outline = true) => { const m = mesh(BALL, mat, parent, outline); m.position.set(x, y, z); m.scale.set(sx, sy, sz); return m; };
    const basic = color => new THREE.MeshBasicMaterial({ color });

    // ───────── 暴走新幹線：3両。真ん中の車両を軸に、前後が少し遅れて曲がる ─────────
    const rig = new THREE.Group(); rig.visible = false; scene.add(rig);
    const cars = stage.makeCars(); cars.forEach(c => { c.rotation.order = 'YXZ'; rig.add(c); }); const [front, mid, back] = cars;

    // ───────── チワワの頭：まるい額、飛び出た目、でかい耳。眉と眉間は主人公たちと同じ険しさ ─────────
    const FUR = [[0xd9a066, 0xf8e8c8], [0x2e2629, 0xc98648], [0xf4ead8, 0xffffff], [0x8a5736, 0xe9cfa6], [0xe0b27c, 0xfff2da], [0x6f6872, 0xd8d2d6], [0xc46f3c, 0xf7dcb8], [0x4a3328, 0xd9a878]];
    const ivory = toon(0xfff6dc), gum = toon(0xd8606c), tongueM = toon(0xf08a96), black = toon(0x17131a), mouthM = basic(0x4a0a14), white = toon(0xffffff), crease = basic(0x4a2a24), pink = toon(0xeaa49a), bump = toon(0xf2716a), S = 1.42;
    const makeHead = i => {
      const g = new THREE.Group(), h = new THREE.Group(); h.scale.setScalar(S); g.add(h); rig.add(g);
      const fur = toon(FUR[i][0]), pale = toon(FUR[i][1]); ball(fur, h, 0, 0.05, 0, 1.02, 0.98, 0.94);
      both(s => { ball(pale, h, s * 0.44, -0.36, 0.5, 0.42, 0.36, 0.4); });
      ball(pale, h, 0, -0.27, 0.92, 0.4, 0.26, 0.5); ball(black, h, 0, -0.13, 1.4, 0.15, 0.11, 0.1); ball(white, h, -0.05, -0.08, 1.49, 0.035, 0.022, 0.015, false);
      ball(mouthM, h, 0, -0.42, 0.78, 0.33, 0.2, 0.42, false);
      const tooth = (par, x, y, z, r, l, dir) => { const c = mesh(new THREE.ConeGeometry(r, l, 10), ivory, par, false); c.position.set(x, y + dir * l / 2, z); if (dir < 0) c.rotation.x = Math.PI; };
      { const lip = mesh(new THREE.TorusGeometry(0.36, 0.055, 10, 26, Math.PI), gum, h, false); lip.rotation.x = Math.PI / 2; lip.scale.set(1, 1.22, 1); lip.position.set(0, -0.43, 0.9); } // めくれた歯茎
      [-62, -40, -22, -7, 7, 22, 40, 62].forEach(d => { const a = d * Math.PI / 180, fang = Math.abs(d) === 40; tooth(h, 0.36 * Math.sin(a), -0.44, 0.9 + 0.44 * Math.cos(a), fang ? 0.075 : 0.05, fang ? 0.34 : 0.15, -1); });
      const jaw = new THREE.Group(); jaw.position.set(0, -0.46, 0.42); h.add(jaw); ball(pale, jaw, 0, -0.1, 0.42, 0.34, 0.15, 0.5); ball(gum, jaw, 0, -0.01, 0.44, 0.29, 0.09, 0.42, false);
      const tongue = new THREE.Group(); tongue.position.set(0, 0.06, 0.2); jaw.add(tongue); ball(tongueM, tongue, 0, 0, 0.36, 0.19, 0.055, 0.42, false);
      [-58, -34, -12, 12, 34, 58].forEach(d => { const a = d * Math.PI / 180, fang = Math.abs(d) === 34; tooth(jaw, 0.29 * Math.sin(a), 0.02, 0.44 + 0.4 * Math.cos(a), fang ? 0.06 : 0.042, fang ? 0.25 : 0.12, 1); });
      // しわ：額に3本、眉間に2本、鼻すじに3本
      const onSkull = (x, y, k = 1.015) => { const d = V(x, y, Math.sqrt(Math.max(0.02, 1 - x * x - y * y))); return V(d.x * 1.02 * k, d.y * 0.98 * k + 0.05, d.z * 0.94 * k); }, wr = (pts, r) => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 18, r, 6), crease, h, false);
      [0.62, 0.72, 0.81].forEach((y, k) => wr([-1, -0.5, 0, 0.5, 1].map(q => onSkull(q * (0.36 - k * 0.05), y - 0.05 * (1 - q * q))), 0.014)); both(s => wr([0.34, 0.44, 0.54].map((y, k) => onSkull(s * (0.07 + 0.015 * k), y)), 0.02));
      [0, 1, 2].forEach(k => wr([-1, 0, 1].map(q => V(q * (0.17 + k * 0.03), -0.02 - k * 0.055 - Math.abs(q) * 0.03, 1.0 + k * 0.1 - q * q * 0.06)), 0.015));
      const irises = [], open = new THREE.Group(), shut = new THREE.Group(); h.add(open, shut);
      both(s => { // 目：左右がちょっと外を向いた、飛び出た目玉
        ball(white, h, s * 0.46, 0.17, 0.66, 0.37);
        const e = new THREE.Group(); e.position.set(s * 0.46, 0.17, 0.66); e.rotation.set(0.04, s * 0.2, 0); open.add(e); const iris = basic(0x5a2f16); irises.push(iris); ball(iris, e, 0, 0, 0.2, 0.2, 0.2, 0.19, false); ball(basic(0x0a0608), e, 0, 0, 0.29, 0.115, 0.115, 0.11, false); ball(basic(0xffffff), e, -0.07, 0.08, 0.37, 0.042, 0.042, 0.02, false);
        const lid = mesh(new THREE.SphereGeometry(0.4, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.4), fur, open); lid.position.set(s * 0.46, 0.17, 0.66); lid.rotation.set(0.5, 0, s * 0.38);
        const brow = ball(black, h, s * 0.43, 0.56, 0.86, 0.33, 0.085, 0.11); brow.rotation.set(-0.3, s * 0.35, s * 0.42);
        both(k => { const x = mesh(new THREE.CapsuleGeometry(0.05, 0.42, 4, 8), black, shut, false); x.position.set(s * 0.48, 0.17, 1.03); x.rotation.set(0, s * 0.3, k * 0.8); }); // のびたときの×目
      });
      shut.visible = false;
      const ears = [-1, 1].map(s => { const e = new THREE.Group(); e.position.set(s * 0.6, 0.62, -0.1); h.add(e); const o = mesh(new THREE.ConeGeometry(0.6, 1.5, 24), fur, e); o.scale.z = 0.3; o.position.y = 0.58; const n = mesh(new THREE.ConeGeometry(0.44, 1.16, 20), pink, e, false); n.scale.z = 0.27; n.position.set(0, 0.5, 0.1); return { s, e }; });
      const lump = new THREE.Group(); lump.position.set(0.22, 0.95, 0.25); h.add(lump); ball(bump, lump, 0, 0.12, 0, 0.27, 0.32, 0.27); both(k => { const b = mesh(new THREE.BoxGeometry(0.34, 0.09, 0.02), ivory, lump, false); b.position.set(0, 0.2, 0.26); b.rotation.set(-0.35, 0, k * 0.78); }); lump.scale.setScalar(0.001); // たんこぶと、ばんそうこう
      const gleam = sparkle(); gleam.position.set(-0.46, 0.2, 1.15); gleam.material.color.setHex(0xff5030); h.add(gleam); gleam.scale.setScalar(0.001);
      return { g, h, jaw, tongue, ears, irises, open, shut, lump, gleam, fur };
    };
    // 破れた穴：黒い口と、外へめくれた鉄板
    const makeHole = () => { const o = new THREE.Group(); const d = new THREE.Mesh(new THREE.CircleGeometry(1.02, 26), basic(0x120c10)); o.add(d); for (let k = 0; k < 11; k++) { const a = k / 11 * Math.PI * 2 + rnd(-0.12, 0.12), p = new THREE.Group(); p.rotation.z = a; o.add(p); const l = rnd(0.55, 1.0), m = mesh(new THREE.ConeGeometry(0.3, l, 3), k % 3 ? white : toon(k % 2 ? 0x1b4fb4 : 0xb9c2ce), p); m.scale.z = 0.25; m.position.set(0, 0.98 + l * 0.16, 0.2); m.rotation.x = rnd(0.7, 1.15); } mid.add(o); return o; };
    const N = 8, SEG = 26, ROW = [0.35, 1.75], heads = Array.from({ length: N }, (_, i) => { const hole = makeHole(), local = V(-1.68, ROW[i % 2], (i - 3.5) * 2.5); hole.position.copy(local); hole.rotation.y = -Math.PI / 2; hole.scale.setScalar(0.001); return { i, ...makeHead(i), hole, local, base: V(), out: V(), idle: V(), pos: V(), from: V(), look: V(), mode: 'in', t: 0, ko: false, pop: 0, seed: i * 1.7, jawA: 0, spin: 0, vel: V() }; });
    // 首：蛇のしま模様。頭と穴を結ぶ曲線に沿って、つぶれた玉を並べる
    const neckGeo = new THREE.SphereGeometry(1, 18, 12), necks = new THREE.InstancedMesh(neckGeo, new THREE.MeshToonMaterial({ gradientMap: white.gradientMap }), N * SEG), neckLine = new THREE.InstancedMesh(neckGeo, line, N * SEG); [necks, neckLine].forEach(m => { m.frustumCulled = false; rig.add(m); }); neckLine.instanceMatrix = necks.instanceMatrix; necks.castShadow = true;
    { const c = new THREE.Color(); heads.forEach(h => { for (let k = 0; k < SEG; k++) necks.setColorAt(h.i * SEG + k, c.setHex(FUR[h.i][k % 3 === 0 ? 1 : 0])); }); }
    const obj = new THREE.Object3D(), a1 = V(), a2 = V(), b0 = V(), b1 = V(), fwd = V(), tmp = V(), bez = (p0, p1, p2, p3, u, out) => { const w = 1 - u; return out.set(0, 0, 0).addScaledVector(p0, w * w * w).addScaledVector(p1, 3 * w * w * u).addScaledVector(p2, 3 * w * u * u).addScaledVector(p3, u * u * u); };
    const drawNeck = h => {
      fwd.set(0, 0, 1).applyQuaternion(h.g.quaternion); const end = tmp.copy(h.pos).addScaledVector(fwd, -0.75 * S), d = end.distanceTo(h.base); a1.copy(h.base).addScaledVector(h.out, d * 0.45); a2.copy(end).addScaledVector(fwd, -d * 0.35); b0.copy(h.base).addScaledVector(h.out, -0.6);
      for (let k = 0; k < SEG; k++) { const u = (k + 1) / SEG; bez(h.base, a1, a2, end, u, b1); const L = b1.distanceTo(b0), r = lerp(0.86, 0.62, u) * (k % 3 === 0 ? 1.05 : 1) * Math.min(1, h.pop * 1.2); obj.position.lerpVectors(b0, b1, 0.5); obj.quaternion.setFromUnitVectors(UP, b0.subVectors(b1, b0).normalize()); if (h.pop > 0.02 && h.mode !== 'fling') obj.scale.set(r, Math.max(r * 0.55, L * 0.95), r); else obj.scale.setScalar(0); obj.updateMatrix(); necks.setMatrixAt(h.i * SEG + k, obj.matrix); b0.copy(b1); }
    };

    // ───────── 屋根の残骸：ガラス、鉄骨、レンガ ─────────
    const DEB = 170, debM = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), DEB), deb = Array.from({ length: DEB }, () => ({ on: false, p: V(), v: V(), r: new THREE.Euler(), w: V(), s: V() })); debM.frustumCulled = false; debM.castShadow = true; debM.visible = false; scene.add(debM);
    { const c = new THREE.Color(); deb.forEach((q, i) => { const k = i % 5; debM.setColorAt(i, c.setHex([0xbfe6f7, 0x2f5a50, 0xa8482f, 0xe9f8ff, 0x8f3a28][k])); q.s.set(...[[1.7, 0.05, 1.3], [0.16, 0.16, 2.8], [0.7, 0.45, 0.5], [1.1, 0.05, 1.8], [1.1, 0.8, 0.8]][k]); }); }
    let debI = 0; const drop = (n, z, far = 16) => { for (let i = 0; i < n; i++) { const q = deb[debI++ % DEB]; q.on = true; q.p.set(rnd(-far, far), rnd(5.5, 9), z + rnd(-3, 3)); q.v.set(rnd(-7, 7), rnd(2, 12), rnd(4, 24)); q.w.set(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9)); } };
    const debris = (dt, v) => { if (!debM.visible) return; let any = false; deb.forEach((q, i) => { if (q.on) { any = true; q.v.y -= 16 * dt; q.p.addScaledVector(q.v, dt); q.p.z -= v * dt; q.r.x += q.w.x * dt; q.r.y += q.w.y * dt; q.r.z += q.w.z * dt; if (q.p.y < 0.15) { q.p.y = 0.15; q.v.y = Math.abs(q.v.y) > 2 ? -q.v.y * 0.35 : 0; q.v.x *= 0.7; q.v.z *= 0.6; q.w.multiplyScalar(0.5); } if (q.p.z < (B.phase === 'intro' && B.t > 4.3 ? 12 : -14)) q.on = false; obj.position.copy(q.p); obj.rotation.copy(q.r); obj.scale.copy(q.s); } else obj.scale.setScalar(0); obj.updateMatrix(); debM.setMatrixAt(i, obj.matrix); }); debM.instanceMatrix.needsUpdate = true; if (!any && B.phase !== 'intro') debM.visible = false; };
    // 青天井の雲
    const clouds = new THREE.Group(); clouds.visible = false; scene.add(clouds); { const m = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), u = new THREE.MeshBasicMaterial({ color: 0xd6ecf8, fog: false }), geo = new THREE.SphereGeometry(1, 18, 12); [[-52, 30, 120, 1.1], [-14, 46, 125, 0.9], [38, 34, 118, 1.3], [68, 48, 110, 1], [-78, 50, 100, 1.2], [12, 25, 130, 0.7], [40, 36, -95, 1.2], [-34, 28, -100, 1], [2, 44, -105, 0.8]].forEach(([x, y, z, k]) => { [[0, 0, 7], [8, -1, 5], [-8, -1.2, 5.4], [3.5, 3, 5], [-3.5, 2.4, 4.6], [14, -2, 3], [-14, -2.2, 3.2]].forEach(([a, b, r]) => { const c = new THREE.Mesh(geo, m); c.position.set(x + a * k, y + b * k, z); c.scale.set(r * k, r * k * 0.72, 1); clouds.add(c); const d = new THREE.Mesh(geo, u); d.position.set(x + a * k, y + (b - 0.9) * k, z + Math.sign(z) * 1.5); d.scale.copy(c.scale); clouds.add(d); }); }); }
    const twinkle = sparkle(); twinkle.material.fog = false; twinkle.visible = false; scene.add(twinkle);

    // ───────── 地面に突き刺さる柱と、最後の巨大な柱 ─────────
    const stubs = Array.from({ length: 9 }, () => ({ ...{ on: false, t: 0, air: 0.85, x: 0, x0: 0, z: 0, hit: false }, m: stage.makeStub() })), tower = stage.makeTower();
    const shots = ['slime', 'slime', 'gold', 'gold'].map(kind => ({ kind, mode: 'off', m: stage.makeStub(kind), p: V(), from: V(), t: 0, h: null, spin: 0, tx: 0 })); // 頭が投げてくる柱：ヨダレ柱と黄金柱
    const GOO = new THREE.MeshBasicMaterial({ color: 0x8cff2a }), RIM = new THREE.MeshBasicMaterial({ color: 0x356b10 }), SPOT = new THREE.MeshBasicMaterial({ color: 0xa040d0 }), BUB = new THREE.MeshLambertMaterial({ color: 0xc8ff70, emissive: 0x3a7a10 });
    const blobGeo = r => { const s = new THREE.Shape(), n = 26; for (let k = 0; k <= n; k++) { const a = k / n * Math.PI * 2, q = r * (0.78 + 0.22 * Math.sin(a * 3 + r) + 0.12 * Math.sin(a * 7 + r * 2)); if (k) s.lineTo(Math.cos(a) * q, Math.sin(a) * q); else s.moveTo(Math.cos(a) * q, Math.sin(a) * q); } const g = new THREE.ShapeGeometry(s); g.rotateX(-Math.PI / 2); return g; };
    const goos = Array.from({ length: 5 }, () => { const g = new THREE.Group(); g.visible = false; scene.add(g); const rim = new THREE.Mesh(blobGeo(2.5), RIM), top = new THREE.Mesh(blobGeo(2.1), GOO); rim.position.y = 0.04; top.position.y = 0.06; g.add(rim, top); for (let k = 0; k < 5; k++) { const m = new THREE.Mesh(new THREE.CircleGeometry(rnd(0.15, 0.32), 12), SPOT), a = rnd(0, 6.28), r = rnd(0.3, 1.5); m.rotation.x = -Math.PI / 2; m.position.set(Math.cos(a) * r, 0.08, Math.sin(a) * r); g.add(m); } const bubs = Array.from({ length: 7 }, () => { const b = new THREE.Mesh(BALL, BUB), a = rnd(0, 6.28), r = rnd(0.2, 1.7); b.position.set(Math.cos(a) * r, 0.06, Math.sin(a) * r); b.userData.ph = rnd(0, 1); b.userData.sp = rnd(0.8, 1.6); g.add(b); return b; }); return { g, bubs, on: false, t: 0 }; });
    let gooI = 0; const goo = (x, z) => { const q = goos[gooI++ % goos.length]; q.on = true; q.t = 0; q.g.visible = true; q.g.position.set(x, 0, z); q.g.rotation.y = rnd(0, 6.28); return q; };
    const oozing = (dt, v) => goos.forEach(q => { if (!q.on) return; q.t += dt; q.g.position.z -= v * dt; q.g.scale.setScalar(0.25 + 0.75 * ease(q.t / 0.3)); q.bubs.forEach(b => { const u = (q.t * b.userData.sp + b.userData.ph) % 1; b.scale.setScalar(0.04 + 0.14 * Math.sin(u * Math.PI)); b.position.y = 0.06 + 0.1 * u; }); if (Math.random() < dt * 9) fx.puff(q.g.position.x + rnd(-1.4, 1.4), 0.25, q.g.position.z + rnd(-1.4, 1.4), rnd(0.25, 0.5), [0xb6ff5a, 0x9a5ac8, 0xd8ffb0][Math.floor(rnd(0, 3))]); if (q.g.position.z < -16) { q.on = false; q.g.visible = false; } }); /* 毒々しく溶けた床：ぶくぶく泡立って、紫と緑の湯気が立つ */

    // ───────── 頭突きの予兆：頭の後ろの赤い光、頭の上の「！」、主人公たちの上で縮む輪（重なったらクリック） ─────────
    const paint = (draw, o = {}) => { const cv = document.createElement('canvas'); cv.width = cv.height = 256; draw(cv.getContext('2d')); const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; return new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false, ...o }); };
    const glowM = paint(c => { const g = c.createRadialGradient(128, 128, 30, 128, 128, 126); g.addColorStop(0, 'rgba(255,30,10,1)'); g.addColorStop(0.55, 'rgba(255,40,10,.75)'); g.addColorStop(1, 'rgba(255,60,20,0)'); c.fillStyle = g; c.fillRect(0, 0, 256, 256); });
    const markM = paint(c => { c.lineJoin = 'round'; [['#33202a', 30], ['#ffffff', 0]].forEach(([k, w]) => { c.fillStyle = c.strokeStyle = k; c.lineWidth = w; c.beginPath(); c.moveTo(98, 34); c.lineTo(158, 34); c.lineTo(144, 158); c.lineTo(112, 158); c.closePath(); if (w) c.stroke(); c.fill(); c.beginPath(); c.arc(128, 204, 21, 0, 7); if (w) c.stroke(); c.fill(); }); }, { depthTest: false });
    const ringPaint = () => paint(c => { [['#33202a', 26], ['#ffffff', 14]].forEach(([k, w]) => { c.strokeStyle = k; c.lineWidth = w; c.beginPath(); c.arc(128, 128, 112, 0, 7); c.stroke(); }); }, { depthTest: false });
    const sprite = (m, o) => { const s = new THREE.Sprite(m); s.visible = false; s.renderOrder = o; scene.add(s); return s; }, closing = sprite(ringPaint(), 22), aimRing = sprite(ringPaint(), 21); heads.forEach(h => { h.glow = sprite(glowM, 0); h.mark = sprite(markM, 20); h.grow = 1; });
    const cue = (l, x, ink = 1) => { // 縮む輪。l＝ジャストの中心まであと何秒、ink＝濃さ（0で出ない）
      const on = ink > 0.01 && l < 1.05 && l > -JUST, now = Math.abs(l) <= JUST; closing.visible = aimRing.visible = on; if (!on) return; const size = 3.7; [closing, aimRing].forEach(r => r.position.set(x, 1.25, 0.6)); aimRing.scale.setScalar(size); aimRing.material.opacity = 0.55 * ink; closing.material.opacity = ink; closing.scale.setScalar(size * (1 + 1.6 * Math.max(0, l - JUST) / (1.05 - JUST)) * (now ? 1.06 : 1)); closing.material.color.setHex(now ? 0xffd21e : 0xff5a3c); aimRing.material.color.setHex(now ? 0xffd21e : 0xffffff);
    };
    const omen = () => {
      heads.forEach(h => { const w = h.mode === 'wind', on = w || h.mode === 'lunge', p = w ? Math.min(1, h.t / 0.16) : 1; h.glow.visible = on; h.mark.visible = w && !!atk && atk.gold && !atk.slip; if (!on) return; h.glow.position.copy(h.pos).addScaledVector(tmp.copy(h.pos).sub(cam0).normalize(), 1.6); h.glow.scale.setScalar(h.grow * p * (5.6 + 0.5 * Math.sin(clock * 26))); h.mark.position.set(h.pos.x, h.pos.y + 3.3 * h.grow, h.pos.z); h.mark.scale.setScalar((atk && atk.all ? 1.9 : 2.7) * (p < 1 ? p * 1.5 : 1 + 0.08 * Math.sin(clock * 20))); });
      cue(9, B.x); // 縮む輪は出さない（押す瞬間の合図は、index.html のマウスの絵）
    };

    // ───────── 進行 ─────────
    const cam0 = V(0, 3, -7.9), B = { kmh: T.start, pips: 0, back: 0, part: 0, turn: 'brick', low: 0, fang: 0, on: false, phase: 'off', t: 0, x: 0, vx: 0, flow: 1, open: 80, tally: { just: 0, dodge: 0, hit: 0 }, strike: null };
    let atkS = 1, nx = 0, wide = 6.5, queue = [], atk = null, wait = 0, bites = 0, stubT = 0, stubX = 0, clock = 0, seq = 0, shown = -1, landed = false, blown = false, throws = 0;
    // なめらかな折れ線：[秒, x, y, z, 向き, 上下, かたむき]
    const KEYS = [[0, 10, 0.85, -96, 0, 0, 0], [1.6, 10, 0.85, 4, 0, 0, 0], [1.85, 9.4, 1.7, 17, -0.06, -0.14, 0.04], [2.3, 4.2, 9.6, 27, -0.7, -0.16, 0.36], [2.7, 0.8, 6.6, 28, -1.45, 0.05, 0.22], [3.0, 0, 0.85, 25, -1.9, 0, 0], [3.5, 0, 0.85, 19.4, -1.18, 0, 0], [4.1, 0, 0.85, 20, -1.42, 0, 0], [4.6, 0, 0.85, 20, -1.42, 0, 0]];
    const pose = (t, out) => { let i = 0; while (i < KEYS.length - 2 && t > KEYS[i + 1][0]) i++; const p = KEYS[i], q = KEYS[i + 1], h = q[0] - p[0], u = clamp((t - p[0]) / h, 0, 1), u2 = u * u, u3 = u2 * u, tan = (k, j) => { const a = KEYS[Math.max(0, k - 1)], b = KEYS[Math.min(KEYS.length - 1, k + 1)]; return (b[j] - a[j]) / (b[0] - a[0]); }; for (let j = 1; j < 7; j++) out[j] = p[j] * (2 * u3 - 3 * u2 + 1) + tan(i, j) * h * (u3 - 2 * u2 + u) + q[j] * (3 * u2 - 2 * u3) + tan(i + 1, j) * h * (u3 - u2); if (out[2] < 0.85) out[2] = 0.85; return out; };
    const P = [], PF = [], PB = [], train = t => {
      pose(t, P); pose(t + 0.1, PF); pose(t - 0.12, PB); const k = smooth(4, 5, t), sway = k * Math.sin(clock * 0.9), sx = k * 0.9 * Math.sin(clock * 0.55);
      mid.position.set(P[1] + sx, P[2] + 0.03 * Math.sin(clock * 40), P[3] + k * 0.5 * Math.sin(clock * 0.7)); mid.rotation.set(P[5], P[4] + 0.03 * sway, P[6]); mid.updateMatrix();
      front.position.set(0, 0, 10).applyMatrix4(mid.matrix); front.rotation.set(PF[5], PF[4] + 0.07 * sway, PF[6]); back.position.set(0, 0, -10).applyMatrix4(mid.matrix); back.rotation.set(PB[5], PB[4] - 0.05 * sway, PB[6]);
    };
    const hero = V(), hit = V();
    const updateHead = (h, dt) => {
      h.t += dt; h.base.copy(h.local).applyMatrix4(mid.matrix); h.out.set(-1, 0, 0).transformDirection(mid.matrix); const s = h.seed + clock, rage = h.mode === 'wind' || h.mode === 'lunge' || h.mode === 'hold'; h.grow += ((h.mode === 'wind' ? 1.4 : h.mode === 'lunge' || h.mode === 'hold' ? 1.2 : 1) - h.grow) * (1 - Math.exp(-dt * 7));
      h.idle.copy(h.base).addScaledVector(h.out, 2.1 - 1.1 * B.low + 0.6 * B.fang + 0.25 * Math.sin(s * 1.7)); h.idle.y += -0.8 * B.low + 0.3 * B.fang + (h.i % 2 ? 1.25 : 0.15) + 0.22 * Math.sin(s * 2.3); h.idle.x += 0.2 * Math.sin(s * 1.3);
      let jaw = 0.2 + 0.1 * Math.sin(s * 9), shiver = 0.022; h.look.copy(hero); let roll = 0.08 * Math.sin(s * 1.9);
      if (h.mode === 'in') { h.pos.copy(h.base).addScaledVector(h.out, -0.8); h.pop = 0; }
      else if (h.mode === 'pop') { const u = h.t / 0.42; h.pop = Math.min(1, u * 3); const o = 1 + Math.sin(Math.min(1, u) * Math.PI) * 0.75; h.pos.lerpVectors(h.base, h.idle, ease(u * 1.6) * o); jaw = 0.75; if (u >= 1) { h.mode = 'idle'; h.t = 0; } }
      else if (h.mode === 'idle') { h.pos.lerp(h.idle, 1 - Math.exp(-dt * 7)); if (B.phase === 'intro') jaw = 0.85 + 0.1 * Math.sin(s * 40); }
      else if (h.mode === 'wind') { const all = atk && atk.all, u = ease(h.t / (all ? 1.1 : 0.8)); tmp.copy(h.idle); if (all) tmp.set(hero.x * 0.5 + (h.i - 3.5) * 1.75, 6.2 + 1.5 * Math.cos((h.i - 3.5) * 0.5) + 0.5 * (h.i % 2), 14.5); else { tmp.addScaledVector(h.out, 1.6); tmp.y += 3.6; } h.pos.lerpVectors(h.from, tmp, u); jaw = 0.15 + 0.5 * u; shiver = 0.05 + 0.05 * u; roll += 0.15 * Math.sin(clock * 30) * u; }
      else if (h.mode === 'lunge') { const u = clamp(1 - atk.left / T.lunge, 0, 1), w = Math.pow(u, 2.1), c = atk.all ? (h.i - 3.5) / 3.5 : 0; tmp.set(hero.x + c * 3.3, 1.75 + (atk.all ? 0.9 * (h.i % 2) + 1.4 * (1 - c * c) : 0), 2.75 + (atk.all ? 0.7 - 0.9 * c * c : 0)); h.pos.lerpVectors(h.from, tmp, w); if (!atk.all) h.pos.x += atk.s * 2.2 * Math.sin(u * Math.PI) * (1 - u * 0.4); jaw = 0.95; shiver = 0.03; }
      else if (h.mode === 'fetch') { const u = clamp(h.t / T.fetch, 0, 1); a1.copy(h.base).addScaledVector(h.out, -5.2); a1.y = 1.2; a2.copy(h.base).addScaledVector(h.out, 1.2); a2.y = h.base.y + 5.2; if (u < 0.5) { const w = ease(u / 0.5); h.pos.lerpVectors(h.from, a1, w); h.pos.y += 6.5 * Math.sin(w * Math.PI); h.look.copy(a1).setY(-1); } else { const w = ease((u - 0.5) / 0.5); h.pos.lerpVectors(a1, a2, w); h.pos.y += 5 * Math.sin(w * Math.PI); } jaw = u < 0.5 ? 0.85 : 0.95; } /* 首を新幹線の向こう側へのばして、柱を取り出す */
      else if (h.mode === 'daze') { tmp.copy(h.idle); tmp.y -= 1.1 * Math.sin(Math.min(1, h.t / 0.25) * Math.PI * 0.5); h.pos.lerp(tmp, 1 - Math.exp(-dt * 10)); roll = 0.5 * Math.sin(h.t * 9) * Math.max(0, 1 - h.t / 1.4); jaw = 0.6; shiver = 0; if (h.t > 1.3) { h.ko = false; h.mode = 'idle'; h.t = 0; } } /* 頭に柱が落ちてきて、一瞬だけ気絶 */
      else if (h.mode === 'oops') { h.pos.lerp(h.idle, 1 - Math.exp(-dt * 4)); jaw = 1; shiver = 0.04; if (h.t > 1.2) { h.mode = 'idle'; h.t = 0; } } /* 口から柱が滑り落ちて、あっ */
      else if (h.mode === 'throw') { const u = clamp(h.t / 0.45, 0, 1); tmp.copy(h.idle).addScaledVector(h.out, 1.8 * Math.sin(u * Math.PI)); tmp.y += 0.6 * (1 - u); h.pos.lerp(tmp, 1 - Math.exp(-dt * 14)); jaw = 0.95 - 0.6 * u; if (u >= 1) { h.mode = 'idle'; h.t = 0; } } // 首をしならせて、くわえた柱を放る
      else if (h.mode === 'fling') { h.vel.y -= 20 * dt; h.pos.addScaledVector(h.vel, dt); roll = h.t * 9 * h.spin; jaw = 0.9; if (h.pos.y < -6) h.pop = 0; } // 最後の一撃で、四方へはじけ飛ぶ
      else if (h.mode === 'hold') jaw = 0.95; // 木刀が振り抜かれるまで、目の前で固まる
      else if (h.mode === 'loom') { const c = (h.i - 3.5) / 3.5; tmp.set(B.x * 0.4 + c * 6.2, 3.3 + 2.2 * (1 - c * c) + 0.7 * (h.i % 2) + 0.3 * Math.abs(Math.sin(s * 7)), 8.5 - 1.5 * c * c); h.pos.lerpVectors(h.from, tmp, ease(h.t / 0.9)); jaw = 0.55 + 0.35 * Math.sin(s * 15); } // 勝ちほこって笑う
      else if (h.mode === 'back') { // 弾かれて、くるくる回りながら穴へ戻る
        const u = clamp(h.t / 0.8, 0, 1); h.pos.lerpVectors(h.from, h.idle, 1 - (1 - u) ** 1.8); h.pos.y += (h.ko ? 5 : 1.8) * Math.sin(u * Math.PI); h.pos.x += h.spin * 2.5 * Math.sin(u * Math.PI); if (h.ko) roll = h.spin * u * Math.PI * 4; jaw = 0.8; if (u >= 1) { h.mode = h.ko ? 'ko' : 'idle'; h.t = 0; } }
      else if (h.mode === 'ko') { tmp.copy(h.idle); tmp.y -= 0.55 - 0.1 * Math.sin(s * 3); h.pos.lerp(tmp, 1 - Math.exp(-dt * 6)); h.look.copy(h.pos).addScaledVector(h.out, 3).setY(h.pos.y - 2.4); jaw = 0.55; roll = 0.35 * Math.sin(s * 2.1); shiver = 0; }
      const sh = shiver * (0.6 + 0.4 * Math.sin(s * 3)); h.g.position.copy(h.pos); h.g.position.x += sh * Math.sin(clock * 71 + h.i); h.g.position.y += sh * Math.sin(clock * 83 + h.i * 2); h.g.lookAt(h.look.x + rig.position.x, h.look.y + rig.position.y, h.look.z + rig.position.z); h.g.rotateZ(roll);
      h.g.scale.setScalar(Math.max(0.001, h.pop * h.grow)); h.g.visible = h.pop > 0.02; h.hole.scale.setScalar(h.mode === 'in' ? 0.001 : Math.min(1, 0.4 + h.pop));
      h.jawA += (jaw - h.jawA) * (1 - Math.exp(-dt * 24)); h.jaw.rotation.x = h.jawA; const out = h.ko && !rage; h.open.visible = !out; h.shut.visible = out; h.tongue.scale.z += ((out ? 1.9 : 1) - h.tongue.scale.z) * 0.2; h.tongue.rotation.x = out ? 0.5 : 0;
      h.irises.forEach(m => m.color.setHex(rage ? 0xff2a14 : 0x5a2f16)); h.gleam.scale.setScalar(h.mode === 'wind' ? 0.001 + 1.3 * Math.max(0, Math.sin(clamp((h.t - (atk && atk.all ? T.lastWind : T.wind) + 0.3) / 0.3, 0, 1) * Math.PI)) : 0.001);
      h.ears.forEach(({ s: q, e }) => { e.rotation.set(-0.1 - (h.mode === 'lunge' ? 0.7 : 0), 0, -q * (0.5 + 0.06 * Math.sin(s * 11 + q) + (out ? 0.7 : 0))); }); const l = h.ko || h.lumped ? 1 : 0.001; h.lump.scale.lerp(tmp.set(l, l, l), 1 - Math.exp(-dt * 9));
      drawNeck(h);
    };
    const go = (h, mode) => { h.mode = mode; h.t = 0; h.from.copy(h.pos); };
    const attack = (h, kind) => { const sh = shots.find(q => q.kind === kind && q.mode === 'off') || shots.find(q => q.kind === kind), slime = kind === 'slime'; sh.mode = 'wait'; sh.h = h; sh.t = 0; sh.m.hide(); atk = { list: [h], all: false, slime, gold: !slime, stage: 'fetch', left: 9, s: seq++ % 2 ? 1 : -1, sprung: false, shot: sh }; go(h, 'fetch'); }; // 新幹線の向こうから柱を取り出して、くわえて振りかぶる
    const land = q => { q.landed = true; fx.kick({ shake: 0.45 }); for (let i = 0; i < 3; i++) fx.puff(q.x + rnd(-0.8, 0.8), 0.15, q.z, rnd(0.3, 0.6)); };

    const pace = d => { const old = B.kmh; B.kmh = clamp(B.kmh + d, 0, T.max); if (B.kmh !== old) fx.pace(Math.round(B.kmh - old)); };
    const lose = clash => { B.phase = 'lose'; B.t = B.wall = 0; B.clash = clash ? 1.25 : 0; B.beaten = false; atk = null; stubs.forEach(q => { if (q.on && !q.hit) { q.hit = true; q.m.smash(6); } }); heads.forEach(h => go(h, clash ? 'hold' : h.mode)); };
    const bricks = sec => { B.turn = 'brick'; wait = sec; stubT = 0.7; }; // レンガ壊しへ
    const settle = how => { // 投げられた柱の結果
      const list = atk.list, s = atkS = atk.s, sh = atk.shot, demo = atk.demo; hit.set(B.x + s * 0.3, 1.6, 1.8); atk = null;
      if (how === 'slime') { const z = 1.6 + B.back, d = Math.abs(sh.tx - B.x), got = !demo && d < T.splash; sh.m.smashAt(sh.tx, 0, z, 3); sh.mode = 'gone'; sh.bx = sh.tx; sh.bz = z; const q = goo(sh.tx, z); if (demo) B.demo.goo = q; fx.splat(tmp.set(sh.tx, 0.4, z), got); fx.kick({ shake: got ? 1.6 : 0.9 }); if (!demo) { if (got) { B.tally.hit++; fx.miss(hit, s); } else B.tally.dodge++; } wait = T.gapS; return; } // ヨダレ柱：床に叩きつけられて、毒々しく溶ける
      if (how === 'just') { if (!demo) B.tally.just++; sh.demo = demo; fx.just(hit, s, false); sh.mode = 'back'; sh.t = 0; sh.from.copy(sh.p); sh.spin = s; wait = queue.length ? T.gapG : 99; return; } // 黄金柱を木刀で打ち返す。投げた頭に当たったら気絶
      sh.m.smashAt(sh.p.x, Math.max(0, sh.p.y - 1.4), sh.p.z, 6); sh.mode = 'gone'; sh.bx = sh.p.x; sh.bz = sh.p.z; fx[how](hit, s); B.tally.hit++; list.forEach(h => { h.spin = -s; go(h, 'back'); queue.push(h.i); }); wait = T.gapG; // 打ち返せなかった頭は、あとでもう一度投げてくる
    };
    const slip = () => { const h = atk.list[0], sh = atk.shot, c = heads[B.demo.under]; atk = null; go(h, 'oops'); sh.mode = 'drop'; sh.t = 0; sh.from.copy(sh.p); sh.h = c; fx.slip(sh.p); }; // お手本：黄金柱が口から滑って、隣の頭へ
    const drive = dt => { // 投げる柱の進み具合：取り出す → 振りかぶる → 放る
      if (!atk) return; const h = atk.list[0], sh = atk.shot, air = atk.slime ? T.lob : T.toss;
      if (atk.stage === 'fetch') { if (sh.mode === 'wait' && h.t >= T.fetch * 0.5) { sh.mode = 'hold'; sh.m.reset(); } if (h.t >= T.fetch) { atk.stage = 'wind'; atk.left = (atk.slime ? T.windS : T.wind) + air; go(h, 'wind'); } return; }
      if (atk.slip && h.t >= 0.65) { slip(); return; }
      atk.left -= dt; if (!atk.sprung && atk.left <= air) { atk.sprung = true; go(h, 'throw'); sh.mode = atk.slime ? 'lob' : 'fly'; sh.from.copy(sh.p); sh.tx = B.x; fx.toss(sh.p); } if (atk.left < 0 && !atk.teach) settle(atk.slime ? 'slime' : 'miss');
    };
    const topple = () => { B.phase = 'topple'; B.t = 0; atk = null; stubs.forEach(q => { if (q.on && !q.hit) { q.hit = true; q.m.smash(12); } }); fx.topple(); }; // 全頭気絶
    const place = (x, y, z, yaw, pitch, roll) => { mid.position.set(x, y, z); mid.rotation.set(pitch, yaw, roll); mid.updateMatrix(); front.position.set(0, 0, 10).applyMatrix4(mid.matrix); front.rotation.copy(mid.rotation); back.position.set(0, 0, -10).applyMatrix4(mid.matrix); back.rotation.copy(mid.rotation); };
    const shatter = (n, z) => { debM.visible = true; for (let i = 0; i < n; i++) { const q = deb[debI++ % DEB]; q.on = true; q.p.set(rnd(-15, 15), rnd(0.4, 4.6), z + rnd(-1.2, 1.2)); q.v.set(q.p.x * rnd(0.3, 0.9) + rnd(-4, 4), rnd(5, 17), rnd(3, 24)); q.w.set(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9)); } }; // 障壁が、内側から四方へ砕ける
    Object.assign(B, {
      exhibit(dt) { // 図鑑用：新幹線を隠して、8つの首を花束のように並べる。null で元に戻す
        const show = dt !== null; rig.visible = show; rig.scale.setScalar(show ? 0.3 : 1); cars.forEach(c => { c.visible = !show; }); if (!show) { heads.forEach(h => { h.pop = 0; h.g.visible = false; drawNeck(h); }); necks.instanceMatrix.needsUpdate = true; return; }
        clock += dt; rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); heads.forEach(h => { const back = h.i % 2, c = (h.i >> 1) - 1.5, s = h.seed + clock; h.pop = 1; h.base.set(c * 0.9, -0.3, -1.4 - back * 0.8); h.out.set(c * 0.25, 1, 0).normalize(); h.pos.set(c * 3 + (back ? 0.12 * c : 0) + 0.12 * Math.sin(s * 1.3), (back ? 6 - 0.35 * c * c : 2.4) + 0.14 * Math.sin(s * 2.3), back ? -1 : 1.2);
          h.g.visible = true; h.g.scale.setScalar(1); h.g.position.copy(h.pos); h.g.position.x += 0.02 * Math.sin(clock * 71 + h.i); h.g.lookAt(h.pos.x * 0.45, h.pos.y * 0.3, 12); h.g.rotateZ(0.08 * Math.sin(s * 1.9)); h.jaw.rotation.x = 0.2 + 0.1 * Math.sin(s * 9); h.ears.forEach(({ s: q, e }) => e.rotation.set(-0.1, 0, -q * (0.5 + 0.06 * Math.sin(s * 11 + q)))); drawNeck(h); }); necks.instanceMatrix.needsUpdate = true;
      },
      begin(skip) { B.on = true; B.phase = 'intro'; B.t = skip ? 5.7 : 0; // skip＝再挑戦のときは、登場シーンの終わりから
        rig.visible = true; rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); queue = [3, 6, 0, 5, 1, 7, 2, 4]; landed = false; if (duo.man) duo.man.sky = false; Object.assign(B, { fz: 0, back: 0, hold: 1, ft: 0, smashed: false, signed: false, risen: false, wz: 20, tally: { just: 0, dodge: 0, hit: 0 }, demo: { under: 4 } }); throws = 0; tower.group.visible = false; tower.group.position.y = 0; goos.forEach(q => { q.on = false; q.g.visible = false; }); cars.forEach(c => { c.visible = true; }); shots.forEach(sh => { sh.mode = 'off'; sh.m.hide(); }); },
      aim(v) { nx = v; },
      press(px, py) {
        if (B.phase === 'ready') { if (Math.hypot(px, py) < 95) { B.phase = 'fight'; B.t = 0; B.turn = 'bite'; wait = T.ready; throws = 0; fx.here(false); fx.kick({ punch: 0.5 }); } return 'ok'; }
        if (B.phase === 'brace') { B.phase = 'final'; B.t = 0; B.ft = 0; fx.final0(); return 'ok'; } // 寸前で止まったところでクリック：みんなの一撃
        if (B.phase === 'end' && B.signed && B.done > 5.1) { fx.again(); return 'ok'; }
        if (B.phase === 'sign' && B.t > 0 && shown >= 1 && B.done > 0.8) { fx.again(); return 'ok'; }
        if (B.phase === 'lose' && B.done > 0.4) { fx.retry(); return 'ok'; }
        if (B.phase === 'demo') { if (atk && atk.teach && atk.sprung && atk.left - JUST <= JUST) settle('just'); return 'ok'; } // お手本：止まったところでクリックすると打ち返す（早く押しても失敗にならない）
        if (B.phase !== 'fight' && B.phase !== 'last') return 'ok'; if (!atk || !atk.gold || atk.demo || atk.stage !== 'wind') return 'empty'; // クリックで打ち返せるのは黄金柱だけ
        const l = atk.left - JUST; if (Math.abs(l) <= JUST) settle('just'); else if (l > 0 && l <= GRAZE) settle('graze'); else return 'empty'; return 'ok';
      },
      update(dt, real, v) {
        if (!B.on) return; B.t += dt; clock += dt; const t = B.t; if (B.phase !== 'lose') B.tally.top = Math.max(B.tally.top, B.kmh);
        { const s = B.phase === 'fight' || B.phase === 'last', f = 1 - Math.exp(-dt * 4); B.low += ((s && B.turn === 'brick' ? 1 : 0) - B.low) * f; B.fang += ((s && B.turn === 'bite' ? 1 : 0) - B.fang) * f; }
        // 主人公たちの左右の動き
        const steer = B.phase === 'fight' || B.phase === 'last', want = steer ? clamp(B.camX - nx * wide, -T.reach, T.reach) : B.phase === 'demo' ? (B.demo.landT ? (t < B.demo.landT + 2 ? 3.4 : 0) : atk && atk.slime && atk.sprung ? 3.4 : 0) : B.phase === 'blow' && t < 0.8 ? B.x : 0, old = B.x; B.x += (want - B.x) * (1 - Math.exp(-dt * (steer || B.phase === 'demo' ? 9 : 2.2))); B.vx += ((dt > 1e-5 ? (B.x - old) / dt : 0) - B.vx) * (1 - Math.exp(-dt * 12)); hero.set(B.x, 1.2, B.back); B.part += ((steer || B.phase === 'ready' || B.phase === 'demo' || B.phase === 'lose' ? 1 : 0) - B.part) * (1 - Math.exp(-dt * 3));
        const flow = B.phase === 'lose' ? (B.beaten ? 0 : 0.35) : B.phase === 'final' || B.phase === 'end' ? 0 : B.phase === 'demo' && B.demo.a && !B.demo.b && (B.demo.landT ? t < B.demo.landT + 2.1 : !!(atk && atk.sprung)) ? 0.06 /* お手本：溶けた床をじっくり見せる間は、ほぼ止まる */ : B.kmh < T.start ? 0.6 + 0.4 * B.kmh / T.start : 1 + 0.4 * (Math.min(B.kmh, T.fast) - T.start) / (T.fast - T.start); B.flow += (flow - B.flow) * (1 - Math.exp(-real * 4));

        if (B.phase === 'intro') {
          train(t); if (t < 1.5) fx.kick({ shake: 0.25 + t * 0.5 });
          if (t > 1.9) { debM.visible = clouds.visible = true; const c = lerp(84, -22, smooth(1.9, 2.75, t)); if (c < B.open - 0.5) { drop(Math.ceil((B.open - c) * 1.6), Math.max(c, 3)); if (Math.random() < 0.6) fx.puff(rnd(-8, 8), rnd(3, 7), Math.max(4, c), rnd(0.8, 1.8)); fx.kick({ shake: 1.2 }); B.open = c; } stage.open(t > 2.8 ? -900 : c); fx.swept(c); if (duo.man) duo.man.sky = true; }
          if (!landed && t >= 3) { landed = true; fx.kick({ shake: 3, flash: 0.35, punch: 0.6 }); drop(20, 22, 12); for (let i = 0; i < 16; i++) fx.puff(rnd(-12, 12), 0.3, 23 + rnd(-2, 1), rnd(0.8, 1.7)); }
          if (t > 3 && t < 4.4) { fx.kick({ shake: 0.8 }); for (let i = 0; i < 4; i++) if (Math.random() < real * 60) { const a = rnd(-9, 9); tmp.set(-1.4, -0.85, a).applyMatrix4(mid.matrix); fx.spark(7, tmp, 13, 0.8); } if (Math.random() < real * 40) { tmp.set(-1.6, -0.6, rnd(-10, 10)).applyMatrix4(mid.matrix); fx.puff(tmp.x, 0.3, tmp.z, rnd(0.5, 1.1)); } }
          [3, 6, 0, 5, 1, 7, 2, 4].forEach((i, k) => { const h = heads[i]; if (h.mode === 'in' && t > 4.5 + k * 0.15) { go(h, 'pop'); fx.kick({ shake: 1.3 }); h.base.copy(h.local).applyMatrix4(mid.matrix); fx.spark(12, h.base, 9, 0); fx.scrap(5, h.base.x, h.base.y, h.base.z); } });
          if (t > 5.9 && t < 6.5) fx.kick({ shake: 1.1 }); if (t >= 7.3) { B.phase = 'demo'; B.t = 0; }
        } else if (rig.visible && !['blow', 'topple', 'wall', 'brace', 'final', 'end'].includes(B.phase)) train(9);
        if (B.phase === 'lose') { // 押し負ける：木刀で受け止めたまま、ずるずる下がって、はね飛ばされる
          B.wall += real; const w = B.wall, c = B.clash; if (w < c) { B.strike = { on: 1, swing: 0.3 + 0.05 * Math.sin(w * 60) }; B.back = -1.5 * (w / c) ** 1.6; heads.forEach(h => { h.pos.z -= real * 1.2 * (w / c); }); fx.kick({ shake: 0.7 + w }); if (Math.random() < real * 26) fx.spark(9, tmp.set(B.x, 1.9, 1.3 + B.back), 11, 0); }
          else { if (!B.beaten) { B.beaten = true; B.strike = null; B.done = 0; hit.set(B.x, 1.5, 1.2 + B.back); fx.beaten(hit, atkS); heads.forEach(h => { h.ko = false; go(h, 'loom'); }); } const f = w - c; B.back += (-3.4 - B.back) * (1 - Math.exp(-real * 3.2)); B.kmh = Math.max(0, B.kmh - real * 170); if (f > 1.7) { if (!B.done) fx.lost(); B.done += real; } }
        }

        if (B.phase === 'demo') { // お手本：ヨダレ柱をよけると、床が溶ける → 黄金柱は口から滑って、隣の頭が一瞬気絶
          const d = B.demo; if (!d.a && t > 0.4) { d.a = true; attack(heads[2], 'slime'); atk.demo = true; }
          if (!d.b && d.landT && t > d.landT + 2.4) { d.b = t; attack(heads[5], 'gold'); atk.demo = true; atk.teach = true; }
          drive(dt); B.hold = 1; if (atk && atk.teach && atk.sprung) { const l = atk.left - JUST; B.hold = l < 0.02 ? 0 : clamp(l / 0.5, 0.07, 1); if (!d.held && !B.hold) { d.held = true; fx.wait(); } } /* 黄金柱：ジャストへ向けてゆっくりになり、止まってクリックを待つ */ if (d.goo && !d.landT) d.landT = t; if (d.bonk && t > d.bonk + 1.7) { B.phase = 'ready'; B.t = 0; fx.here(true); }
        }
        if (steer) {
          const done = (N - queue.length) / N;
          if (B.turn === 'brick' && wait > 0) { stubT -= dt; if (stubT <= 0) { stubT = lerp(T.stub[0], T.stub[1], done) * rnd(0.85, 1.2); const q = stubs.find(s => !s.on); if (q) { let x; do x = rnd(-5.6, 5.6); while (Math.abs(x - stubX) < 2.8); stubX = x; q.on = true; q.landed = q.hit = false; q.t = 0; q.x = x; q.x0 = x * 0.5 + rnd(-3, 3); q.z = 15.2; q.m.reset(); } } }
          if (B.turn === 'brick') { wait -= dt; if (wait <= 0 && !stubs.some(q => q.on && !q.hit && q.z > -1.2)) { B.turn = 'bite'; bites = T.bites; wait = T.ready; fx.kick({ shake: 0.9, punch: 0.4 }); } } // 最後の柱が通りすぎてから、攻撃へ
          else if (!atk) { wait -= dt; if (wait <= 0 && queue.length) { const gold = ++throws % 3 === 0, next = heads[queue[0]], pick = heads.filter(h => !h.ko && h.mode === 'idle' && h !== next); attack(gold ? heads[queue.shift()] : pick.length ? pick[Math.floor(Math.random() * pick.length)] : next, gold ? 'gold' : 'slime'); } } // ヨダレ柱2本に、黄金柱が1本
          else drive(dt);
          if (Math.random() < real * 14) { tmp.set(-1.6, -0.7, rnd(-10, 10)).applyMatrix4(mid.matrix); fx.puff(tmp.x, 0.3, tmp.z, rnd(0.3, 0.7)); }
        }
        // 突き刺さる柱：新幹線の向こうから放り投げられ、地面に刺さったら後ろへ流れる
        for (const q of stubs) { if (!q.on) continue; q.t += dt; const u = q.t / q.air;
          if (u < 1) { q.m.fly(lerp(q.x0, q.x, u), 14 * u * (1 - u) * 2.2 + lerp(2.5, 0, u), lerp(24, q.z, u), (1 - u) * 5.5); }
          else { if (!q.landed) land(q); q.z -= v * dt; q.m.stand(q.x, q.z); const near = q.z < 2.3 && q.z > -1.2, d = q.x - B.x; if (!q.hit && near && (Math.abs(d) < 2 || (fx.skater() && Math.abs(d - 2.2) < 1.4))) { q.hit = true; q.m.smash(v * 1.2); B.tally.brick++; fx.smash(q.x); if (steer) { if (++B.pips >= T.need) { B.pips = 0; pace(B.kmh < T.line ? T.up : Math.round(B.kmh * (T.boost - 1))); } } } if (q.z < -13) { q.on = false; q.m.hide(); } }
          q.m.step(dt); }

        for (const sh of shots) { // 投げられた柱：くわえて振りかぶる → 主人公たちへ飛んでくる → 打ち返されて、投げた頭へ
          if (sh.mode === 'hold') { const h = sh.h; fwd.set(0, 0, 1).applyQuaternion(h.g.quaternion); sh.p.copy(h.g.position).addScaledVector(fwd, 1.5 * h.grow); sh.m.fly(sh.p.x, sh.p.y - 1.4, sh.p.z, 1.25 + 0.12 * Math.sin(clock * 30)); }
          else if (sh.mode === 'fly') { const u = clamp(1 - (atk ? atk.left : 0) / T.toss, 0, 1.1); tmp.set(B.x + 0.2, 1.7, 2.4 + B.back); sh.p.lerpVectors(sh.from, tmp, u); sh.p.y += 4.5 * u * (1 - u); sh.m.fly(sh.p.x, sh.p.y - 1.4, sh.p.z, 1.25 + u * 7); }
          else if (sh.mode === 'gone') { sh.bz -= v * dt; sh.m.stand(sh.bx, sh.bz); if (sh.bz < -16) { sh.mode = 'off'; sh.m.hide(); } } // 床で砕けた破片は、床といっしょに後ろへ流れる
          else if (sh.mode === 'lob') { const u = clamp(1 - (atk ? atk.left : 0) / T.lob, 0, 1); tmp.set(sh.tx, 1.4, 1.6 + B.back); sh.p.lerpVectors(sh.from, tmp, u); sh.p.y += 5 * u * (1 - u); sh.m.fly(sh.p.x, sh.p.y - 1.4, sh.p.z, 1.25 + u * 5); if (Math.random() < dt * 30) fx.puff(sh.p.x + rnd(-0.4, 0.4), sh.p.y - 1.2, sh.p.z, rnd(0.12, 0.25), 0xa8ff40); } // ヨダレを散らしながら、主人公たちのいた所へ
          else if (sh.mode === 'drop') { sh.t += dt; const c = sh.h, u = clamp(sh.t / 0.5, 0, 1); tmp.copy(c.g.position); tmp.y += 1.2; sh.p.set(lerp(sh.from.x, tmp.x, u), lerp(sh.from.y, tmp.y, u * u), lerp(sh.from.z, tmp.z, u)); sh.m.fly(sh.p.x, sh.p.y - 1.4, sh.p.z, 1.25 + u * 2.4); if (u >= 1) { sh.mode = 'off'; sh.m.smashAt(sh.p.x, Math.max(0, sh.p.y - 1.4), sh.p.z, 7); c.ko = true; go(c, 'daze'); fx.bonk(sh.p); B.demo.bonk = B.t; } } // 隣の頭に落ちて、ゴツン
          else if (sh.mode === 'back') { sh.t += dt; const h = sh.h, u = clamp(sh.t / T.back, 0, 1); sh.p.lerpVectors(sh.from, h.g.position, ease(u)); sh.p.y += 2 * Math.sin(u * Math.PI); sh.m.fly(sh.p.x, sh.p.y - 1.4, sh.p.z, 1.25 - u * 9 * sh.spin);
            if (u >= 1) { sh.mode = 'off'; sh.m.smashAt(sh.p.x, Math.max(0, sh.p.y - 1.4), sh.p.z, 10); h.ko = true; h.spin = sh.spin; fx.bonk(sh.p); if (sh.demo) { sh.demo = false; go(h, 'daze'); B.demo.bonk = B.t; continue; } go(h, 'back'); if (!queue.length && heads.every(q => q.ko)) topple(); } }
          sh.m.step(dt); }
        const P0 = KEYS[KEYS.length - 1];
        if (B.phase === 'topple') { // 全頭気絶：勝手に宙へ跳ね、きりもみして、行く手に落ちる
          const u = clamp(B.t / T.fly, 0, 1); B.wz = 20 + 44 * smooth(0, 1, u); place(0, 0.85 + 15 * Math.sin(u * Math.PI) * (1 - 0.3 * u), B.wz, P0[4] + 0.25 * Math.sin(u * Math.PI), 0, -Math.PI * 2 * smooth(0.1, 0.92, u));
          if (u >= 1) { B.phase = 'wall'; B.t = 0; fx.kick({ shake: 3.2, flash: 0.3, punch: 0.8 }); fx.land(tmp.set(0, 0.5, B.wz)); for (let i = 0; i < 18; i++) fx.puff(rnd(-14, 14), 0.4, B.wz + rnd(-2, 2), rnd(0.8, 1.8)); }
        }
        if (B.phase === 'wall') { B.wz -= v * dt; place(0, 0.85, B.wz, P0[4], 0, 0); B.hold = clamp((B.wz - T.near) / 6, 0.05, 1); if (B.wz <= T.near) { B.phase = 'brace'; B.t = 0; fx.brace(); } } // 障壁が迫る。寸前でスローに
        if (B.phase === 'brace') { B.hold = 0.02; place(0, 0.85, B.wz, P0[4], 0, 0); } // ほぼ止まって、クリックを待つ
        if (B.phase === 'final') { // みんなの一撃
          B.ft += real; const f = B.ft, H = T.hitAt; B.hold = f < H ? 0.55 : f < H + 0.55 ? 0.12 : Math.min(1, 0.12 + (f - H - 0.55) * 1.5);
          B.fz = (B.wz - 5.2) * smooth(0, H, f); B.back = B.fz; B.strike = f < H + 0.9 ? { on: Math.min(1, f / 0.1), swing: smooth(H - 0.14, H + 0.02, f) } : null;
          if (f < H) place(0, 0.85, B.wz, P0[4], 0, 0);
          else if (!B.smashed) { B.smashed = true; B.beaten = true; cars.forEach(c => { c.visible = false; }); heads.forEach((h, i) => { go(h, 'fling'); h.ko = true; h.spin = i % 2 ? 1 : -1; h.vel.set(h.pos.x * 0.8 + rnd(-4, 4), rnd(12, 20), rnd(8, 18)); }); shatter(140, B.wz); fx.final(tmp.set(B.x, 2, B.wz - 1.5)); fx.kick({ shake: 4, flash: 0.9, punch: 1.4 }); }
          if (f > H + T.end) { B.phase = 'end'; B.t = 0; B.done = 0; }
        }
        if (B.phase === 'end') { B.hold = 1; B.strike = null; B.done += real; const e = B.done; // そのまま止まって、締め。そのあと地面から、リザルトの看板がせり上がる
          if (e > 1.6) { if (!B.risen) { B.risen = true; B.tz = B.fz + 26; tower.draw(0, B.tally, T.points); shown = 0; fx.rise(); } const r = smooth(1.6, 2.7, e); tower.place(B.tz); tower.group.position.y = lerp(-24, 0, r); if (r < 1) { fx.kick({ shake: 0.9 }); if (Math.random() < real * 30) fx.puff(rnd(-4, 4), 0.4, B.tz + rnd(-3.5, 3.5), rnd(0.8, 1.6)); }
            const u = clamp((e - 3.4) / 1.5, 0, 1); if (u > 0 && u !== shown) { shown = u; tower.draw(ease(u), B.tally, T.points); if (u >= 1) fx.kick({ shake: 0.6 }); } if (u >= 1 && !B.signed) { B.signed = true; fx.finish(); } } }
        if (B.phase === 'blow') { // 一斉攻撃を、木刀のひと振りで空の彼方へ
          B.wall = (B.wall || 0) + real; const w = B.wall; B.strike = w < 1.1 ? { on: Math.min(1, w / 0.08), swing: smooth(0.3, 0.42, w) } : null;
          if (w < 0.42) { train(9); fx.kick({ slow: 0.05, slowT: 0.05, shake: 0.5 }); }
          else { if (!blown) { blown = true; B.fly = 0; fx.kick({ shake: 3.4, flash: 0.75, punch: 1.2 }); fx.blast(hit); heads.forEach((h, i) => { h.ko = true; h.spin = i % 2 ? 1 : -1; go(h, 'back'); }); stubs.forEach(q => { if (q.on && !q.hit) { q.hit = true; q.m.smash(26); } }); }
            B.fly += real; const f = B.fly; rig.position.set(6 * f, 15 * f + 9 * f * f, 42 * f + 10 * f * f); rig.rotation.set(-f * 1.1, f * 2.3, f * 1.5); rig.scale.setScalar(Math.max(0.02, 1 - f * 0.36)); if (f > 2.3) rig.visible = false;
            if (f > 2.35) { const k = (f - 2.35) / 0.55; twinkle.visible = k < 1; twinkle.position.set(9, 33, 88); twinkle.scale.setScalar(0.01 + 15 * Math.sin(clamp(k, 0, 1) * Math.PI)); twinkle.material.rotation = k * 1.2; } if (f > 3.3) { B.phase = 'calm'; B.t = 0; twinkle.visible = false; } }
        }
        if (B.phase === 'calm' && t > T.calm) { B.phase = 'sign'; B.t = 0; B.tz = 78; B.pan = 0; B.done = 0; shown = -1; tower.draw(0, B.tally); }
        if (B.phase === 'sign') { B.flow = clamp((B.tz - 13.5) / 15, 0, 1); B.tz -= v * dt; tower.place(B.tz); if (B.tz < 46) B.pan += real / 2.3; if (B.pan > 0.92) { const u = clamp((B.pan - 0.92) * 2.3 / 1.5, 0, 1); if (u !== shown) { shown = u; tower.draw(ease(u), B.tally, T.points); if (u >= 1) fx.kick({ shake: 0.6 }); } if (u >= 1) { if (!B.done) fx.finish(); B.done += real; } } }
        if (rig.visible) heads.forEach(h => updateHead(h, dt)); necks.instanceMatrix.needsUpdate = true; omen(); debris(dt, v); oozing(dt, v);
      },
      camX: 0,
      camera(cam, k, tall) {
        const j = (n = 1) => rnd(-k, k) * n, t = B.t, look = V(), set = (x, y, z, a, b, c, fov) => { cam.position.set(x + j(), y + j(), z); look.set(a, b, c); cam.fov = fov + (tall ? 14 : 0) - fx.punch() * 8; cam.updateProjectionMatrix(); cam.lookAt(look); };
        let rear = false; B.zoom = null; const chase = () => { B.camX = B.x * 0.4; set(B.camX, 3.1 + 1.5 * B.fang, -7.9, B.x * 0.55, 2.0 + 0.7 * B.fang, 9, 60 - 2 * B.fang); /* 柱を投げ合う間は少し高くから：仲間の頭ごしに、飛んでくる柱が見えるように */ wide = Math.tan(cam.fov * Math.PI / 360) * cam.aspect * 7.9; };
        if (B.phase === 'intro') {
          if (t < 1.05) { rear = true; const u = t / 1.05; set(3.1 - u * 0.5, 1.2, 5.6, 2.9, 1.75, -4, 58); } // 前から：主人公たちの後ろに、迫ってくる新幹線
          else if (t < 3.0) { const u = smooth(1.5, 2.4, t), w = smooth(2.5, 3, t); set(0.4 - u, 2.4 - u * 0.9, -8.4, lerp(4, 1.5, u), lerp(lerp(1.8, 7.5, u), 3, w), lerp(12, 24, u), 62); } // 後ろから：目の前で跳んで、屋根をぶち破る
          else if (t < 4.3) { const u = (t - 3) / 1.3; set(8 - u * 2, 0.75, 8.5, -2.5, 1.9, 21, 58); cam.rotateZ(-0.1); } // 地面すれすれ：横滑り
          else if (t < 6.4) { const u = smooth(4.4, 6.2, t); set(lerp(4.6, -3.4, u), 2.1, lerp(8.6, 6.2, u), lerp(2.2, -1, u), 2.3, 20, 56); } // 横っ腹：チワワが突き破ってくる
          else { const u = smooth(6.4, 7.2, t); set(lerp(-3.4, 0, u), lerp(2.1, 3.1, u), lerp(6.2, -7.9, u), lerp(-1, 0, u), lerp(2.3, 2, u), lerp(20, 9, u), lerp(56, 60, u)); B.camX = 0; }
        } else if (B.phase === 'lose') {
          const w = B.wall; if (w < B.clash) { duo.man.group.visible = false; set(B.x - 4.9, 1.2, -2.6 + B.back * 0.5, B.x + 0.6, 1.9, 1.7 + B.back * 0.5, 56); cam.rotateZ(0.08); } // 押し合い：横から
          else { const u = smooth(0, 1.2, w - B.clash); set(B.x * 0.4 - 2.2 * u, 3.1 - 1.7 * u, -7.9 - 1.6 * u, B.x * 0.5, 2 + 1.3 * u, lerp(9, 5, u), 60); } // 見下ろして笑うチワワたち
        } else if (B.phase === 'blow') {
          const w = B.wall || 0; if (w < 0.62) { const u = w / 0.62; set(B.x - 4.4 + u * 0.4, 1.15, -1.9, B.x + 0.5, 1.75, 2.0, 54 - u * 6); cam.rotateZ(0.08); } // ひと振り：横から
          else { const f = B.fly || 0, u = smooth(0, 0.8, f), d = smooth(2.6, 3.3, f); set(B.x * 0.4, 3.1 - u * 1.5 * (1 - d), -7.9, B.x * 0.4 + 2 * u * (1 - d), lerp(lerp(2, 9, u), 2, d), lerp(9, 22, u * (1 - d)), 60); }
        } else if (B.phase === 'calm') { rear = true; const u = t / T.calm; set(-2.9 + u * 1.3, 1.25 + u * 0.25, 5.4 + u * 0.8, 0.5, 1.45, 0, 48); } // 余韻：青空の下、前から
        else if (B.phase === 'sign') { if (B.pan > 0.35) duo.man.group.visible = false; const u = smooth(0, 1, B.pan), far = Math.max(12.5, 6 / (Math.tan((tall ? 62 : 48) * Math.PI / 360) * cam.aspect)); set(0, lerp(2.9, tower.top - 1.2, u), lerp(-7.6, B.tz - far, u), 0, lerp(lerp(1.5, 5, smooth(75, 46, B.tz)), tower.top + 0.1, u), lerp(9, B.tz, u), lerp(60, 48, u)); }
        else if (B.phase === 'topple') { const u = clamp(t / T.fly, 0, 1); B.camX = B.x * 0.4; set(B.camX, 3.1 - u, -7.9, 0, 2 + 7 * Math.sin(u * Math.PI), lerp(12, 40, u), 62); } // 見上げて、落ちるのを追う
        else if (B.phase === 'wall') { B.camX = B.x * 0.4; set(B.camX, 3.1, -7.9, B.x * 0.55, 2.4, Math.min(B.wz, 30), 60); }
        else if (B.phase === 'brace') { set(B.x * 0.4 - 1.2, 2.0, -7, B.x * 0.3, 2.2, B.wz, 52); cam.rotateZ(0.05); } // 後ろから：目の前に、ぐったりした頭と障壁
        else if (B.phase === 'demo') { const d = B.demo; // お手本：叩きつけられたヨダレ柱へ寄る → 戻って、黄金柱を取り落とす頭へ寄る
          if (d.landT && d.goo && t < d.landT + 2.1) { const p = B.zoom = d.goo.g.position, u = smooth(0, 2.1, t - d.landT); set(p.x + 3.6 - u * 0.6, 4.6 - u * 0.6, p.z - 6.2 + u * 0.8, p.x, 0, p.z + 0.4, 40); }
          else chase(); }
        else if (B.phase === 'end' && B.risen) { const u = smooth(1.6, 3.2, B.done), far = Math.max(12.5, 6 / (Math.tan((tall ? 62 : 48) * Math.PI / 360) * cam.aspect)); set(0, lerp(3.2, tower.top - 1.2, u), lerp(B.fz - 6, B.tz - far, u), 0, lerp(4, tower.top + 0.1, u), B.tz, lerp(60, 48, u)); } // 見上げて：せり上がったリザルトの看板
        else if (B.phase === 'final' || B.phase === 'end') { const f = B.ft || 0, H = T.hitAt;
          if (f < 0.12) set(B.x * 0.4 - 1.2, 2.0, -7, B.x * 0.3, 2.2, B.wz, 52); else if (f < H) { const u = ease((f - 0.12) / (H - 0.12)); set(lerp(-1.2, -0.6, u), lerp(6, 9.5, u), lerp(-7.5, -4 + B.fz * 0.4, u), 0, lerp(2.2, 1.6, u), B.wz - 1, lerp(58, 64, u)); } // 後ろの高い所へ上がりながら：みんなが、それぞれの技で障壁へ飛びかかる
          else if (f < H + 1.5) { const u = smooth(0, 1.5, f - H); set(lerp(-3.2, -5.5, u), lerp(3.6, 5.2, u), lerp(-9.5, -12, u), 0, lerp(3.4, 4.4, u), B.wz + 2, 66); } // 引いて：砕け散る障壁と、はじけ飛ぶ頭
          else { rear = true; const u = smooth(0, 1.2, f - H - 1.5); set(lerp(-2.6, -2.2, u), 1.4, B.fz + lerp(5.6, 6.2, u), 0.3, 1.4, B.fz, 50); } } // 前から：止まったみんな
        else chase();
        stage.back(rear);
      },
    });
    B.cam0 = cam0; B.stubs = stubs; B.cue = cue; B.heads = heads; B.rig = rig; B.T = T; Object.defineProperty(B, 'atk', { get: () => atk }); Object.defineProperty(B, 'queue', { get: () => queue });
    return B;
  }
  window.KagoBoss = { create };
})();
