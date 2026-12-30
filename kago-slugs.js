/* ナメクジの波：大きくて丸いナメクジが、うしろから登ってきて、てっぺんを越え、前へなだれ落ちていく。まん中の大きい1匹の背中に人が乗る
   集合体が苦手な人のために、数は少なく、模様や細かい粒は付けない（増やさないこと）

   使い方：
     const slugs = KagoSlugs.create(THREE);  parent.add(slugs.group);
     slugs.update(dt, amount)     amount＝波の盛り上がり 0〜1（0 で消える）
     slugs.top()                  乗る1匹の背中の高さ（足を置く高さ）
   向き：前は +Z、波のてっぺんは原点 */
(function () {
  'use strict';

  // ───────── 数・大きさ・色はここで変える ─────────
  const LANES = [-0.9, -0.47, 0.47, 0.9], ROWS = 3, SPRAY = 2, KING = 1.42; // 流れる列の位置、1列の数、跳ねる数、乗る1匹の大きさ
  const CURL = 0.42, CREST = 0.46, HALF = 1.18, BACK = -1.85, FRONT = 1.15, SPEED = 2.1; // 前へせり出す量、波の高さ、横幅の半分、うしろ端と前端、流れる速さ（m/秒）
  const SKIN = [0x4fae93, 0x43a08c, 0x5cb899], BELLY = 0xfffaf0, INSIDE = 0x9bdcc6, LINE = 0x1f3532; // 背中、おなか、下のぬめぬめの波、輪郭線

  function create(THREE, big = 0) { // big：巨大な1匹だけを作るとき、体を何倍に伸ばすか（下の giant 用）
    const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t, smooth = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const group = new THREE.Group(); group.visible = false;

    // ───────── 1匹の形：ころんと丸く、頭を持ち上げて、のどからおなかの白を見せる ─────────
    // kind：0＝体（under がプラスの側はおなかの白）、1＝目玉
    const pos = [], kind = [], under = [], idx = [];
    const tube = (R, C, at) => { const o = pos.length / 3; for (let r = 0; r <= R; r++) for (let i = 0; i < C; i++) { const { p, k = 0, b = -1 } = at(r / R, i / C * TAU); pos.push(p.x, p.y, p.z); kind.push(k); under.push(b); if (r < R) { const a = o + r * C + i, d = o + r * C + (i + 1) % C; idx.push(a, d, a + C, d, d + C, a + C); } } };
    const back = z => z * (big || 1), spine = new THREE.CatmullRomCurve3([V(0, 0.03, back(-0.43)), V(0, 0.095, back(-0.27)), V(0, 0.13, back(-0.07)), V(0, 0.14, 0.1), V(0, 0.2, 0.225), V(0, 0.305, 0.285)]);
    tube(34, 28, (u, a) => { const c = spine.getPoint(u), d = spine.getTangent(u), X = V(1, 0, 0), U = d.clone().cross(X), r = u < 0.5 ? Math.sin(Math.PI / 2 * u / 0.5) ** 0.75 : lerp(1, 0.8, smooth(0.5, 0.85, u)), end = Math.sqrt(Math.max(0, 1 - Math.max(0, (u - 0.8) / 0.2) ** 2)), w = Math.max(0.0005, r * end); const p = c.addScaledVector(X, Math.cos(a) * 0.17 * w).addScaledVector(U, Math.sin(a) * 0.14 * w); p.y = Math.max(p.y, 0.004); return { p, b: -Math.sin(a) - 0.12 }; });
    const orb = (o, r, k) => tube(12, 16, (u, a) => { const e = Math.PI * u, w = Math.max(0.0005, Math.sin(e) * r); return { p: V(o.x + Math.cos(a) * w, o.y - Math.cos(e) * r, o.z - Math.sin(a) * w), k }; });
    [-1, 1].forEach(s => { const a = V(s * 0.034, 0.235, 0.255), b = V(s * 0.075, 0.43, 0.3); tube(4, 10, (u, k) => ({ p: a.clone().lerp(b, u).add(V(Math.cos(k) * 0.022, 0, -Math.sin(k) * 0.022)) })); orb(b.clone().add(V(0, 0.02, 0)), 0.05, 1); }); // 太く短いつのの先に、大きな目玉
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('kind', new THREE.Float32BufferAttribute(kind, 1)); geo.setAttribute('under', new THREE.Float32BufferAttribute(under, 1)); geo.setIndex(idx); geo.computeVertexNormals();

    const TOTAL = big ? 1 : LANES.length * ROWS + 4 + SPRAY, ramp = new THREE.DataTexture(new Uint8Array([165, 215, 255, 255]), 4, 1, THREE.RedFormat); ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
    const mat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: ramp }); mat.onBeforeCompile = s => { s.uniforms.belly = { value: new THREE.Color(BELLY) };
      s.vertexShader = 'attribute float kind, under; varying float vKind, vUnder; varying vec3 vDir;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vKind = kind; vUnder = under; vDir = mat3(instanceMatrix) * normal;');
      s.fragmentShader = 'uniform vec3 belly; varying float vKind, vUnder; varying vec3 vDir;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n if (vKind > .5) { vec3 n = normalize(vNormal); float rim = 1. - n.z; vec3 g = mix(vec3(.30, .62, .86), vec3(.86, .97, 1.), smoothstep(.45, -.75, n.y + .25 * n.x)); g = mix(g, vec3(.80, .74, .98), .55 * smoothstep(.1, .8, n.x) * smoothstep(.5, -.3, n.y)); g = mix(g, vec3(.20, .42, .68), .7 * smoothstep(.62, 1., rim)); g = mix(g, vec3(1.), smoothstep(.27, .22, length((n.xy - vec2(-.36, .42)) * vec2(1., 1.25)))); g = mix(g, vec3(1.), .85 * smoothstep(.13, .09, length(n.xy - vec2(.42, -.45)))); diffuseColor.rgb = g; } else if (vUnder > 0.) diffuseColor.rgb = belly;'); }; // 目は水晶玉：黒目はなく、上は青く、光の抜ける下側が明るい。左上に大きなつや、右下に小さな光
    const body = new THREE.InstancedMesh(geo, mat, TOTAL), line = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { c: { value: new THREE.Color(LINE) } }, vertexShader: 'attribute float kind; varying float k; void main(){ k = kind; mat4 m = modelViewMatrix * instanceMatrix; vec4 p = m * vec4(position,1.); p.xyz += normalize(mat3(m) * normal) * mix(.0065, .004, kind); gl_Position = projectionMatrix * p; }', fragmentShader: 'uniform vec3 c; varying float k; void main(){ gl_FragColor = vec4(mix(c, vec3(.16,.34,.52), k),1.); }' }), TOTAL);
    line.instanceMatrix = body.instanceMatrix; body.castShadow = body.receiveShadow = true; body.frustumCulled = line.frustumCulled = false; group.add(body, line);

    if (big) { body.setMatrixAt(0, new THREE.Matrix4()); body.setColorAt(0, new THREE.Color(SKIN[0])); return { group, mesh: [body, line] }; }

    // ───────── 波の形 ─────────
    let t = 0, amount = 0;
    const height = (x, z) => { const back = smooth(BACK, -0.12, z) ** 1.25, front = 1 - smooth(0.25, 1.0, z), wide = 1 - smooth(0.45, HALF, Math.abs(x)); return amount * (CREST * back * front * wide + 0.03 * Math.sin(z * 3.2 - t * 8 + x * 1.5) * smooth(BACK, -1.3, z) * front); };
    const spot = (x, z, out) => { const y = height(x, z); return out.set(x, y, z + CURL * smooth(0.15, 0.6, z) * Math.max(0, y / CREST) ** 1.3); }; // 波頭：高いところほど前へせり出す
    const TABLE = []; { amount = 1; let d = 0; const a = V(), b = V(); spot(0.5, BACK, a); TABLE.push([0, BACK]); for (let i = 1; i <= 200; i++) { const z = lerp(BACK, FRONT, i / 200); spot(0.5, z, b); d += a.distanceTo(b); a.copy(b); TABLE.push([d, z]); } amount = 0; } // 表面に沿った長さで並べる
    const LEN = TABLE[200][0], along = u => { const d = u * LEN; let lo = 0, hi = 200; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (TABLE[m][0] <= d) lo = m; else hi = m; } const [d0, z0] = TABLE[lo], [d1, z1] = TABLE[hi]; return lerp(z0, z1, clamp((d - d0) / (d1 - d0), 0, 1)); };
    // 下に敷く、ぬめぬめの波。陰と、ゆっくり流れるつやを付ける
    const GX = 18, GZ = 40, hill = new THREE.PlaneGeometry(1, 1, GX, GZ), fill = new THREE.Mesh(hill, new THREE.MeshToonMaterial({ color: INSIDE, gradientMap: ramp, side: THREE.DoubleSide })); fill.frustumCulled = false; fill.receiveShadow = true; group.add(fill);
    const flowTime = { value: 0 }; fill.material.onBeforeCompile = s => { s.uniforms.time = flowTime; s.vertexShader = 'varying vec2 vAt;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vAt = uv;'); s.fragmentShader = 'uniform float time; varying vec2 vAt;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n float d = vAt.x * 6. + .35 * sin(vAt.y * 9. + time * 8.), k = abs(fract(d) - .5); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.93, 1., .97), .75 * step(.47, k) * smoothstep(0., .15, vAt.y) * smoothstep(1., .85, vAt.y)); diffuseColor.rgb *= mix(.72, 1., smoothstep(0., .22, vAt.y));'); };

    const flow = LANES.flatMap((x, l) => Array.from({ length: ROWS }, (_, r) => ({ x: x + (rnd() - 0.5) * 0.08, u: (r + (l % 2) * 0.5) / ROWS + (rnd() - 0.5) * 0.02, size: 1.22 + rnd() * 0.14, beat: rnd() * TAU })));
    const still = [{ x: 0, z: 0.04, size: KING, king: true }, { x: 0.02, z: -0.98, size: 1.15 }, { x: -0.02, z: -1.66, size: 1 }, { x: 0, z: 0.62, size: 1.1 }].map(q => ({ ...q, beat: rnd() * TAU })); // まん中の列は、いっしょに進む
    const drops = Array.from({ length: SPRAY }, (_, i) => ({ x: i ? 0.62 : -0.6, u: i * 0.5, size: 0.62, vy: 2.1, vz: 1.1, vx: i ? 0.35 : -0.35 }));
    for (let i = 0; i < TOTAL; i++) body.setColorAt(i, new THREE.Color(SKIN[i % SKIN.length]));
    const M = new THREE.Matrix4(), F = V(), N = V(), S = V(), A = V(), B = V(), O = V(), Q = new THREE.Quaternion(), R = new THREE.Euler(), E = 0.14;
    const put = (i, x, z, size, pulse, turn) => { F.copy(spot(x, z + E, A)).sub(spot(x, z - E, B)).normalize(); S.copy(spot(x + E, z, A)).sub(spot(x - E, z, B)).normalize(); N.crossVectors(F, S).normalize(); F.addScaledVector(S, turn).normalize(); S.crossVectors(N, F); spot(x, z, O); const k = Math.max(1e-4, size); M.makeBasis(S.multiplyScalar(k * (1 - 0.07 * pulse)), N.multiplyScalar(k * (1 - 0.06 * pulse)), F.multiplyScalar(k * (1 + 0.16 * pulse))); /* 這う：前へ伸びて細くなり、縮んで太くなる */ M.setPosition(O); body.setMatrixAt(i, M); };
    return {
      group, top: () => height(0, 0.04) + 0.232 * KING * smooth(0, 0.5, amount),
      update(dt, a) {
        amount = a; group.visible = a > 0.01; if (!group.visible) return; t += dt; const grow = smooth(0, 0.4, a);
        const p = hill.attributes.position; for (let r = 0, k = 0; r <= GZ; r++) for (let i = 0; i <= GX; i++, k++) { const x = (i / GX * 2 - 1) * (HALF - 0.2) * Math.sqrt(1 - 0.75 * (r / GZ * 2 - 1) ** 6), z = lerp(BACK + 0.25, FRONT - 0.2, r / GZ); spot(x, z, F); p.setXYZ(k, x, F.y - 0.01, F.z - 0.03 * smooth(0.1, 0.4, z)); } p.needsUpdate = true; hill.computeVertexNormals(); flowTime.value = t;
        let i = 0;
        flow.forEach(q => { const ph = t * 6.5 + q.beat, u = (q.u + (t * SPEED + 0.07 * Math.sin(ph - 1.2)) / LEN + 1) % 1; put(i++, q.x, along(u), q.size * grow * smooth(0, 0.1, u) * (1 - smooth(0.92, 1, u)), Math.sin(ph), 0.1 * Math.sin(t * 2.4 + q.beat)); }); // 伸びるときにぐっと進み、縮むときに止まる。這いながら進む
        still.forEach(q => put(i++, q.x, q.z + (q.king ? 0 : 0.05 * Math.sin(t * 6.5 + q.beat - 1.2)), q.size * grow, (q.king ? 0.45 : 1) * Math.sin(t * 6.5 + q.beat), q.king ? 0.03 * Math.sin(t * 2 + q.beat) : 0.1 * Math.sin(t * 2.4 + q.beat)));
        drops.forEach(q => { const n = (q.u + t * 0.95) % 1, w = n * 1.15, h = spot(q.x, 0.45, A).y; M.compose(O.set(q.x + q.vx * w, Math.max(0, h + q.vy * w - 3.4 * w * w), A.z + q.vz * w), Q.setFromEuler(R.set(lerp(-0.7, 0.7, n), 0, 0)), S.setScalar(Math.max(1e-4, q.size * grow * smooth(0, 0.12, n) * (1 - smooth(0.85, 1, n))))); body.setMatrixAt(i++, M); }); // 波頭から、ぴょんと跳ねる
        body.instanceMatrix.needsUpdate = true;
      },
    };
  }
  // 新幹線なみに大きい1匹。place(side, x, z, t, hit)：side の側へ突き進む。x＝鼻先の場所（side をかけた値）、t＝秒、hit＝ぶつかった反動 0〜1
  function giant(THREE) {
    const q = create(THREE, 3.4), SIZE = 9.6, NOSE = 0.385; q.group.visible = false;
    return { group: q.group, hide() { q.group.visible = false; }, place(side, x, z, t, hit = 0) { const w = Math.sin(t * 15), k = 0.045 * w - 0.2 * hit; q.group.visible = true; q.group.rotation.set(-0.05 * Math.abs(w) * (1 - hit), side * Math.PI / 2, 0.025 * Math.sin(t * 11)); q.group.scale.set(SIZE * (1 - k * 0.5), SIZE * (1 - k * 0.6), SIZE * (1 + k)); q.group.position.set(x - side * NOSE * SIZE * (1 + k), 0, z); } };
  }
  window.KagoSlugs = { create, giant };
})();
