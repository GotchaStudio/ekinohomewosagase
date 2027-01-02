/* 母舞さんのカットイン：砂時計を引きちぎり、握り砕くと時が止まる。灰色の世界で新幹線を殴り飛ばし、手のひらを上に向けると、砂時計は元どおり
     const glass = KagoHourglass.create(THREE, duo.kit, girl, TUNE.girl);  scene.add(glass.shards);
     glass.play(dt, s, x, z, t)     s＝新幹線が来る側（±1）、t＝カットインが始まってからの秒数。姿勢・手・砂時計・紐・かけらを全部動かす
     glass.rest()                   終わったら呼ぶ（首に砂時計を戻す）
     glass.still(t)                 時が止まっているか
     glass.fist / glass.at(x, y, z, out)     手の場所（世界の座標） / 本人から見た場所（x は殴る手の側が＋、z は前）を世界の座標に直す
     const gray = KagoHourglass.gray(THREE, ren);  gray.render(scene, cam, { r, back, at })     世界だけを灰色にして描く。layers の 1 番に入れた物は色が残る */
(() => {
  const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };

  function create(THREE, kit, girl, T) {
    const { toon, mesh, ball, lathe } = kit, C = window.KagoHeroine.COLOR, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), g = girl.group, rnd = k => (Math.random() - 0.5) * k;
    const REACH = 3.05, SEAT = [0.05, 0.03], BIG = 1.3; // 時が止まってから踏みこむ距離、にぎった砂時計の位置（指の方向、手のひらの方向）、手に取ったあとの大きさ

    // ───────── 指の動く手。原点は手首、+Y が指先、+Z が手のひらの向き。親指の側は、右手なら +X ─────────
    const skin = toon(C.skin), hands = [-1, 1].map(s => {
      const h = new THREE.Group(); h.visible = false; g.add(h); const flesh = (x, y, z, sx, sy, sz) => { const m = ball(0.03, skin, h, sx, sy, sz); m.position.set(x, y, z); return m; };
      flesh(0, 0.034, 0, 1.42, 1.32, 0.68); flesh(-s * 0.026, 0.026, 0.009, 0.72, 0.95, 0.62); flesh(s * 0.024, 0.024, 0.007, 0.62, 0.95, 0.55); flesh(0, 0.004, 0, 1.05, 0.9, 0.78);
      const chain = (x, y, z, r, lens) => { const j = []; let p = h; lens.forEach((len, i) => { const q = new THREE.Group(); q.position.set(i ? 0 : x, i ? lens[i - 1] : y, i ? 0 : z); p.add(q); const m = mesh(new THREE.CapsuleGeometry(r * (1 - 0.07 * i), len, 5, 14), skin, q); m.position.y = len / 2; j.push(q); p = q; }); return j; };
      const fingers = [-1.5, -0.5, 0.5, 1.5].map((k, i) => chain(-s * k * -0.0205, 0.064 - 0.004 * Math.abs(k + 0.4), 0, 0.0112, [0.036, 0.026, 0.02].map(l => l * [0.86, 1, 1.05, 0.94][i]))), thumb = chain(-s * 0.036, 0.02, 0.008, 0.0125, [0.032, 0.026]);
      return { s, h, bend(c) { fingers.forEach((j, i) => { const k = clamp(c * 1.06 - 0.02 * i, 0, 1); j[0].rotation.set(0.1 + 1.45 * k, 0, s * (i - 1.5) * 0.09 * (1 - k)); j[1].rotation.x = 0.16 + 1.6 * k; j[2].rotation.x = 0.1 + 1.05 * k; }); thumb[0].rotation.set(0.2 + 0.75 * c, 0, s * lerp(0.75, 0.1, c)); thumb[1].rotation.set(0.1 + 0.4 * c, 0, -s * 0.95 * c); } };
    });

    // ───────── 手の中の砂時計と、紐、かけら ─────────
    const hour = girl.jewel.userData.hour.clone(true); hour.visible = false; g.add(hour);
    const cordMat = toon(C.cord), cords = [0, 1].map(() => { const m = mesh(new THREE.BufferGeometry(), cordMat, g); m.visible = m.frustumCulled = m.children[0].frustumCulled = false; return m; });
    const rope = (m, pts) => { m.geometry.dispose(); m.geometry = m.children[0].geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 26, 0.0034, 7); m.visible = true; };
    const N = 260, shards = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1), new THREE.MeshBasicMaterial(), N), o = new THREE.Object3D(), col = new THREE.Color(); shards.frustumCulled = false; shards.visible = false;
    const bits = Array.from({ length: N }, (_, i) => { const kind = i < 80 ? 0 : i < 104 ? 1 : 2; shards.setColorAt(i, col.setHex(kind === 0 ? [0xffffff, 0xc4e8ff, 0x8fd0f5][i % 3] : kind === 1 ? [0xf6b92c, 0xffe08a][i % 2] : [0xe0622a, 0xff9a4a, 0xc24c1c][i % 3])); return { kind, v: V(), w: V(), s: V() }; });
    const burst = () => bits.forEach(b => { // 握った手の上下と、指のすき間から噴き出す
      const up = Math.random() < 0.5 ? 1 : -1, a = Math.random() * Math.PI * 2, r = Math.random(); b.v.set(Math.cos(a) * (0.5 + r), up * (0.4 + 1.5 * Math.random()) + 0.35, Math.sin(a) * (0.5 + r)).normalize().multiplyScalar((b.kind === 2 ? 1.2 : 2) + Math.random() ** 1.6 * (b.kind === 2 ? 5 : 7)); b.w.set(rnd(9), rnd(9), rnd(9));
      const k = b.kind === 0 ? 0.006 + 0.014 * Math.random() ** 2 : b.kind === 1 ? 0.007 + 0.006 * Math.random() : 0.0024 + 0.0026 * Math.random(); b.s.set(k * (b.kind === 0 ? 0.35 : 1), k * (0.8 + Math.random() * 0.8), k); });

    // ───────── 振り付け。x は殴る手の側が＋。body＝[高さ, 前後, 前傾, ひねり]、neck＝[うつむき, 向き]、hand＝殴る手の手首、f＝指の向き、n＝手のひらの向き、other＝反対の手（x は反対側が＋）、fh・fo＝足 [横, 高さ, 前後, つま先立ち] ─────────
    const HOUR = girl.jewel.userData.hour.position, chest = V(0, HOUR.y + girl.jewel.position.y + 1.07, HOUR.z + girl.jewel.position.z), Fg = [-0.93, 0.18, 0.1], take = [0.047, chest.y - 0.009, chest.z + 0.026];
    let prev = { body: [1.07, 0, 0.01, 0], neck: [0.03, 0], hand: [0.2, 0.95, 0.1], f: [-0.1, -1, 0.15], n: [-1, 0, 0], pole: [0.8, -0.7, -0.5], curl: [0.35], other: [0.2, 0.93, 0.05], fh: [0.1, 0.077, -0.03, 0], fo: [0.1, 0.077, 0.03, 0], wind: [0.1] };
    const track = (list, from = prev) => { let p = from; const ks = list.map(([at, v]) => ({ at, v: p = { ...p, ...v } })), out = {}; return t => { let i = 0; while (i < ks.length - 2 && t >= ks[i + 1].at) i++; const a = ks[i], b = ks[i + 1], u = smooth(a.at, b.at, t); for (const k in a.v) out[k] = a.v[k].map((x, j) => lerp(x, b.v[k][j], u)); return out; }; }; // ほかのカットインが、自分の振り付けを作るとき用
    const first = prev, keys = [
      [0, {}],
      [T.grab, { hand: take, f: Fg, n: [0, 0.1, -1], curl: [0.8], neck: [0.12, 0.05] }],
      [T.grab + 0.08, {}],
      [T.tear, { hand: [0.12, 1.25, 0.33], f: [-0.8, 0.2, 0.3], body: [1.065, 0, 0.03, -0.12] }],
      [T.tear + 0.1, { hand: [0.23, 1.27, 0.4], f: [-0.5, 0.5, 0.6], n: [-0.6, 0, -0.8], body: [1.06, 0, 0.05, -0.22], neck: [0.02, 0], wind: [0.25] }],
      [T.crush - 0.34, { hand: [0.085, 1.35, 0.36], f: [-0.9, 0.25, 0.32], n: [-0.3, 0.05, -0.95], body: [1.065, 0, 0.02, -0.1], neck: [0.1, 0.06], wind: [0.15] }],
      [T.crush - 0.05, { curl: [0.9] }],
      [T.crush, { curl: [1], hand: [0.085, 1.345, 0.37], wind: [0.3] }],
      [T.raise - 0.01, { neck: [0.03, 0], wind: [0.18] }],
      [T.raise, { body: [0.99, 0, 0.16, 0.35], hand: [0.24, 1.08, 0.02], f: [0, 0.1, 1], n: [-1, 0, 0], pole: [0.5, 0.1, -1], other: [0.1, 1.24, 0.36], fh: [0.12, 0.077, -0.24, 0], fo: [0.1, 0.077, 0.18, 0], neck: [0.02, 0], wind: [0.25] }],
      [T.dash - 0.06, { body: [0.9, -0.06, 0.42, 0.95], hand: [0.32, 1.0, -0.33], f: [-0.1, 0, 1], other: [0.03, 1.2, 0.46], fh: [0.13, 0.077, -0.42, 0.3], fo: [0.1, 0.077, 0.26, 0], wind: [0.45] }],
      [T.dash, {}],
      [T.hit, { body: [0.85, 0.12, 0.52, -0.8], hand: [0.03, 1.03, 0.85], f: [0, 0, 1], n: [0, -1, 0], pole: [0.8, -0.5, -0.2], other: [0.3, 1.0, -0.14], fh: [0.13, 0.12, -0.6, 0.8], fo: [0.1, 0.077, 0.44, 0], wind: [1] }],
      [T.hit + 0.5, { body: [0.86, 0.13, 0.48, -0.86], hand: [0.01, 1.07, 0.87], wind: [0.55] }],
      [T.palm - 0.01, { wind: [0.2] }],
      [T.palm, { body: [1.07, 0, 0.01, -0.08], hand: [0.09, 1.2, 0.3], f: [-0.35, 0.08, 0.93], n: [0, -1, 0], pole: [0.7, -1, -0.3], other: [0.2, 0.93, 0.05], fh: [0.1, 0.077, -0.03, 0], fo: [0.1, 0.077, 0.03, 0], neck: [0.3, 0.1], wind: [0.08] }],
      [T.open + 0.1, { hand: [0.075, 1.24, 0.31] }],
      [T.end, { hand: [0.075, 1.25, 0.31] }],
    ].map(([at, v]) => ({ at, v: prev = { ...prev, ...v } })), now = {};
    const pose = t => { let i = 0; while (i < keys.length - 2 && t >= keys[i + 1].at) i++; const a = keys[i], b = keys[i + 1], u = smooth(a.at, b.at, t); for (const k in a.v) now[k] = a.v[k].map((x, j) => lerp(x, b.v[k][j], u)); return now; };

    const act = { body: [], neck: [], eye: 0, wind: 0, hands: [0, 1].map(() => ({ p: V(), pole: V() })), feet: [0, 1].map(() => ({ p: V(), tip: 0 })) }, F = V(), P = V(), X = V(), Q = new THREE.Quaternion(), M = new THREE.Matrix4(), hg = V(), up = V(), a = V(), fist = V(); let crushed = false, h = -1;
    const at = (x, y, z, out) => out.set(g.position.x + -h * z, y, g.position.z + x); // 殴る手は、いつもカメラの側（z の大きい側）
    return {
      shards, fist, at, still: t => t >= T.crush && t < T.wake, get hand() { return hands[(h + 1) / 2]; }, track: list => track(list, first),
      play(dt, s, x, z, t, K = null) { // K：自分の振り付け（track が返す姿勢）。踏みこみはしない
        h = -s; const k = K || pose(t), hand = hands[(h + 1) / 2], hurry = K ? 0 : clamp((t - T.dash) / (T.hit - T.dash), 0, 1) ** 2; g.visible = true; g.rotation.set(0, s * Math.PI / 2, 0); g.updateMatrixWorld(true);
        const shiver = t > T.crush - 0.42 && t < T.crush ? 0.0035 * smooth(T.crush - 0.42, T.crush, t) : 0;
        act.body[0] = k.body[0]; act.body[1] = k.body[1]; act.body[2] = k.body[2]; act.body[3] = h * k.body[3]; act.neck[0] = k.neck[0] - k.body[2] * 0.95; act.neck[1] = h * (k.neck[1] - k.body[3]); act.wind = k.wind[0]; act.eye = t >= T.palm ? 2 : 0;
        F.set(h * k.f[0], k.f[1], k.f[2]).normalize(); P.set(h * k.n[0], k.n[1], k.n[2]); if (t >= T.palm) { const r = Math.PI * smooth(T.turn, T.open + 0.12, t); P.set(-h * Math.sin(r), -Math.cos(r), 0); } P.addScaledVector(F, -P.dot(F)).normalize(); M.makeBasis(X.crossVectors(F, P), F, P); Q.setFromRotationMatrix(M); // 手首をやさしく返す
        const A = act.hands[(h + 1) / 2], B = act.hands[(1 - h) / 2]; A.p.set(h * k.hand[0] + rnd(shiver), k.hand[1] + rnd(shiver), k.hand[2] + rnd(shiver)); A.pole.set(h * k.pole[0], k.pole[1], k.pole[2]); B.p.set(-h * k.other[0], k.other[1], k.other[2]); B.pole.set(-h * 0.6, -0.8, -0.5);
        [[k.fh, h], [k.fo, -h]].forEach(([q, d]) => { const f = act.feet[(d + 1) / 2]; f.p.set(d * q[0], q[1], q[2]); f.tip = q[3]; });
        girl.update(dt, { x: x + s * REACH * hurry, z, speed: 1, act });
        const arm = girl.arms[(h + 1) / 2], open = smooth(T.open, T.open + 0.42, t), curl = t >= T.palm ? lerp(1, 0.06, open) : k.curl[0]; hands.forEach(q => { q.h.visible = q === hand; }); arm.hand.visible = false; hand.h.position.copy(arm.hand.position); hand.h.quaternion.copy(Q); hand.bend(curl);

        // 砂時計：首 → 手の中 → 粉々 → 手のひらの上
        const wrist = hand.h.position, held = t >= T.grab && t < T.crush, back = t >= T.open + 0.02; girl.jewel.visible = t < T.grab; hour.visible = held || back; up.copy(X).multiplyScalar(h < 0 ? 1 : -1);
        if (held) { hg.copy(wrist).addScaledVector(F, SEAT[0]).addScaledVector(P, SEAT[1]); hour.position.copy(hg); hour.scale.setScalar(lerp(1, BIG, smooth(T.grab, T.tear, t))); hour.quaternion.setFromRotationMatrix(M.makeBasis(a.crossVectors(up, P), up, P)); }
        if (back) { const big = BIG * smooth(T.open, T.open + 0.3, t); hour.scale.setScalar(Math.max(0.01, big)); hg.copy(wrist).addScaledVector(F, 0.052).addScaledVector(P, 0.019 + 0.049 * big); hour.position.copy(hg); up.copy(P); hour.quaternion.setFromRotationMatrix(M.makeBasis(a.crossVectors(up, F), up, F)); }
        const size = hour.scale.x, top = hg.clone().addScaledVector(up, 0.056 * size), pull = t - T.tear; cords.forEach(m => { m.visible = false; });
        if (held && pull < 0) [-1, 1].forEach((d, i) => { const n = V(d * 0.074, 0.404, 0.02).applyMatrix4(girl.body.matrix), c = V(d * 0.06, 0.37, 0.085).applyMatrix4(girl.body.matrix); rope(cords[i], [n, c, c.clone().lerp(top, 0.5).add(V(0, -0.012 * (1 - smooth(T.grab, T.tear, t)), 0)), top]); }); // ぴんと張って、切れる
        else if (pull >= 0 && t < T.raise) [-1, 1].forEach((d, i) => { const drop = 1 - Math.exp(-pull * 8), from = held ? top : hg.copy(wrist).addScaledVector(F, SEAT[0]).addScaledVector(up, 0.03), w = Math.sin(pull * 24 + i) * Math.exp(-pull * 4); rope(cords[i], [0, 0.35, 0.7, 1].map(u => from.clone().add(V(u * (d * lerp(0.1, 0.035, drop) + 0.05 * w * u), 0.02 * Math.sin(Math.min(1, u * 3) * Math.PI) + lerp(0.04, -0.2, drop) * u ** 1.3, u * lerp(-0.18, 0.02, drop) + 0.05 * w * u)))); });
        else if (back) { const e = smooth(T.open + 0.12, T.open + 0.4, t); if (e > 0.02) [-1, 1].forEach((d, i) => { const side = V().copy(X).multiplyScalar(d * 0.05), low = wrist.clone().addScaledVector(F, 0.03).addScaledVector(X, d * 0.012).add(V(0, -0.17 * e, 0)); rope(cords[i], [top, top.clone().lerp(wrist, 0.35).addScaledVector(X, d * 0.034).addScaledVector(P, -0.012), wrist.clone().addScaledVector(F, 0.04).add(side).addScaledVector(P, 0.02), wrist.clone().addScaledVector(F, 0.036).addScaledVector(side, 1.02).addScaledVector(P, -0.045), low]); }); } // 切れたはずの紐も、輪に戻って手のひらから垂れる

        // かけら：噴き出した瞬間に時が止まり、宙に浮いたまま動かない
        g.updateMatrixWorld(true); hand.h.localToWorld(fist.set(0, 0.05, 0.02));
        if (t >= T.crush && !crushed) { crushed = true; burst(); shards.position.copy(fist); }
        const q = t - T.crush; shards.visible = crushed && t < T.palm; if (shards.visible) { const go = (1 - Math.exp(-q * 13)) / 13; bits.forEach((b, i) => { o.position.copy(b.v).multiplyScalar(go * 1.25); o.rotation.set(b.w.x * go * 9 + i, b.w.y * go * 9, b.w.z * go * 9); o.scale.copy(b.s); o.updateMatrix(); shards.setMatrixAt(i, o.matrix); }); shards.instanceMatrix.needsUpdate = true; }
      },
      rest() { crushed = false; shards.visible = hour.visible = false; hands.forEach(q => { q.h.visible = false; }); girl.arms.forEach(R => { R.hand.visible = true; }); cords.forEach(m => { m.visible = false; }); girl.jewel.visible = true; g.rotation.set(0, 0, 0); },
    };
  }

  // ───────── 灰色の世界：描き終えた画面を写し取り、輪の内側（back なら外側）だけ色を抜いて重ね、最後に layers 1 番の物を色つきで描き直す ─────────
  function gray(THREE, ren) {
    const U = { map: { value: null }, at: { value: new THREE.Vector2(0.5, 0.5) }, wide: { value: 1 }, r: { value: 0 }, back: { value: 0 } }, size = new THREE.Vector2(), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), room = new THREE.Scene(), p = new THREE.Vector3(); let shot = null;
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: U, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 q; void main() { q = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `uniform sampler2D map; uniform vec2 at; uniform float wide, r, back; varying vec2 q;
        void main() { vec2 d = (q - at) * vec2(wide, 1.); float l = length(d), rim = exp(-pow((l - r) / .045, 2.)); vec3 c = texture2D(map, q - normalize(d + 1e-5) / vec2(wide, 1.) * rim * .035).rgb; float g = dot(c, vec3(.3, .59, .11)); g = mix(g, smoothstep(.0, 1.05, g), .7) * .93;
          float m = smoothstep(r - .03, r + .03, l); if (back < .5) m = 1. - m; gl_FragColor = vec4(mix(c, vec3(g), m) + rim * .3, 1.); }` })); quad.frustumCulled = false; room.add(quad);
    return { render(scene, cam, { r, back = false, at }) {
      ren.render(scene, cam); ren.getDrawingBufferSize(size); if (!shot || shot.image.width !== size.x || shot.image.height !== size.y) { if (shot) shot.dispose(); shot = U.map.value = new THREE.FramebufferTexture(size.x, size.y); }
      ren.copyFramebufferToTexture(shot); if (at) p.copy(at).project(cam); else p.set(0, 0, 0); U.at.value.set(p.x / 2 + 0.5, p.y / 2 + 0.5); U.wide.value = size.x / size.y; U.r.value = r; U.back.value = back ? 1 : 0;
      const bg = scene.background, mask = cam.layers.mask; ren.autoClear = false; ren.shadowMap.autoUpdate = false; ren.render(room, flat); scene.background = null; cam.layers.set(1); ren.render(scene, cam); cam.layers.mask = mask; scene.background = bg; ren.autoClear = ren.shadowMap.autoUpdate = true;
    } };
  }
  window.KagoHourglass = { create, gray };
})();
