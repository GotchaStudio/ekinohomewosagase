/* 走る舞台：レンガ造りの駅。ホームが左右にずらっと並び、主人公たちは真ん中のホーム（x=0）を縦に走る

   使い方：
     const stage = KagoStage.create(THREE);
     scene.add(stage.root);
     毎フレーム  stage.update(dt, v);   // v は走る速さ（m/秒）。舞台のほうが -Z へ流れる
     stage.travel                       走った距離。場所 p にある物は z = p - stage.travel に置く
   並び方：ホームは x = 0, ±20, ±40…、線路は x = stage.TRACKS（±10, ±30）。アーチの柱は p が 12 の倍数の所
   部品（作ると stage.root に入る）：
     stage.makePillar(p)    アーチの柱。smash() でレンガがバラバラに飛ぶ（上のアーチは残る）。stage.nextPillar(p) が次の場所
     stage.makeCrossing()   横から突っ込んでくる線路と警報機。場所は柱と柱の真ん中（12の倍数+6）にする
     stage.makeRubble()     瓦礫に崩れる新幹線。止まる所は side*stopX。blow(i, 強さ)＝へこみ、crack＝ひび（0〜1）、fall＝崩れ始めてからの秒数
     stage.makeCrush()     潰れる新幹線。place(side, side*(stopX - 押し込み量), z)。押し込み量が full で全部鉄くず
     stage.makeRound()      合気道で折り返す新幹線。使い方は同じ。立つ人は x = side*turnX、z = 線路 + turnR
     stage.makeSplit()      木刀で縦に割られた新幹線。place(side, x, z) は makeTrain と同じ
     stage.open(z)          z より奥の屋根・アーチ・柱を消す（ボス戦の青天井）。stage.back(true)＝後ろを振り返る画のとき、床を後ろへずらす
     stage.makeCars() / makeStub() / makeTower()   ボス戦の新幹線、突き刺さる柱、看板つきの巨大な柱
     stage.makeTrain()      新幹線。run(x, z, dir)＝線路に沿って走る、place(side, x, z)＝横から突っ込む。bend / up で車体が曲がる */
(function () {
  'use strict';

  function create(THREE) {
    const root = new THREE.Group(), flow = new THREE.Group(); root.add(flow);
    const PITCH = 20, GAP = 2.3, L = 12, LOOP = 24, NX = 3, ZL = 168, ZC = 48, BED = -0.3, TILE = 1.6; // ホームの間隔、線路の溝の半幅、柱の間隔、くり返しの長さ、左右に並ぶ数、奥行き
    const both = f => { f(-1); f(1); };
    let seed = 9; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
    const lam = (color, extra) => new THREE.MeshLambertMaterial({ color, ...extra });

    // ───────── レンガ ─────────
    const bricks = (joint, hue, sat, light) => canvas(512, 512, c => { // 横4個×縦8段で 1.6m 四方
      c.fillStyle = joint; c.fillRect(0, 0, 512, 512);
      for (let r = 0; r < 8; r++) for (let i = 0; i < 4; i++) {
        const x = i * 128 + (r % 2) * 64, h = hue + (rnd() - 0.5) * 9, l = light + (rnd() - 0.5) * 11;
        [x, x - 512].forEach(q => { c.fillStyle = `hsl(${h},${sat}%,${l}%)`; c.fillRect(q + 4, r * 64 + 4, 120, 56); c.fillStyle = 'rgba(255,235,215,.16)'; c.fillRect(q + 4, r * 64 + 4, 120, 7); c.fillStyle = 'rgba(40,10,10,.16)'; c.fillRect(q + 4, r * 64 + 52, 120, 8); });
      }
    });
    const wallBrick = lam(0xffffff, { map: bricks('#d9c8b4', 11, 48, 43) }), floorBrick = lam(0xffffff, { map: bricks('#a98a78', 17, 33, 63) }), stone = lam(0xf0e8d8), iron = lam(0x2f5a50);
    // 箱：模様の大きさが、箱の大きさに関係なくそろうように貼る
    const box = (w, h, d) => { const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, size = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; for (let i = 0; i < uv.count; i++) { const [a, b] = size[i >> 2]; uv.setXY(i, uv.getX(i) * a / TILE, uv.getY(i) * b / TILE); } return g; };
    // 屋根・アーチ・柱は、この面より奥（z が大きい側）を消せる：stage.open(z)
    const cutAt = new THREE.Plane(new THREE.Vector3(0, 0, -1), 1e4), cutMats = new Map(), sw = m => { if (!cutMats.has(m)) { const c = m.clone(); c.clippingPlanes = [cutAt]; cutMats.set(m, c); } return cutMats.get(m); };
    const put = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); flow.add(m); return m; };
    const homes = Array.from({ length: NX * 2 + 1 }, (_, i) => (i - NX) * PITCH), beds = homes.slice(0, -1).map(x => x + PITCH / 2), bays = Array.from({ length: 13 }, (_, i) => (i - 3) * L);
    const inst = (geo, mat, spots) => { const m = new THREE.InstancedMesh(geo, mat, spots.length), k = new THREE.Matrix4(); spots.forEach((s, i) => m.setMatrixAt(i, k.makeTranslation(...s))); m.frustumCulled = false; flow.add(m); return m; };
    const lines = (geo, mat, y, from, xs) => inst(geo, mat, from.flatMap(x => xs.map(d => [x + d, y, ZC]))); // 奥へまっすぐ伸びる物
    const flat = (w, d, u, v) => { const g = new THREE.PlaneGeometry(w, d), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v); g.rotateX(-Math.PI / 2); return g; };

    // ───────── ホームと線路 ─────────
    const WIDE = PITCH - GAP * 2, EDGE = WIDE / 2;
    lines(flat(WIDE, ZL, WIDE / TILE, ZL / TILE), floorBrick, 0, homes, [0]).receiveShadow = true;
    const dots = canvas(128, 128, c => { c.fillStyle = '#f2c21c'; c.fillRect(0, 0, 128, 128); c.strokeStyle = '#c99a10'; c.lineWidth = 4; c.strokeRect(0, 0, 128, 128); for (let i = 0; i < 16; i++) { const x = 16 + (i % 4) * 32, y = 16 + (i >> 2) * 32; c.fillStyle = '#c99a10'; c.beginPath(); c.arc(x + 1.5, y + 2, 10, 0, 7); c.fill(); c.fillStyle = '#ffdc52'; c.beginPath(); c.arc(x, y, 9, 0, 7); c.fill(); } });
    lines(flat(0.4, ZL, 1, ZL / 0.4), lam(0xffffff, { map: dots }), 0.006, homes, [1.1 - EDGE, EDGE - 1.1]).receiveShadow = true; // 点字ブロック
    lines(box(0.34, 0.34, ZL), stone, -0.165, homes, [0.15 - EDGE, EDGE - 0.15]); // 白い石のへり
    lines(flat(GAP * 2, ZL, 1, 1), lam(0x9d9690), BED, beds, [0]);
    inst(box(2.5, 0.06, 0.28), lam(0x6f6863), beds.flatMap(x => Array.from({ length: ZL }, (_, i) => [x, BED + 0.03, i + ZC - ZL / 2])));
    lines(box(0.09, 0.12, ZL), lam(0xc9d2d8), BED + 0.11, beds, [-0.72, 0.72]);

    // ───────── レンガのアーチ：ホームの真ん中を奥へ続く。柱の上のアーチは壊れない ─────────
    const SPRING = 4.4, RISE = 1.9, TOP = 7.3, COL = 0.8, HALF = L / 2 - COL, THICK = 1.2; // 柱の高さ、アーチの盛り上がり、壁の上端、柱の半幅、アーチの半幅、厚み
    const tee = new THREE.Shape(); tee.moveTo(-COL, SPRING); tee.lineTo(COL, SPRING); tee.absellipse(L / 2, SPRING, HALF, RISE, Math.PI, Math.PI / 2, true); tee.lineTo(L / 2, TOP); tee.lineTo(-L / 2, TOP); tee.lineTo(-L / 2, SPRING + RISE); tee.absellipse(-L / 2, SPRING, HALF, RISE, Math.PI / 2, 0, true);
    const teeGeo = new THREE.ExtrudeGeometry(tee, { depth: THICK, bevelEnabled: false, curveSegments: 24 }); teeGeo.translate(0, 0, -THICK / 2); { const uv = teeGeo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / TILE, uv.getY(i) / TILE); } teeGeo.rotateY(Math.PI / 2);
    const quarter = s => { const g = new THREE.TorusGeometry(HALF, 0.1, 8, 26, Math.PI / 2); if (s > 0) g.rotateZ(Math.PI / 2); g.scale(1, RISE / HALF, THICK / 0.2 + 0.5); g.translate(s * L / 2, SPRING, 0); g.rotateY(Math.PI / 2); return g; };
    const upper = [[teeGeo, wallBrick, 0], [quarter(1), stone, 0], [quarter(-1), stone, 0], [box(THICK + 0.26, 0.26, COL * 2 + 0.26), stone, SPRING + 0.02], [box(THICK + 0.24, 0.24, L), stone, TOP + 0.08]];
    const band = y => [box(THICK + 0.05, 0.14, COL * 2 + 0.05), stone, y], BANDS = [1.05, 1.95, 2.85];
    const column = [[box(THICK, SPRING, COL * 2), wallBrick, SPRING / 2], [box(THICK + 0.24, 0.36, COL * 2 + 0.24), stone, 0.18], ...BANDS.map(band)];
    upper.forEach(([g, m, y]) => inst(g, sw(m), homes.flatMap(x => bays.map(z => [x, y, z]))));
    column.forEach(([g, m, y]) => inst(g, sw(m), homes.filter(x => x).flatMap(x => bays.map(z => [x, y, z])))); // 主人公たちのホームの柱だけは、壊せる部品として別に置く

    // ───────── アーチの左右にかかるガラスの丸屋根と、外側を支える鉄柱 ─────────
    const RX = 3.45, RW = 3.1, ROOF = TOP + 0.16;
    const glass = canvas(512, 256, (c, w, h) => { const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#9fd6ee'); g.addColorStop(0.5, '#e9f8ff'); g.addColorStop(1, '#9fd6ee'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.strokeStyle = '#3f6d62'; c.lineWidth = 6; for (let i = 0; i <= 8; i++) { c.beginPath(); c.moveTo(i * w / 8, 0); c.lineTo(i * w / 8, h); c.stroke(); } c.lineWidth = 9; [0, h / 2, h].forEach(y => { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }); });
    { const g = new THREE.CylinderGeometry(RW, RW, ZL, 24, 1, true, -Math.PI / 2, Math.PI), uv = g.attributes.uv; g.rotateX(-Math.PI / 2); g.scale(1, 1.4 / RW, 1); for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * ZL / 4); lines(g, sw(new THREE.MeshBasicMaterial({ map: glass, side: THREE.DoubleSide })), ROOF, homes, [-RX, RX]); }
    { const g = new THREE.TorusGeometry(RW - 0.06, 0.08, 8, 28, Math.PI); g.scale(1, 1.4 / RW, 1.6); const at = (y, d) => homes.flatMap(x => [-1, 1].flatMap(s => bays.flatMap(z => [0, L / 2].map(q => [x + s * d, y, z + q])))); inst(g, sw(iron), at(ROOF, RX)); inst(box(RW * 2, 0.08, 0.08), sw(iron), at(ROOF, RX)); }
    { const at = (y, d, q = 0) => homes.flatMap(x => [-1, 1].flatMap(s => bays.map(z => [x + s * d, y, z + q]))); const E = RX + RW; inst(new THREE.CylinderGeometry(0.1, 0.13, TOP, 12), sw(iron), at(TOP / 2, E)); inst(box(0.42, 0.4, 0.42), sw(stone), at(0.2, E)); lines(box(0.2, 0.3, ZL), sw(iron), TOP + 0.08, homes, [-E, E]);
      inst(box(0.035, 1.9, 0.035), sw(iron), at(TOP - 0.85, RX, L / 2)); inst(new THREE.SphereGeometry(0.22, 18, 14), sw(new THREE.MeshBasicMaterial({ color: 0xfff1c4 })), at(TOP - 1.85, RX, L / 2)); } // つり下げ灯
    const stripes = canvas(128, 32, (c, w, h) => { c.fillStyle = '#f5c518'; c.fillRect(0, 0, w, h); c.fillStyle = '#26222a'; [-128, 0, 128].forEach(x => { c.beginPath(); c.moveTo(x, h); c.lineTo(x + 64, h); c.lineTo(x + 64 + 32, 0); c.lineTo(x + 32, 0); c.fill(); }); }), stripeMat = lam(0xffffff, { map: stripes });
    // ───────── 新幹線 ─────────
    const CAR = 20, HI = 2.9, LO = -0.95, py = y => (HI - y) / (HI - LO) * 256, px = z => z / CAR * 1024;
    const livery = nose => canvas(1024, 256, c => {
      c.fillStyle = '#fbfcff'; c.fillRect(0, 0, 1024, 256); c.fillStyle = '#dfe5ee'; c.fillRect(0, 0, 1024, py(2.55));
      c.fillStyle = '#1b4fb4'; c.fillRect(0, py(0.95), 1024, py(0.6) - py(0.95)); c.fillRect(0, py(0.5), 1024, py(0.42) - py(0.5)); c.fillStyle = '#7d8796'; c.fillRect(0, py(-0.45), 1024, 256);
      const end = nose ? 9.6 : CAR - 2.4; for (let z = 2.6; z < end; z += 1.15) { c.fillStyle = '#26303f'; c.beginPath(); c.roundRect(px(z), py(1.85), px(0.8), py(1.2) - py(1.85), 8); c.fill(); c.fillStyle = 'rgba(190,225,250,.45)'; c.fillRect(px(z) + 5, py(1.8), 9, py(1.3) - py(1.8)); }
      c.strokeStyle = '#8d97a6'; c.lineWidth = 3; [1.0, ...(nose ? [10.4] : [CAR - 1.9])].forEach(z => { c.strokeRect(px(z), py(2.1), px(0.9), py(-0.05) - py(2.1)); c.fillStyle = '#26303f'; c.fillRect(px(z + 0.25), py(1.85), px(0.4), py(1.25) - py(1.85)); });
      if (nose) { c.fillStyle = '#18202c'; c.beginPath(); c.moveTo(px(13.3), 0); c.lineTo(px(13.7), py(1.75)); c.lineTo(px(15.7), py(1.5)); c.lineTo(px(16.1), 0); c.fill(); } // 運転席の窓
    });
    const carGeo = nose => {
      const zs = nose ? [...Array.from({ length: 23 }, (_, i) => i / 2), ...Array.from({ length: 26 }, (_, i) => 11 + 9 * (i + 1) / 26), CAR + 0.02] : Array.from({ length: 41 }, (_, i) => i * CAR / 40), K = 40, pos = [], uv = [], idx = [];
      zs.forEach((z, r) => { const t = nose ? Math.min(1, Math.max(0, (z - 11) / 9)) : 0, last = nose && r === zs.length - 1, w = last ? 0.02 : 1.6 * (1 - 0.6 * Math.pow(t, 2.6)), top = last ? -0.38 : HI - 2.95 * Math.pow(t, 2.1), bot = last ? -0.42 : LO + 0.25 * t * t, cy = (top + bot) / 2, h = (top - bot) / 2;
        for (let i = 0; i <= K; i++) { const a = i / K * Math.PI * 2 - Math.PI / 2, ca = Math.cos(a), sa = Math.sin(a), y = cy + h * Math.sign(sa) * Math.pow(Math.abs(sa), 0.6); pos.push(w * Math.sign(ca) * Math.pow(Math.abs(ca), 0.5), y, z); uv.push(z / CAR, 1 - (HI - y) / (HI - LO)); if (r < zs.length - 1 && i < K) { const n = r * (K + 1) + i, m = n + K + 1; idx.push(n, n + 1, m, n + 1, m + 1, m); } } });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
    };
    const headGeo = carGeo(true), midGeo = carGeo(false), headMap = livery(true), midMap = livery(false);
    const CARS = 3, STEP = CAR + 0.35, SPAN = CARS * STEP - 0.35, LIFT = 0.85;
    // 割れた断面：車内の座席と、緑に焼けたふち
    const STOP_X = 2.42, CRUSH = 0.065, TURN_X = 3.3, TURN_R = 2.45, CUT_X = 1.8, insideMap = canvas(1024, 256, c => {
      c.fillStyle = '#2c2a30'; c.fillRect(0, 0, 1024, 256); c.fillStyle = '#e8dcc2'; c.fillRect(0, py(2.4), 1024, py(0.2) - py(2.4)); c.fillStyle = '#fff6d8'; c.fillRect(0, py(2.4), 1024, 8); c.fillStyle = '#7b6a5c'; c.fillRect(0, py(0.2), 1024, 12);
      for (let z = 0.9; z < CAR - 1; z += 1.1) { // 窓、荷物棚、座席（背もたれ・座面・脚・ひじかけ）
        c.fillStyle = '#9fd0ea'; c.beginPath(); c.roundRect(px(z + 0.1), py(1.9), px(0.75), py(1.3) - py(1.9), 8); c.fill();
        c.fillStyle = '#26508c'; c.beginPath(); c.moveTo(px(z + 0.02), py(1.5)); c.lineTo(px(z + 0.24), py(1.5)); c.lineTo(px(z + 0.36), py(0.72)); c.lineTo(px(z + 0.82), py(0.76)); c.lineTo(px(z + 0.82), py(0.52)); c.lineTo(px(z + 0.16), py(0.52)); c.fill();
        c.fillStyle = '#f4f4f0'; c.fillRect(px(z + 0.02), py(1.5), px(0.22), 14); c.fillStyle = '#4b4650'; c.fillRect(px(z + 0.36), py(0.52), px(0.2), py(0.2) - py(0.52)); c.fillRect(px(z + 0.3), py(0.98), px(0.42), 5); }
      c.fillStyle = '#8f8a86'; c.fillRect(0, py(2.08), 1024, 6);
    });
    const strip = (yTop, yBot) => { const pos = [], uv = [], idx = [], N = 180; for (let i = 0; i <= N; i++) { const z = -SPAN * i / N, d = Math.min(-z, SPAN + z), t = Math.max(0, 1 - d / 9), top = HI - 2.95 * Math.pow(t, 2.1), bot = LO + 0.25 * t * t; [yTop(top, bot), yBot(top, bot)].forEach(y => { pos.push(0, y, z); uv.push(z / CAR, 1 - (HI - y) / (HI - LO)); }); if (i < N) { const n = i * 2; idx.push(n, n + 1, n + 2, n + 1, n + 3, n + 2); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g; };
    const capParts = () => [[strip((a, b) => Math.max(b, a - 0.13), (a, b) => Math.min(a, b + 0.13)), new THREE.MeshBasicMaterial({ map: insideMap, side: THREE.DoubleSide })], ...[[(a, b) => a, (a, b) => Math.max(b, a - 0.14)], [(a, b) => Math.min(a, b + 0.14), (a, b) => b]].map(([a, b]) => [strip(a, b), new THREE.MeshBasicMaterial({ color: 0x4dff6a, side: THREE.DoubleSide })])];
    // 車体を、ひとかたまりずつの破片に分ける：三角形ごとに、属する破片の中心 aC を持たせる
    const shatter = geo => { const g = geo.toNonIndexed(), p = g.attributes.position, n = p.count, key = [], sum = {}, aC = new Float32Array(n * 3);
      for (let i = 0; i < n; i += 3) { const c = [0, 1, 2].map(k => (p.getComponent(i, k) + p.getComponent(i + 1, k) + p.getComponent(i + 2, k)) / 3), a = Math.atan2(c[1] - 1, c[0]) / Math.PI / 2 + 0.5, row = Math.floor((c[2] + 0.45 * Math.sin(a * 19)) / 1.15), k = row + ':' + Math.floor(a * 10 + (row % 2) * 0.5), s = sum[k] = sum[k] || [0, 0, 0, 0]; c.forEach((v, q) => { s[q] += v; }); s[3]++; key.push(k); }
      for (let i = 0; i < n; i++) { const s = sum[key[Math.floor(i / 3)]]; aC.set([s[0] / s[3], s[1] / s[3], s[2] / s[3]], i * 3); } g.setAttribute('aC', new THREE.BufferAttribute(aC, 3)); return g; };
    function makeTrain(hs = 0) { // hs=4：3発でへこみ、ひびが入って瓦礫に崩れる
      // hs：0＝まるごと、±1＝縦に割れた片側、2＝合気道で折り返す、3＝止められて潰れる
      // 車体をゴムのように曲げる：bend=中央（主人公の頭上）で持ち上がる高さ、up=通りすぎた先で空へ打ち上がる強さ
      const u = { wide: { value: 6.8 }, bend: { value: 0 }, up: { value: 0 }, side: { value: 1 }, axis: { value: 0 }, hs: { value: hs }, nose: { value: 0 }, sq: { value: 0 }, fall: { value: 0 }, crack: { value: 0 }, dent: { value: [0, 1, 2].map(() => new THREE.Vector4()) } };
      const bendy = m => { if (hs === 4) {
          m.side = THREE.DoubleSide; m.customProgramCacheKey = () => 'kago-rubble'; m.onBeforeCompile = s => { Object.assign(s.uniforms, u);
            s.vertexShader = 'attribute vec3 aC; uniform float side, axis, nose, fall, crack; uniform vec4 dent[3]; varying float vCr; varying vec3 vP;\nfloat rub(vec3 p, float k) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72)) + k) * 4375.85); }\n' + s.vertexShader.replace('#include <project_vertex>', `vec4 wp = modelMatrix * vec4(transformed, 1.); vec3 wc = (modelMatrix * vec4(aC, 1.)).xyz, r = vec3(rub(aC, 0.), rub(aC, 2.1), rub(aC, 4.7)); float am = 0., b = side * wc.x - nose;
              for (int i = 0; i < 3; i++) { vec3 dc = vec3(side * (nose + dent[i].x), dent[i].y, axis + dent[i].z), q = wp.xyz - dc; float f = exp(-dot(q, q) / .42) * dent[i].w; wp.xyz += normalize(vec3(dc.x + side * .6, 1.5, axis) - dc) * f * .85; am = max(am, smoothstep(.06, .5, f)); }
              wp.xyz += (vec3(0., wc.y - 1.5, wc.z - axis) * .07 + (r - .5) * .16) * crack; am = max(am, crack * .3 * r.x);
              if (fall > 0.) { // 鼻先から後ろへ、下から順に抜け落ちて、積み重なる
                float tt = max(0., fall - b * .012 - max(0., wc.y) * .05 - r.x * .16), h0 = .1 + r.y * .8, tl = sqrt(max(.01, wc.y - h0) / 7.5), k = min(tt, tl), an = (r.z - .5) * 9. * k; vec3 rel = wp.xyz - wc, ax = normalize(r - .5 + .01);
                rel = rel * cos(an) + cross(ax, rel) * sin(an) + ax * dot(ax, rel) * (1. - cos(an)); wc.y += -7.5 * k * k + .22 * r.z * abs(sin((tt - k) * 10.)) * exp(-(tt - k) * 6.); wc.x += side * (r.x - .4) * 2. * k; wc.z += ((wc.z - axis) * .7 + (r.y - .5) * 2.4) * k; wp.xyz = wc + rel; wp.y = max(.03, wp.y); am = max(am, .7 * smoothstep(0., .12, tt)); }
              vCr = am; vec4 mvPosition = viewMatrix * wp; vP = mvPosition.xyz; gl_Position = projectionMatrix * mvPosition;`);
            s.fragmentShader = 'varying float vCr; varying vec3 vP;\n' + s.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
              if (vCr > .01) { vec3 fn = normalize(cross(dFdx(vP), dFdy(vP))); float li = .3 + .8 * abs(dot(fn, normalize(vec3(.35, .8, .45)))); gl_FragColor.rgb = mix(gl_FragColor.rgb, (gl_FragColor.rgb * .72 + vec3(.05, .045, .045)) * li, vCr); if (!gl_FrontFacing) gl_FragColor.rgb *= .5; }`); }; return m; }
        if (hs === 3) { // 手のひら（STOP_X）で先頭が止まり、後ろから順に追突して潰れていく。潰れた所は、しわくちゃの鉄に変わる
          m.side = THREE.DoubleSide; m.customProgramCacheKey = () => 'kago-crush'; m.onBeforeCompile = s => { Object.assign(s.uniforms, u);
            s.vertexShader = 'uniform float side, axis, nose, sq; varying float vCr; varying vec3 vP;\n' + s.vertexShader.replace('#include <project_vertex>', `vec4 wp = modelMatrix * vec4(transformed, 1.); float S = ${STOP_X.toFixed(2)}, b = side * wp.x - nose, c = max(0., S - nose) / ${(1 - CRUSH).toFixed(3)}, am = b < c ? min(1., (c - b) * .45) : 0., lat = wp.z - axis, hh = wp.y; vCr = am;
              if (b < c) { float x = S + ${CRUSH.toFixed(3)} * b + am * (.32 * sin(b * 4.7 + lat * 3. + hh * 2.1) + .16 * sin(b * 9.1 - hh * 5.)); hh += am * (1.1 * exp(-b * b * .12) + .38 * sin(b * 2.3 + lat * 2.9 + 1.7) + .17 * sin(b * 6.1 + lat * 6.)); lat = lat * (1. + .12 * am) + am * (.4 * sin(b * 3.1 + hh * 2.3) + .18 * sin(b * 7.3 + lat * 4.));
                hh = max(.06, hh * (1. - .38 * sq)); lat *= 1. - .16 * sq; wp.x = side * max(S, x); wp.y = hh; wp.z = axis + lat; }
              vec4 mvPosition = viewMatrix * wp; vP = mvPosition.xyz; gl_Position = projectionMatrix * mvPosition;`);
            s.fragmentShader = 'varying float vCr; varying vec3 vP;\n' + s.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
              if (vCr > .01) { vec3 fn = normalize(cross(dFdx(vP), dFdy(vP))); float li = .3 + .8 * abs(dot(fn, normalize(vec3(.35, .8, .45)))), sp = pow(abs(dot(fn, normalize(vec3(-.4, .55, .7)))), 14.); gl_FragColor.rgb = mix(gl_FragColor.rgb, (gl_FragColor.rgb * .42 + vec3(.1, .098, .1)) * li + sp * .3, vCr * .92); }`); }; return m; }
        if (hs === 2) { // 合気道：手の所（TURN_X）から半円を描いて折り返し、ひっくり返りながら来た方へ飛んでいく
          m.customProgramCacheKey = () => 'kago-round'; m.onBeforeCompile = s => { Object.assign(s.uniforms, u);
            s.vertexShader = 'uniform float side, axis;\n' + s.vertexShader.replace('#include <project_vertex>', `vec4 wp = modelMatrix * vec4(transformed, 1.); float R = ${TURN_R.toFixed(2)}, d = max(0., ${TURN_X.toFixed(2)} - side * wp.x), ph = min(d / R, 3.14159), e = max(0., d - 3.14159 * R), lat = wp.z - axis, ro = min(max(0., e - 3.) * .07, 3.4), hh = wp.y - 1.9;
              if (d > 0.) { float l2 = lat * cos(ro) - hh * sin(ro); hh = lat * sin(ro) + hh * cos(ro); wp.x = side * (${TURN_X.toFixed(2)} - R * sin(ph) + e + l2 * sin(ph)); wp.z = axis + R * (1. - cos(ph)) + l2 * cos(ph); wp.y = 1.9 + hh + .02 * pow(max(0., e - 4.), 2.); } vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;`); }; return m; }
        if (hs) { // 木刀の所（CUT_X）を過ぎた部分から、左右へ開いて外へ倒れる
          m.customProgramCacheKey = () => 'kago-split'; m.onBeforeCompile = s => { Object.assign(s.uniforms, u);
            s.vertexShader = 'uniform float side, axis, hs; varying float vLat;\n' + s.vertexShader.replace('#include <project_vertex>', `vec4 wp = modelMatrix * vec4(transformed, 1.); vLat = (wp.z - axis) * hs; float past = max(0., ${CUT_X.toFixed(2)} - side * wp.x), th = hs * min(past * .022, .8), lat = wp.z - axis, hh = wp.y; wp.z = axis + lat * cos(th) + hh * sin(th) + hs * (1.75 * (1. - exp(-past * .9)) + past * .05); wp.y = hh * cos(th) - lat * sin(th) + abs(sin(th)) * 1.6; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;`);
            s.fragmentShader = 'varying float vLat;\n' + s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vLat < -.01) discard;'); }; return m; }
        m.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.vertexShader = 'uniform float bend, up, side, wide;\n' + s.vertexShader.replace('#include <project_vertex>', 'vec4 wp = modelMatrix * vec4(transformed, 1.); float past = max(0., -side * wp.x - 5.); wp.y += bend * exp(-wp.x * wp.x / (wp.x > 0. ? wide : 6.8)) + up * pow(past, 1.5) * .06; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;'); }; return m; };
      const headMat = bendy(lam(0xffffff, { map: headMap })), midMat = bendy(lam(0xffffff, { map: midMap })), black = bendy(lam(0x20242c)), lamp = bendy(new THREE.MeshBasicMaterial({ color: 0xfff6cf })), red = bendy(new THREE.MeshBasicMaterial({ color: 0xff4a3c }));
      const g = new THREE.Group(); g.position.y = LIFT; g.visible = false; root.add(g); // 原点は先頭の鼻先
      const add = (geo, mat, parent) => { const m = new THREE.Mesh(hs === 4 ? shatter(geo) : geo, mat); m.frustumCulled = false; parent.add(m); return m; };
      const end = (z, turn, light) => { const e = new THREE.Group(); e.position.z = z; e.rotation.y = turn; add(headGeo, headMat, e); both(s => { const b = add(new THREE.SphereGeometry(0.15, 14, 10), light, e); b.scale.set(1, 0.7, 2.2); b.position.set(s * 0.74, 0.92, 17.55); }); g.add(e); };
      end(-CAR, 0, lamp); end(-SPAN + CAR, Math.PI, red);
      for (let i = 1; i < CARS - 1; i++) add(midGeo, midMat, g).position.z = -i * STEP - CAR;
      for (let i = 1; i < CARS; i++) add(new THREE.BoxGeometry(2.7, 3.2, 0.6), black, g).position.set(0, 0.95, -i * STEP + 0.17);
      if (Math.abs(hs) === 1) capParts().forEach(([geo, mat]) => add(geo, bendy(mat), g));
      return { group: g, span: SPAN, u, set squash(v) { u.sq.value = v; }, set bend(v) { u.bend.value = v; }, set wide(v) { u.wide.value = v; }, get bend() { return u.bend.value; }, set up(v) { u.up.value = v; }, place(side, x, z) { u.side.value = side; u.axis.value = z; u.nose.value = side * x; g.position.set(x, LIFT, z); g.rotation.y = -side * Math.PI / 2; g.visible = true; }, run(x, z, dir) { g.position.set(x, LIFT, z); g.rotation.y = dir > 0 ? 0 : Math.PI; g.visible = true; }, hide() { g.visible = false; u.bend.value = u.up.value = 0; u.wide.value = 6.8; } };
    }

    function makeRubble() { // 殻の破片は車体のシェーダーで、中身のかたまりは下の chunks で落とす
      const q = makeTrain(4), u = q.u, N = 230, any = (a, b) => a + rnd() * (b - a), SPOTS = [[2.5, 2.0, 0.85], [5.4, 3.0, 1.0], [4.3, 1.3, 1.35]], o = new THREE.Object3D(), c = new THREE.Color(); // SPOTS：3発が入る所（鼻先からの奥行き、高さ、カメラ側への横ずれ）
      const chunks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ flatShading: true }), N); chunks.frustumCulled = false; chunks.castShadow = true; chunks.visible = false; root.add(chunks);
      const bits = Array.from({ length: N }, (_, i) => { chunks.setColorAt(i, c.setHex([0xe9edf3, 0xc3cad4, 0x8d97a6, 0x5a5f69, 0x1b4fb4, 0x3a3d45][i % 6])); const b = 0.6 + 27 * Math.pow(rnd(), 1.4), top = 3.5 - 2.7 * Math.pow(Math.max(0, 1 - b / 9), 2.1), z = any(-1.15, 1.15); return { b, y: any(0.3, Math.max(0.5, top)), z, rest: 0.1 + any(0, 0.95) * (1 - Math.abs(z) / 1.6), vx: any(-1, 1.1), vz: any(-1.6, 1.6) + z * 0.6, w: [any(-6, 6), any(-6, 6), any(-6, 6)], s: [any(0.12, 0.4), any(0.1, 0.27), any(0.12, 0.36)], d: any(0, 0.16) }; });
      const { place, hide } = q; let fall = 0;
      Object.defineProperties(q, { fall: { get: () => fall, set(v) { fall = u.fall.value = v; } }, crack: { set(v) { u.crack.value = v; } } });
      return Object.assign(q, { stopX: 1.3, spots: SPOTS, blow(i, v) { u.dent.value[i].set(...SPOTS[i], v); },
        reset() { q.fall = 0; q.crack = 0; SPOTS.forEach((_, i) => q.blow(i, 0)); hide(); chunks.visible = false; }, hide() { q.reset(); },
        place(side, x, z) { place(side, x, z); chunks.visible = fall > 0; if (!chunks.visible) return; chunks.position.set(x, 0, z);
          bits.forEach((p, i) => { const tt = Math.max(0, fall - p.b * 0.012 - p.y * 0.05 - p.d), tl = Math.sqrt(Math.max(0.01, p.y - p.rest) / 7.5), k = Math.min(tt, tl), e = tt - k; o.position.set(side * (p.b + p.vx * k), p.y - 7.5 * k * k + 0.2 * Math.abs(Math.sin(e * 10)) * Math.exp(-e * 6), p.z + p.vz * k); o.rotation.set(p.w[0] * k, p.w[1] * k, p.w[2] * k); if (tt > 0) o.scale.set(...p.s); else o.scale.setScalar(0); o.updateMatrix(); chunks.setMatrixAt(i, o.matrix); }); chunks.instanceMatrix.needsUpdate = true; } });
    }
    function makeCrush() { const q = makeTrain(3); q.stopX = STOP_X; q.full = SPAN * (1 - CRUSH) + 2.5; return q; }
    function makeRound() { const q = makeTrain(2); q.turnX = TURN_X; q.turnR = TURN_R; return q; }
    function makeSplit() { const h = [makeTrain(1), makeTrain(-1)]; return { span: SPAN, cutX: CUT_X, place(side, x, z) { h.forEach(q => q.place(side, x, z)); }, hide() { h.forEach(q => q.hide()); } }; }

    // ───────── 横から突っ込んでくる線路と、警報機、ヘッドライトの光 ─────────
    const beamMap = canvas(256, 64, (c, w, h) => { const im = c.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, a = Math.pow(x / w, 1.4) * Math.pow(Math.sin(y / h * Math.PI), 1.2); im.data[i] = 255; im.data[i + 1] = 246; im.data[i + 2] = 190; im.data[i + 3] = a * 235; } c.putImageData(im, 0, 0); });
    const pole = lam(0xf2f2ee), dark = lam(0x2a262c), slab = lam(0x6b666b), rail = lam(0xdfe6ea), CROSS = 110, slabGeo = new THREE.BoxGeometry(CROSS, 0.3, 3.7), edgeGeo = flat(CROSS, 0.34, CROSS / 1.3, 1), railGeo = new THREE.BoxGeometry(CROSS, 0.05, 0.1);
    function makeCrossing() {
      const g = new THREE.Group(); g.visible = false; root.add(g);
      const add = (geo, mat, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(0, y, z); m.receiveShadow = true; g.add(m); }; add(slabGeo, slab, -0.138, 0); both(s => { add(edgeGeo, stripeMat, 0.016, s * 1.68); add(railGeo, rail, 0.03, s * 0.72); });
      const signals = [-1, 1].map(s => { // 警報機：来るほうの側だけが点滅する
        const p = new THREE.Group(); p.position.set(s * 3.1, 0, -2.3); g.add(p); const part = (geo, mat, x, y, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; p.add(m); return m; };
        for (let i = 0; i < 6; i++) part(new THREE.CylinderGeometry(0.055, 0.055, 0.42, 12), i % 2 ? pole : dark, 0, 0.21 + i * 0.42);
        both(k => { const b = part(new THREE.BoxGeometry(1, 0.15, 0.04), stripeMat, 0, 2.35, k * 0.022); b.rotation.z = k * 0.62; }); part(new THREE.BoxGeometry(0.95, 0.12, 0.08), dark, 0, 1.72);
        const lamps = [-1, 1].map(k => { part(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 20), dark, k * 0.34, 1.72, -0.05).rotation.x = Math.PI / 2; const l = part(new THREE.SphereGeometry(0.14, 16, 12), new THREE.MeshBasicMaterial({ color: 0x4a1514 }), k * 0.34, 1.72, -0.1); return l; });
        return { s, lamps, p };
      });
      const beam = new THREE.Mesh(new THREE.PlaneGeometry(14, 3.8), new THREE.MeshBasicMaterial({ map: beamMap, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); beam.rotation.x = -Math.PI / 2; beam.position.y = 0.05; g.add(beam);
      return { group: g, posts(on) { signals.forEach(q => { q.p.visible = on; }); }, set(z, side, warn, time, light) { // warn：点滅中か、light 0〜1：ヘッドライトの届き具合
        g.position.z = z; g.visible = z > -14 && z < 90; beam.scale.x = side; beam.material.side = THREE.DoubleSide; beam.material.opacity = light; beam.visible = light > 0.01;
        signals.forEach(q => q.lamps.forEach((l, i) => { const on = warn && q.s === side && (Math.floor(time * 7) % 2 === i); l.material.color.setHex(on ? 0xff2a1c : 0x4a1514); l.scale.setScalar(on ? 1.35 : 1); }));
      } };
    }

    // ───────── アーチの柱：当たるとレンガ1個ずつに分かれて飛ぶ ─────────
    const BH = 0.244, BZ = COL * 2 / 3, dummy = new THREE.Object3D(), col = new THREE.Color(), any = (a, b) => a + Math.random() * (b - a), cells = [];
    for (let r = 0; r < Math.round(SPRING / BH); r++) for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) { const y = (r + 0.5) * BH; cells.push({ x: (i - 1) * THICK / 3, y, z: (k - 1) * BZ, white: y < 0.4 || BANDS.some(b => Math.abs(y - b) < 0.12) }); }
    const brickGeo = new THREE.BoxGeometry(THICK / 3 - 0.02, BH - 0.02, BZ - 0.02);
    class Pillar {
      constructor(z) {
        this.whole = new THREE.Group(); column.forEach(([g, m, y]) => { const q = new THREE.Mesh(g, m); q.position.y = y; q.castShadow = true; this.whole.add(q); });
        this.m = new THREE.InstancedMesh(brickGeo, new THREE.MeshLambertMaterial(), cells.length); this.m.castShadow = true; this.m.frustumCulled = false; root.add(this.whole, this.m);
        cells.forEach((c, i) => this.m.setColorAt(i, c.white ? col.setHex(0xf0e8d8) : col.setHSL(any(0.015, 0.04), any(0.5, 0.62), any(0.3, 0.42)))); this.reset(z);
      }
      get front() { return this.z - stage.travel - COL; }
      reset(z) { this.z = z; this.broken = false; this.whole.visible = true; this.m.visible = false; }
      smash(v) {
        this.broken = true; this.whole.visible = false; this.m.visible = true;
        this.b = cells.map(c => { const near = Math.exp(-(((c.y - 0.9) / 1.3) ** 2)), s = c.x > 0.1 ? 1 : c.x < -0.1 ? -1 : Math.random() < 0.5 ? -1 : 1; return { p: new THREE.Vector3(c.x, c.y, c.z), v: new THREE.Vector3(s * (any(1.5, 5) + near * any(1, 5)), any(-0.5, 2.5) + near * any(1, 6), v * (0.35 + near * any(0.5, 1.2)) + any(-1.5, 1.5)), q: new THREE.Euler(), w: new THREE.Vector3(any(-10, 10), any(-10, 10), any(-10, 10)) }; });
      }
      step(dt) {
        const z = this.z - stage.travel; this.whole.position.z = z; if (!this.broken) return;
        this.b.forEach((b, i) => {
          b.v.y -= 14 * dt; b.p.addScaledVector(b.v, dt); b.q.x += b.w.x * dt; b.q.y += b.w.y * dt; b.q.z += b.w.z * dt;
          const low = Math.abs(b.p.x) > EDGE ? BED + BH / 2 : BH / 2; if (b.p.y < low) { b.p.y = low; b.v.y = Math.abs(b.v.y) > 1 ? -b.v.y * 0.35 : 0; b.v.x *= 0.6; b.v.z *= 0.6; b.w.multiplyScalar(0.5); }
          dummy.position.set(b.p.x, b.p.y, b.p.z + z); dummy.rotation.copy(b.q); dummy.updateMatrix(); this.m.setMatrixAt(i, dummy.matrix);
        });
        this.m.instanceMatrix.needsUpdate = true;
      }
      remove() { root.remove(this.whole, this.m); this.m.dispose(); }
    }

    // ───────── ボス戦の部品 ─────────
    // 3両ばらばらに動かせる新幹線。[先頭（原点＝後ろの連結部）、中間（原点＝車体の中心）、後尾（原点＝前の連結部）]
    function makeCars() {
      const black = lam(0x20242c), car = (geo, map, z, turn) => { const c = new THREE.Group(), m = new THREE.Mesh(geo, lam(0xffffff, { map })); m.position.z = z; m.rotation.y = turn; m.castShadow = true; c.add(m); return c; };
      const f = car(headGeo, headMap, 0.35, 0), m = car(midGeo, midMap, -CAR / 2, 0), b = car(headGeo, headMap, -0.35, Math.PI);
      [[f, 1, 0xfff6cf], [b, -1, 0xff4a3c]].forEach(([c, d, color]) => both(s => { const l = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), new THREE.MeshBasicMaterial({ color })); l.scale.set(1, 0.7, 2.2); l.position.set(s * 0.74, 0.92, d * 17.9); c.add(l); }));
      both(s => { const q = new THREE.Mesh(new THREE.BoxGeometry(2.7, 3.2, 1.1), black); q.position.set(0, 0.95, s * (CAR / 2 + 0.17)); m.add(q); });
      return [f, m, b];
    }
    // 地面に突き刺さった、折れた柱。fly＝飛んでくる途中、stand＝刺さった、smash＝砕ける
    function makeStub() {
      const ROWS = 13, H = ROWS * BH, g = new THREE.Group(), body = new THREE.Group(), tilt = new THREE.Euler(), M = new THREE.Matrix4(), cellsS = []; g.visible = false; root.add(g); g.add(body); body.position.y = -0.45;
      const part = (geo, mat, y) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = true; body.add(m); }; part(box(THICK, H, COL * 2), wallBrick, H / 2); [1.05, 1.95].forEach(y => part(box(THICK + 0.05, 0.14, COL * 2 + 0.05), stone, y));
      for (let r = 0; r < ROWS; r++) for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) cellsS.push([(i - 1) * THICK / 3, (r + 0.5) * BH, (k - 1) * BZ, Math.abs((r + 0.5) * BH - 1.05) < 0.12 || Math.abs((r + 0.5) * BH - 1.95) < 0.12]);
      { const j = new THREE.InstancedMesh(brickGeo, wallBrick, 7); [[-0.4, 0, -0.5], [0, 0, 0], [0.4, 0, 0.5], [0.4, 0, 0], [0, 0, 0.5], [0.4, 1, 0.5], [0, 1, 0.5]].forEach(([x, u, z], i) => { dummy.position.set(x, H + (u + 0.5) * BH, z); dummy.rotation.set(0, any(-0.1, 0.1), 0); dummy.updateMatrix(); j.setMatrixAt(i, dummy.matrix); }); body.add(j); } // 折れ口のギザギザ
      const dirt = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.3, 0), lam(0x9a7a68), 9); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28; dummy.position.set(Math.cos(a) * any(0.8, 1.1), 0.05, Math.sin(a) * any(0.95, 1.3)); dummy.rotation.set(any(0, 3), any(0, 3), 0); dummy.scale.setScalar(any(0.6, 1.2)); dummy.updateMatrix(); dirt.setMatrixAt(i, dummy.matrix); } dummy.scale.setScalar(1); g.add(dirt);
      const bits = new THREE.InstancedMesh(brickGeo, new THREE.MeshLambertMaterial(), cellsS.length); bits.frustumCulled = false; bits.castShadow = true; bits.visible = false; root.add(bits); cellsS.forEach((c, i) => bits.setColorAt(i, c[3] ? col.setHex(0xf0e8d8) : col.setHSL(any(0.015, 0.04), any(0.5, 0.62), any(0.3, 0.42)))); let list = null, z = 0, x = 0;
      const shade = new THREE.Mesh(new THREE.CircleGeometry(1.25, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x2a1410, transparent: true, opacity: 0, depthWrite: false })); shade.visible = false; root.add(shade); // 落ちてくる所の影
      return {
        reset() { list = null; bits.visible = false; tilt.set(any(-0.32, 0.22), any(-0.6, 0.6), any(-0.34, 0.34)); }, hide() { g.visible = bits.visible = shade.visible = false; list = null; },
        fly(px, y, pz, spin) { g.visible = true; dirt.visible = false; g.position.set(px, y, pz); body.rotation.set(tilt.x + spin, tilt.y, tilt.z + spin * 0.6); shade.visible = false; },
        stand(px, pz) { x = px; z = pz; if (list) return; g.visible = dirt.visible = true; g.position.set(px, 0, pz); body.rotation.copy(tilt); },
        smash(v) { g.visible = false; bits.visible = true; body.updateMatrix(); M.copy(body.matrix); list = cellsS.map(c => { const p = new THREE.Vector3(c[0], c[1], c[2]).applyMatrix4(M), near = Math.exp(-(((p.y - 0.9) / 1.3) ** 2)), s = c[0] > 0.1 ? 1 : c[0] < -0.1 ? -1 : Math.random() < 0.5 ? -1 : 1; return { p, v: new THREE.Vector3(s * (any(1.5, 5) + near * any(1, 5)), any(-0.5, 2.5) + near * any(1, 6), v * (0.35 + near * any(0.5, 1.2)) + any(-1.5, 1.5)), q: new THREE.Euler(tilt.x, tilt.y, tilt.z), w: new THREE.Vector3(any(-10, 10), any(-10, 10), any(-10, 10)) }; }); },
        step(dt) { if (!list) return; list.forEach((b, i) => { b.v.y -= 14 * dt; b.p.addScaledVector(b.v, dt); b.q.x += b.w.x * dt; b.q.y += b.w.y * dt; b.q.z += b.w.z * dt; if (b.p.y < BH / 2) { b.p.y = BH / 2; b.v.y = Math.abs(b.v.y) > 1 ? -b.v.y * 0.35 : 0; b.v.x *= 0.6; b.v.z *= 0.6; b.w.multiplyScalar(0.5); } dummy.position.set(b.p.x + x, b.p.y, b.p.z + z); dummy.rotation.copy(b.q); dummy.updateMatrix(); bits.setMatrixAt(i, dummy.matrix); }); bits.instanceMatrix.needsUpdate = true; },
      };
    }
    // 最後に出てくる、一際大きなレンガの柱。てっぺんの看板（駅名標ふう）に点数を出す
    function makeTower() {
      const g = new THREE.Group(), H = 17; g.visible = false; root.add(g); const part = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
      part(box(5.2, H, 5.2), wallBrick, 0, H / 2, 0); part(box(6.4, 1.2, 6.4), stone, 0, 0.6, 0); [4.2, 8, 11.8].forEach(y => part(box(5.5, 0.45, 5.5), stone, 0, y, 0)); part(box(6.2, 0.7, 6.2), stone, 0, H, 0);
      both(s => part(new THREE.CylinderGeometry(0.16, 0.16, 6.4, 14), iron, s * 4.2, H + 3.3, 0)); both(s => part(box(0.3, 0.3, 4.4), iron, s * 2.6, H + 0.5, 0)); part(box(9.2, 0.3, 0.4), iron, 0, H + 0.75, 0); part(box(11.2, 5.6, 0.3), iron, 0, H + 4, 0);
      const cv = document.createElement('canvas'); cv.width = 1408; cv.height = 688; const c = cv.getContext('2d'), map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; const board = part(new THREE.PlaneGeometry(10.8, 5.28), new THREE.MeshBasicMaterial({ map }), 0, H + 4, -0.17); board.rotation.y = Math.PI;
      const F = '"Yu Gothic UI", "Meiryo", sans-serif';
      return { group: g, top: H + 4, place(z) { g.visible = z < 90; g.position.z = z; },
        draw(u, tally, points = { just: 0, brick: 0, max: 0, top: 0 }) { // u 0〜1：数字が上がっていく進み具合
          const total = tally.just * points.just + tally.brick * points.brick + tally.max * points.max + tally.top * points.top, n = Math.round(total * u);
          c.fillStyle = '#fdfdf8'; c.fillRect(0, 0, 1408, 688); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#2b2a30'; c.font = `800 74px ${F}`; c.fillText('スコア', 704, 78);
          c.font = `900 236px ${F}`; c.fillText(n.toLocaleString('ja-JP'), 704, 262); c.fillStyle = '#b23a26'; c.fillRect(0, 414, 1408, 74); c.fillStyle = '#ffd23a'; c.beginPath(); c.rect(667, 414, 74, 74); c.fill(); c.fillStyle = '#fdfdf8'; both(s => { c.beginPath(); c.moveTo(704 + s * 640, 451); c.lineTo(704 + s * 596, 424); c.lineTo(704 + s * 596, 478); c.fill(); });
          [['ジャスト', tally.just, '回', 190], ['レンガの柱', tally.brick, '本', 510], ['最大コンボ', tally.max, '', 830], ['最高速度', tally.top, 'km/h', 1175]].forEach(([a, k, b, x]) => { c.fillStyle = '#6a6670'; c.font = `700 46px ${F}`; c.fillText(a, x, 538); c.fillStyle = '#2b2a30'; c.font = `900 84px ${F}`; const s = String(Math.round(k * u)); if (b === 'km/h') { const w = c.measureText(s).width; c.fillText(s, x - 44, 620); c.font = `800 40px ${F}`; c.fillText(b, x + w / 2 + 8, 632); } else c.fillText(s + b, x, 620); }); map.needsUpdate = true;
        } };
    }

    let shift = 0; const slide = () => { flow.position.z = -(stage.travel % LOOP) - shift; };
    const stage = { root, open(z) { cutAt.constant = z; }, back(on) { shift = on ? LOOP * 3 : 0; slide(); }, makeCars, makeStub, makeTower, TRACKS: [-30, -10, 10, 30], BAY: L, travel: 0, makeTrain: () => makeTrain(), makeSplit, makeRound, makeCrush, makeRubble, makeCrossing, nextPillar: p => (Math.floor(p / L + 1e-6) + 1) * L, makePillar: z => new Pillar(z), update(dt, v) { stage.travel += v * dt; slide(); } };
    stage.update(0, 0);
    return stage;
  }
  window.KagoStage = { create };
})();
