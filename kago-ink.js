/* 墨絵のキメ：その瞬間の絵を1枚だけ撮って、和紙に墨で描いたような静止画にする（うえづりくんのカットイン）
     const ink = KagoInk.create(THREE, ren);
     ink.render(scene, cam, { t, keep, at, foot, side, circle })
       t＝止まってからの秒数、keep＝残して描く物（ほかは白い紙になる）、at＝体のまん中、foot＝足もと（どちらも世界の座標）、circle＝背中に筆の円を描く
     ink.reset()      次に使うとき、撮り直す */
(() => {
  function create(THREE, ren) {
    const U = { map: { value: null }, px: { value: new THREE.Vector2() }, at: { value: new THREE.Vector2() }, foot: { value: new THREE.Vector2() }, wide: { value: 1 }, t: { value: 0 }, side: { value: 1 }, circle: { value: 0 } };
    const size = new THREE.Vector2(), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), room = new THREE.Scene(), p = new THREE.Vector3(), white = new THREE.Color(1, 1, 1); let shot = null, taken = false;
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: U, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 q; void main() { q = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `uniform sampler2D map; uniform vec2 px, at, foot; uniform float wide, t, side, circle; varying vec2 q;
        float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y); }
        float fbm(vec2 p) { return noise(p) * .5 + noise(p * 2.03 + 7.1) * .27 + noise(p * 4.1 + 3.7) * .15 + noise(p * 8.3) * .08; }
        float lum(vec2 u) { return dot(texture2D(map, u).rgb, vec3(.3, .59, .11)); }
        void main() {
          vec2 s = vec2(wide, 1.), u = (q - .5) * (1. - .05 * exp(-t * 30.)) + .5, w = u * s; // 止まった瞬間だけ、わずかに寄っていて、すっと収まる
          float n = fbm(w * 9.), n2 = fbm(w * 26. + 4.), grain = noise(w * vec2(420., 380.)) * .6 + noise(w * 150.) * .4;
          vec2 v = u + (vec2(fbm(w * 14.), fbm(w * 14. + 9.)) - .5) * .008 / s; // 筆のふるえ
          vec2 r = vec2(.0024 + .0034 * n) / s; float a = lum(v), l = lum(v - vec2(r.x, 0.)), m = lum(v + vec2(r.x, 0.)), d = lum(v - vec2(0., r.y)), e = lum(v + vec2(0., r.y)), c1 = lum(v + r * .7), c2 = lum(v - r * .7), c3 = lum(v + vec2(r.x, -r.y) * .7), c4 = lum(v + vec2(-r.x, r.y) * .7);
          float edge = length(vec2(l - m, d - e)) + .6 * length(vec2(c1 - c2, c3 - c4)), dark = 1. - (a * 2. + l + m + d + e + c1 + c2 + c3 + c4) / 10.;
          float soft = 0.; for (int i = 0; i < 12; i++) { float k = float(i) * .5236; soft += 1. - lum(v + vec2(cos(k), sin(k)) * (.012 + .014 * n2) / s); } soft /= 12.;
          float ink = .16 * smoothstep(.12, .3, dark + .16 * (n - .5)) + .26 * smoothstep(.4, .54, dark + .2 * (n2 - .5)) + .46 * smoothstep(.66, .8, dark + .16 * (n - .5)); // 薄墨、中墨、濃墨
          ink = max(ink * (.82 + .36 * n2), .13 * smoothstep(.1, .7, soft)); // にじみ
          ink = max(ink, smoothstep(.2, .55, edge) * (.66 + .5 * n)); // 輪郭の筆
          vec2 g = (u - foot) * s; float x = g.x * side, len = smoothstep(-.62, -.2, x) * (1. - smoothstep(.25, .75, x)), y = g.y + .012 + .012 * sin(x * 5.) + .01 * (n - .5), dry = smoothstep(.2, .55, noise(vec2(x * 5., y * 330.)) + .55 * len - .1); // 足もとの、かすれた一筆
          ink = max(ink, len * dry * (1. - smoothstep(.008, .02, abs(y))) * .72); ink = max(ink, .2 * len * exp(-pow(max(0., -y) / .05, 2.)) * step(y, 0.) * n * 1.5);
          if (circle > .5) { vec2 h = (u - at) * s; float R = .37, an = atan(h.y, h.x * side) / 6.2832 + .5, turn = fract(an + .2), rr = length(h) + .014 * (fbm(vec2(turn * 9., 2.)) - .5), thick = mix(.052, .02, turn) * (.8 + .5 * noise(vec2(turn * 14., 1.))), st = noise(vec2((rr - R) * 330., turn * 9.)); // 円相：太く入って、かすれながら一周する
            float body = (1. - smoothstep(thick * .8, thick, abs(rr - R))) * smoothstep(turn * 1.05 - .42, turn * 1.05 - .18, st) * smoothstep(0., .015, turn) * (1. - smoothstep(.9, .94, turn)); ink = max(ink, body * .84 * (1. - step(.5, step(.42, 1. - a)))); }
          vec2 cell = w * 8., id = floor(cell); for (int i = 0; i < 9; i++) { vec2 o = id + vec2(float(i % 3) - 1., float(i / 3) - 1.); float k = hash(o + 3.7); if (k > .8) { vec2 z = o + .5 + (vec2(hash(o + 1.3), hash(o + 8.9)) - .5) * .8; float far = length((z / 8. / s - at) * s), big = (.02 + .13 * pow(hash(o + 5.1), 4.)) * smoothstep(0., .1, t - far * .08) * smoothstep(.16, .3, far) * (1. - smoothstep(.55, .85, far)); ink = max(ink, .8 * (1. - smoothstep(big * .8, big + .001, length(cell - z) + .02 * (n2 - .5)))* step(.012, big)); } } // 飛び散る墨
          ink *= .86 + .2 * smoothstep(.2, .6, grain); vec3 paper = vec3(.955, .935, .88) - .035 * (fbm(w * 3.) - .5) - .03 * (grain - .5) - .1 * smoothstep(.55, 1.05, length((q - .5) * vec2(1.15, 1.)));
          gl_FragColor = vec4(mix(paper, vec3(.055, .052, .065), clamp(ink, 0., .97)), 1.); }` })); quad.frustumCulled = false; room.add(quad); ren.compile(room, flat);
    const has = (o, f) => { let y = false; o.traverse(q => { if (f(q)) y = true; }); return y; };
    return {
      reset() { taken = false; },
      render(scene, cam, { t, keep, at, foot, side = 1, circle = false, sun = null }) {
        ren.getDrawingBufferSize(size); if (!shot || shot.image.width !== size.x || shot.image.height !== size.y) { if (shot) shot.dispose(); shot = U.map.value = new THREE.FramebufferTexture(size.x, size.y); shot.minFilter = shot.magFilter = THREE.LinearFilter; taken = false; }
        if (!taken) { taken = true; const off = [], walk = o => o.children.forEach(c => { if (keep.includes(c) || c.isLight) return; if (has(c, q => keep.includes(q) || q.isLight)) { walk(c); if (c.isMesh && c.material) { off.push([c.material, 'visible', c.material.visible]); c.material.visible = false; } } else if (c.visible) { off.push([c, 'visible', true]); c.visible = false; } });
          const bg = scene.background, fog = [scene.fog.near, scene.fog.far]; walk(scene); if (sun) { off.push([sun.shadow, 'intensity', sun.shadow.intensity]); sun.shadow.intensity = 0; } /* 影は描かず、体をはっきり見せる */ scene.background = white; scene.fog.near = 900; scene.fog.far = 1000; ren.render(scene, cam); ren.copyFramebufferToTexture(shot); scene.background = bg; [scene.fog.near, scene.fog.far] = fog; off.reverse().forEach(([o, k, v]) => { o[k] = v; });
          p.copy(at).project(cam); U.at.value.set(p.x / 2 + 0.5, p.y / 2 + 0.5); p.copy(foot).project(cam); U.foot.value.set(p.x / 2 + 0.5, p.y / 2 + 0.5); }
        U.wide.value = size.x / size.y; U.t.value = t; U.side.value = side; U.circle.value = circle ? 1 : 0; ren.render(room, flat);
      },
    };
  }
  window.KagoInk = { create };
})();
