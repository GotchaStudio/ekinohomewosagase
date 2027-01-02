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
     stage.makeShred()      蹴りに貫かれて、中からはじけ飛ぶ新幹線。eye＝蹴りの先がどこまで進んだか（side をかけた位置）、rate＝貫く速さ（m/秒）
     stage.makeWreck()      一発でぐちゃぐちゃになって飛んでいく新幹線。crumple＝潰れ具合 0〜1、spin＝回転、fly.set(奥へ, 上へ, 横へ)
     stage.makeRound()      合気道で空へ受け流される新幹線。使い方は同じ。立つ人は x = side*turnX、z = 線路の上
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
    const SPRING = 4.4, RISE = 1.9, TOP = 7.3, COL = 1.6, HALF = L / 2 - COL, THICK = 2.4; // 柱の高さ、アーチの盛り上がり、壁の上端、柱の半幅、アーチの半幅、厚み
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
    const WRECK = 0.15, STOP_X = 2.42, CRUSH = 0.065, TURN_X = 3.3, CUT_X = 1.8, insideMap = canvas(1024, 256, c => {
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
      // hs：0＝まるごと、±1＝縦に割れた片側、2＝合気道で空へ反り上がる、3＝止められて潰れる、5＝光線で先頭から蒸発する
      // 車体をゴムのように曲げる：bend=中央（主人公の頭上）で持ち上がる高さ、up=通りすぎた先で空へ打ち上がる強さ
      const u = { wide: { value: 6.8 }, bend: { value: 0 }, up: { value: 0 }, side: { value: 1 }, axis: { value: 0 }, hs: { value: hs }, nose: { value: 0 }, sq: { value: 0 }, fall: { value: 0 }, crack: { value: 0 }, sand: { value: 0 }, burn: { value: -9 }, ink: { value: 0 }, wreck: { value: 0 }, spin: { value: 0 }, eye: { value: 1 }, rate: { value: 55 }, fly: { value: new THREE.Vector3() }, dent: { value: [0, 1, 2].map(() => new THREE.Vector4()) } };
      const bendy = m => { if (hs === 4) {
          m.side = THREE.DoubleSide; m.customProgramCacheKey = () => 'kago-rubble'; m.onBeforeCompile = s => { Object.assign(s.uniforms, u);
            s.vertexShader = 'attribute vec3 aC; uniform float side, axis, nose, fall, crack; uniform vec4 dent[3]; varying float vCr; varying vec3 vP;\nfloat rub(vec3 p, float k) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72)) + k) * 4375.85); }\n' + s.vertexShader.replace('#include <project_vertex>', `vec4 wp = modelMatrix * vec4(transformed, 1.); vec3 wc = (modelMatrix * vec4(aC, 1.)).xyz, r = vec3(rub(aC, 0.), rub(aC, 2.1), rub(aC, 4.7)); float am = 0., b = side * wc.x - nose;
              for (int i = 0; i < 3; i++) { vec3 dc = vec3(side * (nose + dent[i].x), dent[i].y, axis + dent[i].z), q = wp.xyz - dc; float f = exp(-dot(q, q) / .42) * dent[i].w; wp.xyz += normalize(vec3(dc.x + side * .6, 1.5, axis) - dc) * f * .85; am = max(am, smoothstep(.06, .5, f)); }
              wp.xyz += (vec3(0., wc.y - 1.5, wc.z - axis) * .07 + (r - .5) * .16) * crack; am = max(am, crack * .3 * r.x);
              if (fall > 0.) { // 鼻先から後ろへ、下から順に抜け落ちて、積み重なる
                float tt = max(0., fall - b * .012 - max(0., wc.y) * .05 - r.x * .16), h0 = .1 + r.y * .8, tl = sqrt(max(.01, wc.y - h0) / 7.5), k = min(tt, tl), an = (r.z - .5) * 9. * k; vec3 rel = wp.xyz - wc, ax = normalize(r - .5 + .01);
                rel = rel * cos(an) + cross(ax, rel) * sin(an) + ax * dot(ax, rel) * (1. - cos(an)); wc.y += -7.5 * k * k + .22 * r.z * abs(sin((tt - k) * 10.)) * exp(-(tt - k) * 6.); wc.x += side * (r.x - .4) * 2. * k; wc.z += ((wc.z - axis) * .7 + (r.y - .5) * 2.4) * k; wp.xyz = wc + rel; wp.y = max(.03, wp.y); am = max(am, .7 * smoothstep(0., .12, tt)); }
              vCr = am; vec4 mvPosition = viewMatrix * wp; vP = mvPosition.xyz; gl_Position = projectionMatrix * mvPosition;`);
            s.fragmentShader = 'uniform float sand; varying float vCr; varying vec3 vP;\n' + s.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
              if (vCr > .01) { vec3 fn = normalize(cross(dFdx(vP), dFdy(vP))); float li = .3 + .8 * abs(dot(fn, normalize(vec3(.35, .8, .45)))); gl_FragColor.rgb = mix(gl_FragColor.rgb, (mix(gl_FragColor.rgb, vec3(.86, .7, .46), sand * .62) * .72 + vec3(.05, .045, .045)) * li, vCr); if (!gl_FrontFacing) gl_FragColor.rgb *= .5; }`); }; return m; }
        if (hs === 3) { // 手のひら（STOP_X）で先頭が止まり、後ろから順に追突して潰れていく。潰れた所は、しわくちゃの鉄に変わる
          m.side = THREE.DoubleSide; m.customProgramCacheKey = () => 'kago-crush'; m.onBeforeCompile = s => { Object.assign(s.uniforms, u);
            s.vertexShader = 'uniform float side, axis, nose, sq; varying float vCr; varying vec3 vP;\n' + s.vertexShader.replace('#include <project_vertex>', `vec4 wp = modelMatrix * vec4(transformed, 1.); float S = ${STOP_X.toFixed(2)}, b = side * wp.x - nose, c = max(0., S - nose) / ${(1 - CRUSH).toFixed(3)}, am = b < c ? min(1., (c - b) * .45) : 0., lat = wp.z - axis, hh = wp.y; vCr = am;
              if (b < c) { float x = S + ${CRUSH.toFixed(3)} * b + am * (.32 * sin(b * 4.7 + lat * 3. + hh * 2.1) + .16 * sin(b * 9.1 - hh * 5.)); hh += am * (1.1 * exp(-b * b * .12) + .38 * sin(b * 2.3 + lat * 2.9 + 1.7) + .17 * sin(b * 6.1 + lat * 6.)); lat = lat * (1. + .12 * am) + am * (.4 * sin(b * 3.1 + hh * 2.3) + .18 * sin(b * 7.3 + lat * 4.));
                hh = max(.06, hh * (1. - .38 * sq)); lat *= 1. - .16 * sq; wp.x = side * max(S, x); wp.y = hh; wp.z = axis + lat; }
              vec4 mvPosition = viewMatrix * wp; vP = mvPosition.xyz; gl_Position = projectionMatrix * mvPosition;`);
            s.fragmentShader = 'varying float vCr; varying vec3 vP;\n' + s.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
              if (vCr > .01) { vec3 fn = normalize(cross(dFdx(vP), dFdy(vP))); float li = .3 + .8 * abs(dot(fn, normalize(vec3(.35, .8, .45)))), sp = pow(abs(dot(fn, normalize(vec3(-.4, .55, .7)))), 14.); gl_FragColor.rgb = mix(gl_FragColor.rgb, (gl_FragColor.rgb * .42 + vec3(.1, .098, .1)) * li + sp * .3, vCr * .92); }`); }; return m; }
        if (hs === 2) { // 合気道：手の所（TURN_X）の手前から上へ反り、頭の上を越えて、ひねりながら空へ抜ける。ink＝1 で、筆で刷いたような濃淡になる
          m.customProgramCacheKey = () => 'kago-rise'; m.onBeforeCompile = s => { Object.assign(s.uniforms, u);
            s.vertexShader = 'uniform float side, axis, nose; varying vec3 vS;\n' + s.vertexShader.replace('#include <project_vertex>', `vec4 wp = modelMatrix * vec4(transformed, 1.); float X0 = ${(TURN_X + 3.15).toFixed(2)}, R = 4.2, M = 1.13, d = max(0., X0 - side * wp.x), ph = min(d / R, M), e = max(0., d - M * R), lat = wp.z - axis, hh = wp.y - .2, ro = min(max(0., e - 2.) * .06, 1.4); vS = vec3(side * wp.x - nose, lat, hh);
              if (d > 0.) { float h2 = hh - 1.7, l2 = lat * cos(ro) - h2 * sin(ro); hh = 1.7 + lat * sin(ro) + h2 * cos(ro); wp.x = side * (X0 - R * sin(ph) - e * cos(M) + hh * sin(ph)); wp.y = .2 + R * (1. - cos(ph)) + e * sin(M) + hh * cos(ph); wp.z = axis + l2; } vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;`);
            s.fragmentShader = 'uniform float ink; varying vec3 vS;\nfloat h1(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }\nfloat n1(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1., 0.)), f.x), mix(h1(i + vec2(0., 1.)), h1(i + 1.), f.x), f.y); }\n' + s.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
              if (ink > .5) { float g = dot(gl_FragColor.rgb, vec3(.3, .59, .11)), ar = atan(vS.z - 1.7, vS.y) * 7., st = n1(vec2(ar * 2.6, vS.x * .16)) * .6 + n1(vec2(ar * 8., vS.x * .4)) * .4, low = 1. - smoothstep(.3, 2.3, vS.z); gl_FragColor.rgb = vec3(clamp(smoothstep(.12, .75, g) * mix(1., .25, smoothstep(.62 - .3 * low, .72 - .3 * low, st)) + .05, 0., 1.)); }`); }; return m; }
        if (hs === 5) { // burn＝鼻先から何m目まで消えたか。境目は白く焼けて虹色に光り、ふくらんでちぎれる
          m.side = THREE.DoubleSide; m.customProgramCacheKey = () => 'kago-vapor'; m.onBeforeCompile = s => { Object.assign(s.uniforms, u);
            s.vertexShader = 'uniform float side, axis, nose, burn; varying float vB; varying vec3 vW;\n' + s.vertexShader.replace('#include <project_vertex>', `vec4 wp = modelMatrix * vec4(transformed, 1.); vB = side * wp.x - nose; vW = vec3(vB, wp.y, wp.z - axis); float hot = 1. - smoothstep(0., 5., vB - burn); wp.y += hot * ((wp.y - 1.6) * .28 + .16 * sin(vB * 5. + burn * 3.)); wp.z += hot * ((wp.z - axis) * .28 + .16 * sin(vB * 4.3 + wp.y * 3. - burn * 2.)); vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;`);
            s.fragmentShader = 'uniform float burn; varying float vB; varying vec3 vW;\n' + s.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
              float ve = vB - burn + .8 * sin(vW.x * 3.1 + vW.y * 2.3) * sin(vW.z * 3.7 - vW.y * 1.9) + .45 * sin(vW.x * 7. + vW.z * 6. + vW.y * 8.); if (ve < 0.) discard;
              float vh = 1. - smoothstep(.6, 5., ve); gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(clamp(abs(mod(ve * 1.3 + vec3(0., 4., 2.), 6.) - 3.) - 1., 0., 1.), vec3(1.), 1. - smoothstep(.3, 1.6, ve)), vh);`); }; return m; }
        if (hs === 7) { // 蹴りが車体の中を突き抜ける：通りすぎた所（side*eye より手前）から、ひとかたまりずつ外へはじけ飛ぶ
          m.side = THREE.DoubleSide; m.customProgramCacheKey = () => 'kago-pierce'; m.onBeforeCompile = s => { Object.assign(s.uniforms, u);
            s.vertexShader = 'attribute vec3 aC; uniform float side, axis, eye, rate; varying float vCr; varying vec3 vP;\nfloat rub(vec3 p, float k) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72)) + k) * 4375.85); }\n' + s.vertexShader.replace('#include <project_vertex>', `vec4 wp = modelMatrix * vec4(transformed, 1.); vec3 wc = (modelMatrix * vec4(aC, 1.)).xyz, r = vec3(rub(aC, 0.), rub(aC, 2.1), rub(aC, 4.7)); float a = (eye - side * wc.x + r.x * .8) / rate; vCr = 0.;
              if (a > 0.) { vec2 o = normalize(vec2(wc.y - 1.8, wc.z - axis) + (r.yz - .5) * .9); float sp = 9. + 14. * r.z, tu = a * (7. + 11. * r.y); vec3 rel = wp.xyz - wc, ax = normalize(r - .5 + .01);
                rel = rel * cos(tu) + cross(ax, rel) * sin(tu) + ax * dot(ax, rel) * (1. - cos(tu)); wc += vec3(side * (6. + 22. * r.x) * a, o.x * sp * a + 4. * a - 7. * a * a, o.y * sp * a); wc.y = max(.08, wc.y); wp.xyz = wc + rel; wp.y = max(.03, wp.y); vCr = smoothstep(0., .05, a); }
              vec4 mvPosition = viewMatrix * wp; vP = mvPosition.xyz; gl_Position = projectionMatrix * mvPosition;`);
            s.fragmentShader = 'varying float vCr; varying vec3 vP;\n' + s.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
              if (vCr > .01) { vec3 fn = normalize(cross(dFdx(vP), dFdy(vP))); float li = .45 + .75 * abs(dot(fn, normalize(vec3(.35, .8, .45)))); gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * li, vCr); if (!gl_FrontFacing) gl_FragColor.rgb *= 1. - .55 * vCr; }`); }; return m; }
        if (hs === 6) { // 殴られた鼻先から、しわが一気に後ろへ走り、車体全部がねじれた鉄の塊に縮む。そのまま回りながら飛んでいく
          m.side = THREE.DoubleSide; m.customProgramCacheKey = () => 'kago-wreck'; m.onBeforeCompile = s => { Object.assign(s.uniforms, u);
            s.vertexShader = 'uniform float side, axis, nose, wreck, spin; uniform vec3 fly; varying float vCr; varying vec3 vP;\n' + s.vertexShader.replace('#include <project_vertex>', `vec4 wp = modelMatrix * vec4(transformed, 1.); float b = side * wp.x - nose, am = smoothstep(0., 5., min(1., wreck * 2.) * 68. - b), lat = wp.z - axis, hh = wp.y - 1.7, squeeze = 1. - ${(1 - WRECK).toFixed(2)} * wreck, mid = ${(WRECK * SPAN / 2).toFixed(2)}; vCr = am;
              float tw = am * (1.1 * sin(b * .13 + .6) + .5 * sin(b * .31)), l2 = lat * cos(tw) - hh * sin(tw); hh = lat * sin(tw) + hh * cos(tw); lat = l2; float b0 = b;
              b = b * squeeze + am * (.5 * sin(b0 * .9 + lat * 2.4 + hh * 1.7) + .1 * sin(b0 * 4.1 - hh * 5.)); hh += am * (.8 * sin(b0 * .27 + 2.) + .38 * sin(b0 * .83 + lat * 2.9 + 1.7) + .1 * sin(b0 * 3.1 + lat * 6.)); lat += am * (.8 * sin(b0 * .21 + .4) + .4 * sin(b0 * .71 + hh * 2.6) + .1 * sin(b0 * 3.7 + lat * 4.));
              vec3 q = vec3(b - mid, vec2(hh, lat) * (1. - .3 * wreck)), ax = normalize(vec3(.3, .35, 1.)); q = q * cos(spin) + cross(ax, q) * sin(spin) + ax * dot(ax, q) * (1. - cos(spin));
              wp.xyz = vec3(side * (nose + mid + q.x + fly.x), max(.05, 1.7 + q.y + fly.y), axis + q.z + fly.z); vec4 mvPosition = viewMatrix * wp; vP = mvPosition.xyz; gl_Position = projectionMatrix * mvPosition;`);
            s.fragmentShader = 'varying float vCr; varying vec3 vP;\n' + s.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
              if (vCr > .01) { vec3 fn = normalize(cross(dFdx(vP), dFdy(vP))); float li = .3 + .8 * abs(dot(fn, normalize(vec3(.35, .8, .45)))), sp = pow(abs(dot(fn, normalize(vec3(-.4, .55, .7)))), 14.); gl_FragColor.rgb = mix(gl_FragColor.rgb, (gl_FragColor.rgb * .85 + vec3(.05)) * li + sp * .35, vCr * .95); }`); }; return m; }
        if (hs) { // 木刀の所（CUT_X）を過ぎた部分から、左右へ開いて外へ倒れる
          m.customProgramCacheKey = () => 'kago-split'; m.onBeforeCompile = s => { Object.assign(s.uniforms, u);
            s.vertexShader = 'uniform float side, axis, hs; varying float vLat;\n' + s.vertexShader.replace('#include <project_vertex>', `vec4 wp = modelMatrix * vec4(transformed, 1.); vLat = (wp.z - axis) * hs; float past = max(0., ${CUT_X.toFixed(2)} - side * wp.x), th = hs * min(past * .022, .8), lat = wp.z - axis, hh = wp.y; wp.z = axis + lat * cos(th) + hh * sin(th) + hs * (1.75 * (1. - exp(-past * .9)) + past * .05); wp.y = hh * cos(th) - lat * sin(th) + abs(sin(th)) * 1.6; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;`);
            s.fragmentShader = 'varying float vLat;\n' + s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vLat < -.01) discard;'); }; return m; }
        m.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.vertexShader = 'uniform float bend, up, side, wide;\n' + s.vertexShader.replace('#include <project_vertex>', 'vec4 wp = modelMatrix * vec4(transformed, 1.); float past = max(0., -side * wp.x - 5.); wp.y += bend * exp(-wp.x * wp.x / (wp.x > 0. ? wide : 6.8)) + up * pow(past, 1.5) * .06; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;'); }; return m; };
      const headMat = bendy(lam(0xffffff, { map: headMap })), midMat = bendy(lam(0xffffff, { map: midMap })), black = bendy(lam(0x20242c)), lamp = bendy(new THREE.MeshBasicMaterial({ color: 0xfff6cf })), red = bendy(new THREE.MeshBasicMaterial({ color: 0xff4a3c }));
      const g = new THREE.Group(); g.position.y = LIFT; g.visible = false; root.add(g); // 原点は先頭の鼻先
      const add = (geo, mat, parent) => { const m = new THREE.Mesh(hs === 4 || hs === 7 ? shatter(geo) : geo, mat); m.frustumCulled = false; parent.add(m); return m; };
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
      // 砂：割れ目から筋になって流れ落ち、下に山を作る。pour＝こぼれ始めてからの秒数。崩れ始めるのは SAND 秒後
      const SAND = 0.8, G = 20000, S = 50, gp = new Float32Array(G * 3), gd = new Float32Array(G), gr = new Float32Array(G * 3), src = Array.from({ length: S }, (_, i) => { const b = i < 5 ? any(1.1, 2.6) : 0.8 + 25 * Math.pow(rnd(), 1.35), side = i < 5 ? any(-0.5, 0.8) : rnd() < 0.7 ? 1 : -1, t = Math.max(0, 1 - b / 9), top = 3.75 - 2.95 * Math.pow(t, 2.1); return { b, y: i < 5 ? any(1.1, 1.7) : any(0.45, 0.85) * top, z: i < 5 ? side : side * 1.62 * (1 - 0.55 * t * t), d: i < 5 ? any(0, 0.2) : 0.15 + b * 0.03 + any(0, 0.35), w: any(0.05, 0.2), n: i < 5 ? 2.2 : any(1, 1.6) }; });
      for (let i = 0; i < G; i++) { const p = src[i % S], late = p.n * Math.pow(rnd(), 0.9), y = Math.max(0.35, p.y - Math.max(0, p.d + late - SAND - p.b * 0.012 - 0.3) * 2.2); gp.set([p.b + any(-p.w, p.w), y + any(-0.04, 0.04), p.z + any(-0.05, 0.05)], i * 3); gd[i] = p.d + late; gr.set([rnd(), rnd(), rnd()], i * 3); }
      const grainG = new THREE.BufferGeometry(); grainG.setAttribute('position', new THREE.BufferAttribute(gp, 3)); grainG.setAttribute('aD', new THREE.BufferAttribute(gd, 1)); grainG.setAttribute('aR', new THREE.BufferAttribute(gr, 3));
      const grainU = { pour: { value: 0 }, px: { value: 900 } }, grains = new THREE.Points(grainG, new THREE.ShaderMaterial({ uniforms: grainU, vertexShader: `attribute float aD; attribute vec3 aR; uniform float pour, px; varying vec3 vC;
        void main() { float tt = pour - aD, r = length(aR.yz - .5) * 1.4, rest = .04 + .5 * max(0., 1. - r) * smoothstep(0., 2.2, aD), k = min(tt, sqrt(max(.01, position.y - rest) / 4.6)); vec3 p = position; p.y -= 4.6 * k * k; p.x += (aR.y - .5) * 1.5 * k; p.z += (sign(position.z) * .35 + (aR.z - .5) * 1.5) * k; vC = mix(vec3(.72, .53, .3), vec3(.95, .82, .58), aR.x);
          vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = tt < 0. ? vec4(2., 2., 2., 1.) : projectionMatrix * mv; gl_PointSize = max(1.5, (.034 + .034 * aR.x) * px * projectionMatrix[1][1] / -mv.z); }`,
        fragmentShader: 'varying vec3 vC; void main() { if (length(gl_PointCoord - .5) > .5) discard; gl_FragColor = vec4(vC, 1.);\n#include <colorspace_fragment>\n}' })); grains.frustumCulled = false; grains.visible = false; root.add(grains);
      const heapG = new THREE.SphereGeometry(1, 30, 10, 0, Math.PI * 2, 0, Math.PI / 2); { const p = heapG.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.hypot(x, z), a = Math.atan2(z, x), w = 1 + 0.12 * Math.sin(a * 3 + 1) + 0.07 * Math.sin(a * 5); p.setXYZ(i, x * w, Math.pow(Math.max(0, 1 - r), 1.15), z * w); } heapG.computeVertexNormals(); } // 裾の広がった、砂の山
      const heaps = src.filter((_, i) => i % 5 !== 1).map((p, i) => { const m = new THREE.Mesh(heapG, lam([0xdcbc84, 0xd2ae74, 0xe4c892][i % 3])); m.visible = false; m.receiveShadow = m.castShadow = true; m.rotation.y = i * 1.9; m.userData = { b: p.b, z: p.z * 1.25, d: p.d + 0.35, r: any(0.7, 1.35), h: any(0.28, 0.6) }; root.add(m); return m; });
      const { place, hide } = q; let fall = 0, pour = -1;
      Object.defineProperties(q, { fall: { get: () => fall, set(v) { fall = u.fall.value = v; } }, crack: { set(v) { u.crack.value = v; } } });
      Object.defineProperty(q, 'sand', { set(v) { pour = v; u.sand.value = v < 0 ? 0 : 1; } }); // 砂がこぼれ始めてからの秒数。-1＝砂なし
      return Object.assign(q, { SAND, spots: SPOTS, blow(i, v, at = SPOTS[i]) { u.dent.value[i].set(...at, v); },
        reset() { q.fall = 0; q.crack = 0; q.sand = -1; SPOTS.forEach((_, i) => q.blow(i, 0)); hide(); chunks.visible = grains.visible = false; heaps.forEach(m => { m.visible = false; }); }, hide() { q.reset(); },
        place(side, x, z) { place(side, x, z); const on = pour >= 0, s = fall > 0 ? fall + SAND : pour; grains.visible = on; if (on) { grainU.pour.value = s; grainU.px.value = innerHeight * Math.min(devicePixelRatio, 2) / 2; grains.position.set(x, 0, z); grains.scale.x = side; } heaps.forEach(m => { const h = m.userData, g = on ? 1 - Math.exp(-Math.max(0, s - h.d) * 1.5) : 0; m.visible = g > 0.01; m.position.set(x + side * h.b, 0, z + h.z); m.scale.set(h.r * Math.sqrt(g), h.h * g, h.r * Math.sqrt(g)); });
          chunks.visible = fall > 0; if (!chunks.visible) return; chunks.position.set(x, 0, z);
          bits.forEach((p, i) => { const tt = Math.max(0, fall - p.b * 0.012 - p.y * 0.05 - p.d), tl = Math.sqrt(Math.max(0.01, p.y - p.rest) / 7.5), k = Math.min(tt, tl), e = tt - k; o.position.set(side * (p.b + p.vx * k), p.y - 7.5 * k * k + 0.2 * Math.abs(Math.sin(e * 10)) * Math.exp(-e * 6), p.z + p.vz * k); o.rotation.set(p.w[0] * k, p.w[1] * k, p.w[2] * k); if (tt > 0) o.scale.set(...p.s); else o.scale.setScalar(0); o.updateMatrix(); chunks.setMatrixAt(i, o.matrix); }); chunks.instanceMatrix.needsUpdate = true; } });
    }
    function makeVapor() { const q = makeTrain(5), { hide } = q; q.full = SPAN + 5; return Object.defineProperty(Object.assign(q, { hide() { hide(); q.u.burn.value = -9; } }), 'burn', { set(v) { q.u.burn.value = v; } }); }
    function makeCrush() { const q = makeTrain(3); q.stopX = STOP_X; q.full = SPAN * (1 - CRUSH) + 2.5; return q; }
    function makeWreck() { const q = makeTrain(6), { hide } = q; return Object.defineProperties(Object.assign(q, { fly: q.u.fly.value, hide() { hide(); q.u.wreck.value = q.u.spin.value = 0; q.fly.set(0, 0, 0); } }), { crumple: { set(v) { q.u.wreck.value = v; } }, spin: { set(v) { q.u.spin.value = v; } } }); }
    function makeShred() { const q = makeTrain(7); return Object.defineProperties(q, { eye: { set(v) { q.u.eye.value = v; } }, rate: { set(v) { q.u.rate.value = v; } } }); }
    function makeRound() { const q = makeTrain(2); q.turnX = TURN_X; return q; }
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
    const BH = 0.244, CX = 4, CZ = 4, dummy = new THREE.Object3D(), col = new THREE.Color(), any = (a, b) => a + Math.random() * (b - a), cells = [];
    for (let r = 0; r < Math.round(SPRING / BH); r++) for (let i = 0; i < CX; i++) for (let k = 0; k < CZ; k++) { const y = (r + 0.5) * BH; cells.push({ x: ((i + 0.5) / CX - 0.5) * THICK, y, z: ((k + 0.5) / CZ - 0.5) * COL * 2, white: y < 0.4 || BANDS.some(b => Math.abs(y - b) < 0.12) }); }
    const brickGeo = new THREE.BoxGeometry(0.38, BH - 0.02, 0.51), chipGeo = new THREE.BoxGeometry(0.24, BH * 0.62, 0.32), dropGeo = new THREE.BoxGeometry(0.15, BH * 0.4, 0.2); // 折れ口に残るレンガ、砕けた小さなレンガのかけら
    // 砕けた岩：角の欠けた、いびつな塊。大きな塊・中くらい・細かい破片が混ざり、弾まずにドスンと落ちて止まる
    const rockGeo = (() => { const g = new THREE.BoxGeometry(0.44, 0.34, 0.44, 2, 2, 2).toNonIndexed(), p = g.attributes.position, h = (x, y, z, s) => { const q = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + s * 19.3) * 43758.5; return q - Math.floor(q) - 0.5; }; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = 0.25 / Math.max(0.01, Math.hypot(x, y, z)), u = 0.3; p.setXYZ(i, x * (1 - u + u * r) + h(x, y, z, 1) * 0.12, y * (1 - u + u * r) + h(x, y, z, 2) * 0.1, z * (1 - u + u * r) + h(x, y, z, 3) * 0.12); } g.deleteAttribute('uv'); g.computeVertexNormals(); return g; })();
    const chunk = big => { const q = Math.random(), k = big * (q < 0.16 ? any(1.7, 2.6) : q < 0.5 ? any(0.8, 1.3) : any(0.28, 0.6)); return [k * any(0.8, 1.25), k * any(0.8, 1.15), k * any(0.8, 1.25)]; };
    const rockTint = white => white ? col.setHSL(0.1, any(0.1, 0.25), any(0.68, 0.85)) : col.setHSL(any(0.01, 0.045), any(0.38, 0.58), any(0.2, 0.4));
    const burst = (p, side, v, q, big = 1.25) => { // side：左右どちらへ。当たった高さは爆ぜ、上のほうは崩れ落ちてくる
      const size = chunk(big), k = (size[0] + size[1] + size[2]) / 3, near = Math.exp(-(((p.y - 1) / 1.1) ** 2)), light = 1 / (0.55 + 0.6 * k), s = Math.abs(side) > 0.1 ? Math.sign(side) : Math.random() < 0.5 ? -1 : 1;
      return { p, k: size, low: 0.15 * size[1], v: new THREE.Vector3(s * (any(4.5, 8) + near * any(3, 9) * light), any(-3, 0) + near * any(2, 8) * light, v * (0.25 + near * any(0.4, 1.3) * light) + any(-1, 1)), q, w: new THREE.Vector3(any(-9, 9), any(-6, 6), any(-9, 9)).multiplyScalar(light) };
    };
    const tumble = (b, dt, floor) => { // 重く落ちる
      b.v.y -= 32 * dt; b.p.addScaledVector(b.v, dt); b.q.x += b.w.x * dt; b.q.y += b.w.y * dt; b.q.z += b.w.z * dt;
      if (b.p.y < floor + b.low) { b.p.y = floor + b.low; b.v.y = 0; const f = Math.exp(-dt * 9); b.v.x *= f; b.v.z *= f; b.w.multiplyScalar(Math.exp(-dt * 13)); }
    };
    const setRock = (b, m, i, x, z) => { dummy.position.set(b.p.x + x, b.p.y, b.p.z + z); dummy.rotation.copy(b.q); dummy.scale.set(...b.k); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); dummy.scale.setScalar(1); };
    class Pillar {
      constructor(z) {
        this.whole = new THREE.Group(); column.forEach(([g, m, y]) => { const q = new THREE.Mesh(g, m); q.position.y = y; q.castShadow = true; this.whole.add(q); });
        this.m = new THREE.InstancedMesh(rockGeo, new THREE.MeshLambertMaterial(), cells.length); this.m.castShadow = true; this.m.frustumCulled = false; root.add(this.whole, this.m);
        cells.forEach((c, i) => this.m.setColorAt(i, rockTint(c.white))); this.reset(z);
      }
      get front() { return this.z - stage.travel - COL; }
      reset(z) { this.z = z; this.broken = false; this.whole.visible = true; this.m.visible = false; }
      smash(v) {
        this.broken = true; this.whole.visible = false; this.m.visible = true;
        this.b = cells.map(c => burst(new THREE.Vector3(c.x, c.y, c.z), c.x, v, new THREE.Euler(any(0, 3), any(0, 3), 0)));
      }
      step(dt) {
        const z = this.z - stage.travel; this.whole.position.z = z; if (!this.broken) return;
        this.b.forEach((b, i) => { tumble(b, dt, Math.abs(b.p.x) > EDGE ? BED : 0); setRock(b, this.m, i, 0, z); });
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
    function makeStub(kind = '') { // kind：'slime' ヨダレまみれの毒々しい柱、'gold' 黄金に輝く柱
      const DEEP = 1.8, ROWS = 13, H = ROWS * BH, g = new THREE.Group(), body = new THREE.Group(), tilt = new THREE.Euler(), M = new THREE.Matrix4(), cellsS = []; g.visible = false; root.add(g); g.add(body); body.position.y = -0.45;
      const brickM = kind === 'slime' ? lam(0x7a2e96, { map: wallBrick.map, emissive: 0x1e0830 }) : kind === 'gold' ? lam(0xffd24a, { map: wallBrick.map, emissive: 0x7a5200 }) : wallBrick, bandM = kind === 'slime' ? new THREE.MeshBasicMaterial({ color: 0x7fe6ff }) : kind === 'gold' ? lam(0xfff2b0, { emissive: 0x9a7010 }) : stone;
      // 黄金柱の崩れ：真ん中（叩いた高さ）からの遠さ。レンガ1個ずつの単位で、この順に抜けていく。上の方は支えを失うので、下より早く落ちる。シェーダー（柱の見た目）と、かけらの両方で同じ式を使う
      const MID_Y = 1.83, reach = (x, y, z) => { const i = Math.floor((x / THICK + 0.5) * CX), r = Math.floor(y / BH), k = Math.floor((z / DEEP + 0.5) * 3), f = Math.sin(i * 12.9 + r * 78.2 + k * 37.7) * 43.7, cx = Math.abs((i + 0.5) / CX - 0.5) * 2, cz = Math.abs((k + 0.5) / 3 - 0.5) * 2, dy = (r + 0.5) * BH - MID_Y; return Math.hypot(Math.min(cx, cz) * 0.9, dy * (dy > 0 ? 0.6 : 0.95)) + 0.22 * (f - Math.floor(f)); }, holeU = { hole: { value: -1 }, bodyInv: { value: new THREE.Matrix4() } };
      const holed = m => { m.side = THREE.DoubleSide; m.customProgramCacheKey = () => 'kago-hole-' + m.type; m.onBeforeCompile = s => { Object.assign(s.uniforms, holeU); s.vertexShader = 'uniform mat4 bodyInv; varying vec3 vB;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvB = (bodyInv * modelMatrix * vec4(transformed, 1.)).xyz;');
        s.fragmentShader = 'uniform float hole; varying vec3 vB;\n' + s.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          if (hole >= 0.) { vec3 g = vec3(clamp(floor((vB.x / ${THICK.toFixed(3)} + .5) * ${CX}.), 0., ${CX - 1}.), clamp(floor(vB.y / ${BH.toFixed(4)}), 0., ${ROWS - 1}.), clamp(floor((vB.z / ${DEEP.toFixed(3)} + .5) * 3.), 0., 2.)); float f = fract(sin(g.x * 12.9 + g.y * 78.2 + g.z * 37.7) * 43.7), dy = (g.y + .5) * ${BH.toFixed(4)} - ${MID_Y.toFixed(3)}; if (length(vec2(min(abs((g.x + .5) / ${CX}. - .5), abs((g.z + .5) / 3. - .5)) * 1.8, dy * (dy > 0. ? .6 : .95))) + .22 * f < hole) discard; }`); }; return m; };
      if (kind === 'gold') { holed(brickM); holed(bandM); }
      const part = (geo, mat, y) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = true; body.add(m); return m; };
      const ph = any(0, 6.28), warp = (x, y, z, grow = 1) => { const hx = THICK / 2, hz = DEEP / 2, u = Math.min(1, Math.max(0, y / H)), ax = Math.min(1, Math.abs(x) / hx), az = Math.min(1, Math.abs(z) / hz), c = ax * az;
          const spread = (1 + 0.32 * Math.pow(1 - u, 3)) * (1 + 0.06 * Math.sin(y * 3.1 + x * 1.7 + ph) + 0.05 * Math.sin(y * 5.3 - z * 2.3 + ph * 2)) * grow; /* 根もとが広がり、全体がぐにゃぐにゃ */ const lobe = 0.16 * Math.max(0, Math.sin(x * 2.6 + z * 2.2 + ph)) * Math.pow(1 - u, 1.5); /* 溶けて垂れたふくらみ */
          let X = x * spread + Math.sign(x) * lobe * ax, Z = z * spread + Math.sign(z) * lobe * az; const Y = y - Math.pow(u, 3) * (0.7 * c * c + 0.22 * Math.max(ax, az) ** 2) - 0.06 * Math.sin(x * 2 + z * 3 + ph) * u; X += 0.22 * u * u * Math.sin(ph); Z += 0.12 * u * u * Math.cos(ph); /* 上ほど、ぐったり傾く */ return [X, Y, Z]; }, melt = (w, h, d, y0, grow = 1) => { /* 溶けたレンガ：上の角がとろけて垂れ、ぐにゃっと波打ち、根もとは溶けて広がる */ const g = new THREE.BoxGeometry(w, h, d, 10, Math.max(1, Math.round(h * 9)), 8), pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv, hx = THICK / 2, hz = DEEP / 2;
        for (let i = 0; i < pos.count; i++) { const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)); let x = pos.getX(i), y = pos.getY(i) + y0, z = pos.getZ(i); uv.setXY(i, (nx > 0.5 ? z : x) / TILE + 0.5, (ny > 0.5 ? z : y) / TILE); [x, y, z] = warp(x, y, z, grow); pos.setXYZ(i, x, y - y0, z); }
        g.computeVertexNormals(); return g; };
      if (kind === 'slime') { part(melt(THICK, H, DEEP, H / 2), brickM, H / 2); [1.05, 1.95].forEach(y => part(melt(THICK + 0.05, 0.14, DEEP + 0.05, y, 1.02), bandM, y)); } else { part(box(THICK, H, DEEP), brickM, H / 2); [1.05, 1.95].forEach(y => part(box(THICK + 0.05, 0.14, DEEP + 0.05), bandM, y)); }
      const drips = [], pops = [], falls = []; if (kind === 'slime') { const wet = (color, opacity) => new THREE.MeshPhongMaterial({ color, specular: 0xffffff, shininess: 120, transparent: true, opacity, depthWrite: false }), goo = wet(0x9fe8ff, 0.62), blob = new THREE.SphereGeometry(1, 14, 12),
        coat = new THREE.Mesh(melt(THICK, H + 0.06, DEEP, H / 2, 1.06), wet(0xbff2ff, 0.3)); coat.position.y = H / 2; coat.renderOrder = 3; body.add(coat); /* 柱ぜんたいを、ぬらぬら光る透明なよだれが包む */
        { const cap = new THREE.Mesh(blob, goo); cap.scale.set(THICK * 0.62, 0.32, DEEP * 0.62); cap.position.set(...warp(0, H + 0.02, 0)); body.add(cap); } /* てっぺんに、よだれのたまり */ for (let k = 0; k < 14; k++) { const m = new THREE.Mesh(blob, goo), side = k % 4, a = any(-0.45, 0.45); m.position.set(side === 0 ? THICK / 2 + 0.04 : side === 1 ? -THICK / 2 - 0.04 : a * THICK, H - any(0.05, 0.35), side === 2 ? DEEP / 2 + 0.04 : side === 3 ? -DEEP / 2 - 0.04 : a * DEEP); m.position.set(...warp(m.position.x, m.position.y, m.position.z, 1.03)); m.scale.set(any(0.22, 0.38), any(0.3, 0.6), any(0.22, 0.38)); body.add(m); } /* 上のふちから、よだれがあふれてたれ下がる */ const face = () => { const side = drips.length % 4; return [side === 0 ? THICK / 2 + 0.05 : side === 1 ? -THICK / 2 - 0.05 : any(-THICK / 2, THICK / 2), side === 2 ? DEEP / 2 + 0.05 : side === 3 ? -DEEP / 2 - 0.05 : any(-DEEP / 2, DEEP / 2)]; };
        for (let k = 0; k < 40; k++) { const m = new THREE.Mesh(blob, goo), [fx, fz] = face(), y = k < 16 ? any(H - 0.9, H - 0.1) : any(0.3, H - 0.2), l = k < 14 ? any(1.0, 2.0) : any(0.25, 0.7), w = any(0.1, 0.22); const [wx, wy, wz] = warp(fx, y, fz, 1.04); m.scale.set(w, l, w); m.position.set(wx, wy - l * 0.6, wz); const b = new THREE.Mesh(blob, goo); b.scale.setScalar(w * 1.7); b.position.set(wx, 0, wz); body.add(b); m.userData = { l, y: wy, ph: any(0, 6.28), b, w }; body.add(m); drips.push(m); if (k < 10) { const f = new THREE.Mesh(blob, goo); f.scale.set(w * 1.3, w * 2, w * 1.3); f.position.set(m.position.x, 0, m.position.z); f.userData = { d: m, ph: any(0, 1), sp: any(0.45, 0.8) }; body.add(f); falls.push(f); } } // 垂れるよだれ：糸を引いて伸び縮みし、先っぽに水玉。ときどき、しずくが床へ落ちる
        const popM = wet(0xeafcff, 0.55); for (let k = 0; k < 16; k++) { const m = new THREE.Mesh(blob, popM), side = k % 4; m.position.set(side === 0 ? THICK / 2 + 0.04 : side === 1 ? -THICK / 2 - 0.04 : any(-THICK / 2, THICK / 2), any(0.3, H - 0.2), side === 2 ? DEEP / 2 + 0.04 : side === 3 ? -DEEP / 2 - 0.04 : any(-DEEP / 2, DEEP / 2)); m.userData = { ph: any(0, 1), sp: any(1.2, 2.2), s: any(0.08, 0.16) }; body.add(m); pops.push(m); } } // 表面でぷくぷく膨らんでは弾ける泡
      // 黄金柱のひび：連打で叩くたびに、叩いた所からひびが伸びていく（4つの側面に同じひびを貼る）
      let crack = null; if (kind === 'gold') { const cv = document.createElement('canvas'); cv.width = 256; cv.height = 512; const c = cv.getContext('2d'), map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; const mat = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), segs = []; holed(mat); mat.side = THREE.FrontSide;
        // アニメっぽいひび：叩いた所から、まっすぐなギザギザの線が数本、放射状に走る。1本ずつ増えていく
        const units = []; [[128, 250], [90, 120], [175, 390], [185, 150], [75, 380]].forEach(([x0, y0], si) => { const n = si ? 4 : 5, a0 = any(0, 6.28); for (let b = 0; b < n; b++) { const pts = [[x0, y0]]; let x = x0, y = y0, a = a0 + b / n * 6.28 + any(-0.3, 0.3); const len = 3 + Math.floor(any(0, 2.99)); for (let k = 0; k < len; k++) { const turn = (k % 2 ? 1 : -1) * any(0.35, 0.6); x += Math.cos(a + turn) * any(26, 44); y += Math.sin(a + turn) * any(26, 44); pts.push([x, y]); } const fork = len > 3 ? { at: 2, a: a + (Math.random() < 0.5 ? -1 : 1) * any(0.7, 1.0) } : null; units.push({ pts, fork, hub: b === 0 ? [x0, y0] : null, o: si * 10 + b }); } });
        units.sort((p, q) => p.o - q.o); let shown = -1;
        const line = (pts, w0) => { for (let i = 1; i < pts.length; i++) { const w = w0 * (1 - (i - 1) / pts.length); c.beginPath(); c.moveTo(pts[i - 1][0], pts[i - 1][1]); c.lineTo(pts[i][0], pts[i][1]); c.lineWidth = w; c.stroke(); } };
        const draw = k => { const n = Math.round(units.length * Math.min(1, k)); if (n === shown) return; shown = n; c.clearRect(0, 0, 256, 512); c.lineCap = 'round'; c.lineJoin = 'miter';
          for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) { const u = units[i], f = u.fork ? (() => { const [fx, fy] = u.pts[u.fork.at]; return [[fx, fy], [fx + Math.cos(u.fork.a) * 30, fy + Math.sin(u.fork.a) * 30], [fx + Math.cos(u.fork.a + 0.4) * 52, fy + Math.sin(u.fork.a + 0.4) * 52]]; })() : null;
            if (!pass) { c.strokeStyle = '#000'; line(u.pts, 11); if (f) line(f, 7); } /* ひびは黒一色 */
            if (u.hub && !pass) { const [hx, hy] = u.hub; c.fillStyle = '#000'; c.beginPath(); for (let q = 0; q < 10; q++) { const r = q % 2 ? 7 : 17, a = q / 10 * 6.28; c.lineTo(hx + Math.cos(a) * r, hy + Math.sin(a) * r); } c.closePath(); c.fill(); } } /* 叩いた所は、ギザギザにへこむ */
          map.needsUpdate = true; };        [[THICK, 0, DEEP / 2 + 0.012, 0], [THICK, 0, -DEEP / 2 - 0.012, Math.PI], [DEEP, THICK / 2 + 0.012, 0, Math.PI / 2], [DEEP, -THICK / 2 - 0.012, 0, -Math.PI / 2]].forEach(([w, x, z, r]) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, H), mat); m.position.set(x, H / 2, z); m.rotation.y = r; m.renderOrder = 2; body.add(m); }); draw(0); crack = draw; }      for (let r = 0; r < ROWS; r++) for (let i = 0; i < CX; i++) for (let k = 0; k < 3; k++) cellsS.push([((i + 0.5) / CX - 0.5) * THICK, (r + 0.5) * BH, (k - 1) * DEEP / 3, Math.abs((r + 0.5) * BH - 1.05) < 0.12 || Math.abs((r + 0.5) * BH - 1.95) < 0.12]);
      let jag = null; { const j = new THREE.InstancedMesh(brickGeo, wallBrick, 12); [[-1, 0, -0.6], [-0.6, 0, 0], [-0.2, 0, -0.6], [-0.2, 0, 0], [0.2, 0, 0.6], [0.2, 0, 0], [0.6, 0, 0.6], [0.6, 0, 0], [1, 0, 0.6], [1, 0, 0], [0.6, 1, 0.6], [1, 1, 0.6]].forEach(([x, u, z], i) => { if (kind === 'slime') { const [X, Y, Z] = warp(x, H, z); dummy.position.set(X, Y + (u + 0.5) * BH - 0.05, Z); } else dummy.position.set(x, H + (u + 0.5) * BH, z); dummy.rotation.set(0, any(-0.1, 0.1), 0); /* 溶けた柱は、折れ口も垂れた上面に沿う */ dummy.updateMatrix(); j.setMatrixAt(i, dummy.matrix); }); body.add(j); jag = j; } // 折れ口のギザギザ
      const dirt = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.3, 0), lam(0x9a7a68), 14); for (let i = 0; i < 14; i++) { const a = i / 14 * 6.28; dummy.position.set(Math.cos(a) * any(1.45, 1.8), 0.05, Math.sin(a) * any(1.15, 1.5)); dummy.rotation.set(any(0, 3), any(0, 3), 0); dummy.scale.setScalar(any(0.6, 1.2)); dummy.updateMatrix(); dirt.setMatrixAt(i, dummy.matrix); } dummy.scale.setScalar(1); g.add(dirt);
      if (kind === 'slime') for (let i = cellsS.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [cellsS[i], cellsS[j]] = [cellsS[j], cellsS[i]]; } /* ヨダレ柱は、かけらを減らす（混ぜてから前の方だけ使う） */
      const bits = new THREE.InstancedMesh(kind === 'slime' ? dropGeo : kind ? chipGeo : rockGeo, new THREE.MeshLambertMaterial(), cellsS.length); /* 投げられる柱は、小さなレンガのかけらに砕ける */ bits.frustumCulled = false; bits.castShadow = true; bits.visible = false; if (kind === 'slime') bits.count = Math.round(cellsS.length * 0.22); root.add(bits); cellsS.forEach((c, i) => bits.setColorAt(i, kind === 'slime' ? col.setHSL(c[3] ? 0.26 : any(0.77, 0.82), 0.45, any(0.32, 0.46)) : kind === 'gold' ? col.setHSL(any(0.11, 0.14), 0.85, any(0.5, 0.68)) : rockTint(c[3]))); let list = null, z = 0, x = 0, pit = 0, sink = null;
      const shade = new THREE.Mesh(new THREE.CircleGeometry(1.9, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x2a1410, transparent: true, opacity: 0, depthWrite: false })); shade.visible = false; root.add(shade); // 落ちてくる所の影
      return { group: g,
        set pit(r) { pit = r; }, // 床に開いた穴の半径：この内側に落ちた破片は、穴の底へ消えていく
        crack(k) { if (crack) crack(k); }, // 黄金柱のひび（0＝なし〜1＝ひびだらけ）
        reset() { list = null; pit = 0; bits.visible = false; if (crack) crack(0); tilt.set(any(-0.32, 0.22), any(-0.6, 0.6), any(-0.34, 0.34)); }, hide() { g.visible = bits.visible = shade.visible = false; list = null; },
        center(v) { body.updateWorldMatrix(true, false); return body.localToWorld(v.set(0, H / 2, 0)); }, size: Math.hypot(THICK, H) / 2, /* 光の輪用：柱の見た目のまん中と、半分の大きさ */
        fly(px, y, pz, spin) { g.visible = true; dirt.visible = false; g.position.set(px, y, pz); body.rotation.set(tilt.x + spin, tilt.y, tilt.z + spin * 0.6); shade.visible = false; },
        stand(px, pz) { x = px; z = pz; if (list) return; g.visible = dirt.visible = true; g.position.set(px, 0, pz); body.rotation.copy(tilt); },
        smash(v) { g.visible = false; bits.visible = true; body.updateMatrix(); M.copy(body.matrix); list = cellsS.map(c => burst(new THREE.Vector3(c[0], c[1], c[2]).applyMatrix4(M), c[0], v, new THREE.Euler(any(0, 3), any(0, 3), 0), 1.1)); },
        ooze(t) { if (!drips.length) return; brickM.emissiveIntensity = 1 + 0.8 * Math.sin(t * 5); drips.forEach(m => { const d = m.userData, l = d.l * (1 + 0.35 * Math.sin(t * 3 + d.ph)); m.scale.y = l; m.position.y = d.y - l * 0.6; d.b.position.y = d.y - l * 1.5; d.b.scale.setScalar(d.w * (1.5 + 0.35 * Math.sin(t * 3 + d.ph))); }); falls.forEach(f => { const u = f.userData, q = (t * u.sp + u.ph) % 1, d = u.d.userData, y0 = d.y - d.l * 1.9, y = y0 - 7 * q * q * 2.2; f.position.y = y; f.visible = q > 0.05 && y > 0.1; }); pops.forEach(m => { const d = m.userData, q = (t * d.sp + d.ph) % 1; m.scale.setScalar(d.s * Math.sin(q * Math.PI) * (q < 0.85 ? 1 : 0)); }); }, // ヨダレ柱：毒々しく脈打ち、ヨダレが伸び縮みし、泡が弾ける
        shine(k) { brickM.emissiveIntensity = bandM.emissiveIntensity = 1 + 5 * k; }, // 黄金柱：ジャストの瞬間にキラッと光る
        smashAt(px, py, pz, v) { x = px; z = pz; this.smash(v); list.forEach(b => { b.p.y += py; }); }, // 宙で砕く（投げられた柱を、弾き返して頭に当てたときなど）
        crumble(big, sec) { body.updateMatrix(); body.updateWorldMatrix(true, false); holeU.bodyInv.value.copy(body.matrixWorld).invert(); M.makeScale(big, big, big).multiply(body.matrix); bits.visible = true; const far = cellsS.map(c => reach(c[0], c[1], c[2] * 0.99)), max = Math.max(...far) + 0.01; sink = { t: 0, sec, max, top: reach(0, H - 0.01, 0) }; holeU.hole.value = 0; list = cellsS.map((c, i) => { const b = burst(new THREE.Vector3(c[0], c[1], c[2]).applyMatrix4(M), c[0], 0.8, new THREE.Euler(any(0, 3), any(0, 3), 0), 1.1 * big); b.v.x *= 0.4; b.v.z += Math.sign(c[2]) * any(0.5, 3); b.wait = sec * Math.max(0, (far[i] / max - 0.12) / 0.88); return b; }); }, // 真ん中からレンガが抜け落ち、穴が上下左右へ広がって、上の部分もガラガラと落ちてくる。柱そのものは動かない
        get crumbling() { return sink ? sink.t / sink.sec : 1; },        step(dt) { if (!list) { sink = null; return; } if (sink) { sink.t += dt; const u = sink.t / sink.sec; holeU.hole.value = sink.max * (0.12 + 0.88 * u); if (jag) jag.visible = holeU.hole.value < sink.top; body.children.forEach(m => { m.castShadow = u < 0.45; }); if (u >= 1) { g.visible = false; holeU.hole.value = -1; if (jag) jag.visible = true; body.children.forEach(m => { m.castShadow = true; }); sink = null; } } list.forEach((b, i) => { if (b.wait > 0) { b.wait -= dt; dummy.scale.setScalar(0); dummy.updateMatrix(); bits.setMatrixAt(i, dummy.matrix); dummy.scale.setScalar(1); return; } tumble(b, dt, pit && Math.hypot(b.p.x, b.p.z) < pit ? -30 : 0); setRock(b, bits, i, x, z); }); bits.instanceMatrix.needsUpdate = true; },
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
        draw(u, tally, points = { just: 0, dodge: 0, hit: 0 }) { // u 0〜1：数字が上がっていく進み具合
          const total = Math.max(0, tally.just * points.just + tally.dodge * points.dodge + tally.hit * points.hit), n = Math.round(total * u);
          c.fillStyle = '#fdfdf8'; c.fillRect(0, 0, 1408, 688); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#2b2a30'; c.font = `800 74px ${F}`; c.fillText('スコア', 704, 78);
          c.font = `900 236px ${F}`; c.fillText(n.toLocaleString('ja-JP'), 704, 262); c.fillStyle = '#b23a26'; c.fillRect(0, 414, 1408, 74); c.fillStyle = '#ffd23a'; c.beginPath(); c.rect(667, 414, 74, 74); c.fill(); c.fillStyle = '#fdfdf8'; both(s => { c.beginPath(); c.moveTo(704 + s * 640, 451); c.lineTo(704 + s * 596, 424); c.lineTo(704 + s * 596, 478); c.fill(); });
          [['打ち返し', tally.just, '回', 270], ['よけた柱', tally.dodge, '本', 690], ['くらった', tally.hit, '回', 1115]].forEach(([a, k, b, x]) => { c.fillStyle = '#6a6670'; c.font = `700 46px ${F}`; c.fillText(a, x, 538); c.fillStyle = '#2b2a30'; c.font = `900 84px ${F}`; const s = String(Math.round(k * u)); if (b === 'km/h') { const w = c.measureText(s).width; c.fillText(s, x - 44, 620); c.font = `800 40px ${F}`; c.fillText(b, x + w / 2 + 8, 632); } else c.fillText(s + b, x, 620); }); map.needsUpdate = true;
        } };
    }

    let shift = 0; const slide = () => { flow.position.z = -(stage.travel % LOOP) - shift; };
    const stage = { root, open(z) { cutAt.constant = z; }, back(on) { shift = (on === true ? 3 : +on || 0) * LOOP; slide(); }, makeCars, makeStub, makeTower, TRACKS: [-30, -10, 10, 30], BAY: L, travel: 0, makeTrain: () => makeTrain(), makeSplit, makeRound, makeWreck, makeCrush, makeVapor, makeRubble, makeShred, makeCrossing, nextPillar: p => (Math.floor(p / L + 1e-6) + 1) * L, makePillar: z => new Pillar(z), update(dt, v) { stage.travel += v * dt; slide(); } };
    stage.update(0, 0);
    return stage;
  }
  window.KagoStage = { create };
})();
