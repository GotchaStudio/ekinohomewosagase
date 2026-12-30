/* キャラ図鑑：タイトル画面の「キャラ図鑑」から開く。モデルはゲーム本編のものをそのまま使い、開いている間だけ背景と光を図鑑用に変える
     const zukan = KagoZukan.create(THREE, { scene, cam, ren, sun, stage, duo, cat, sleeper, boss, S, speed, closed });
     zukan.meet('rat', 'owl')      出会ったキャラを記録する（id を並べる）。まだのキャラは、シルエットと「？？？」になる
     zukan.leave() / zukan.back()  カットインを見せる間、図鑑を引っこめる / 戻す。始めるのは、create に渡した play(カットインの名前)
     zukan.open() / zukan.close() / zukan.frame(dt)      開いている間（zukan.on）は、毎フレーム frame を呼ぶ */
(() => {
  // ───────── 名前と説明文はここを書き換える（text の改行は \n）。ルビは {漢字|よみ} と書く。boss: true を付けると「ボス」のタブに入る ─────────
  const LIST = [
    { id: 'rider', name: '{針元|はりもと}くん', text: '準備中' },
    { id: 'pusher', name: '{上津利|うえづり}くん', text: '準備中' },
    { id: 'owl', name: 'フクロウ', text: '準備中' },
    { id: 'rat', name: 'ネズミ', text: '準備中' },
    { id: 'man', name: '{鳩栗|はとぐり}さん', text: '準備中' },
    { id: 'skater', name: '{須根井|すねい}{先生|せんせい}', text: '準備中' },
    { id: 'cat', name: '{猫|ねこ}とおじさん', text: '準備中' },
    { id: 'girl', name: '{母舞|ははまい}さん', text: '準備中' },
    { id: 'rival', name: '{丸尾井|まるおい}さん', text: '準備中' },
    { id: 'kenta', name: 'ケンタロウ', text: '準備中' },
    { id: 'dog', name: 'ヤマタノオロチワワ', text: '準備中', boss: true },
  ];

  const CUTS = { rider: 'cut', pusher: 'aiki', owl: 'owl', rat: 'rat', man: 'man', skater: 'gun', cat: 'cat', girl: 'girl', rival: 'rival', kenta: 'kenta' }; // 「カットインを見る」で流すもの（index.html の ORDER の名前）。ないキャラには、ボタンを出さない

  const CSS = `
  #zukan { position: fixed; inset: 0; display: none; box-sizing: border-box; padding: 20px 24px; gap: 16px 24px; grid-template: "head back" auto "head card" auto "view card" minmax(0, 1fr) "list list" auto / minmax(0, 1fr) min(400px, 36vw); color: #2b2a30; cursor: grab; }
  .zukan #zukan { display: grid; } .zukan #title, .demo #zukan { display: none; } #zukan .play { margin: 0 18px 12px; padding: 12px 4px; background: #ffd23a; } #zukan .play[hidden] { display: none; } #zukan.drag { cursor: grabbing; }
  #zukan .head { grid-area: head; display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px 18px; } #zukan .tabs { display: flex; gap: 8px; } #zukan .tabs button { min-width: 92px; padding: 10px 18px; } #zukan .tabs button[aria-selected=true] { background: #1c3a30; border-color: #1c3a30; color: #fdfdf8; } #zukan li[hidden] { display: none; } #zukan nav button:disabled { opacity: .35; cursor: default; background: #fff; }
  #zukan h2 { margin: 0; padding: 6px 26px 18px; background: #fdfdf8; border: 6px solid #1c3a30; box-shadow: inset 0 -10px 0 #b23a26; font: 900 30px/1.2 "Yu Gothic UI", "Meiryo", sans-serif; }
  #zukan .view { grid-area: view; display: flex; align-items: flex-end; justify-content: center; } #zukan .view span { padding: 5px 14px; border-radius: 8px; background: rgba(253, 253, 248, .85); font-weight: 700; font-size: 15px; }
  #zukan article { grid-area: card; display: flex; flex-direction: column; min-height: 0; background: #fdfdf8; border: 6px solid #1c3a30; cursor: default; }
  #zukan article header { padding: 20px 24px 16px; border-bottom: 12px solid #b23a26; } #zukan .no { font-weight: 800; font-size: 16px; color: #55515c; } #zukan h3 { margin: 2px 0 0; font: 900 clamp(24px, 2.9vw, 36px)/1.8 "Yu Gothic UI", "Meiryo", sans-serif; overflow-wrap: anywhere; } #zukan rt { font: 700 .4em/1.2 "Yu Gothic UI", "Meiryo", sans-serif; letter-spacing: .04em; }
  #zukan p { flex: 1; margin: 0; padding: 20px 24px; overflow: auto; font-size: 18px; line-height: 1.8; white-space: pre-line; }
  #zukan nav { display: flex; gap: 10px; padding: 0 18px 18px; } #zukan nav button { flex: 1; padding: 10px 4px; white-space: nowrap; }
  #zukan button { font: 800 18px "Yu Gothic UI", "Meiryo", sans-serif; color: #33202a; background: #fff; border: 3px solid #33202a; border-radius: 10px; cursor: pointer; } #zukan button:hover { background: #ffe08a; } #zukan button:focus-visible { outline: 4px solid #1b4fb4; outline-offset: 2px; }
  #zukan .back { grid-area: back; justify-self: end; padding: 7px 18px; font-size: 16px; } /* 前へ・次へと押し間違えないよう、右上に離して置く */
  #zukan ul { grid-area: list; display: flex; justify-content: center; gap: 10px; margin: 0; padding: 0; list-style: none; } #zukan li { flex: 0 0 min(104px, calc((100% - 10px * (var(--n) - 1)) / var(--n))); min-width: 0; } #zukan li button { display: block; width: 100%; padding: 0; overflow: hidden; aspect-ratio: 1; } #zukan li canvas { display: block; width: 100%; height: 100%; cursor: pointer; }
  #zukan li button[aria-current=true] { border-color: #b23a26; box-shadow: 0 0 0 4px #ffd23a; }
  @media (max-height: 640px) { #zukan { padding: 14px 24px; row-gap: 10px; } #zukan article header { padding: 8px 20px 4px; border-bottom-width: 8px; } #zukan h3 { margin: 0; font-size: 26px; line-height: 1.65; } #zukan p { padding: 8px 20px; font-size: 16px; line-height: 1.7; } #zukan .play { margin-bottom: 8px; padding: 8px 4px; } #zukan nav { padding-bottom: 12px; } #zukan nav button { padding: 7px 4px; } #zukan .back { padding: 5px 16px; } }`;

  function create(THREE, { scene, cam, ren, sun, stage, duo, cat, sleeper, girl, elements, maru, uma, boss, S, speed, closed, play }) {
    const plain = name => name.replace(/\{(.+?)\|.+?\}/g, '$1'); // ルビなしの名前（読み上げ用）
    const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), beep = (name, g, r = 1) => S.play(name, { g, r, menu: true }), root = duo.root, cart = duo.cart, SEAT = 0.63;
    // 立ち姿：step＝動かし方、keep＝見せる部品、at＝足もと、front＝正面の向き、h・w＝映す高さと幅、face＝一覧の絵で寄る所、near＝その大きさ
    const world = o => o.getWorldPosition(V()), pet = dt => cat.update(dt, { x: 0, z: 0, speed: 0 });
    const SHOW = {
      rider: { keep: [root, cart, duo.rider.group], at: V(0, SEAT, 0.06), front: 0, h: 1.15, w: 1, face: () => world(duo.rider.skull), near: 0.72 },
      pusher: { keep: [root, duo.pusher.group], at: V(), front: Math.PI / 2, h: 1.5, w: 1, aiki: true, face: () => world(duo.pusher.skull), near: 0.72 },
      owl: { keep: [root, duo.owl.group], at: V(1.12, 0, 0.25), front: 0, h: 1.2, w: 1, face: () => world(duo.owl.head), near: 0.72 },
      rat: { keep: [root, duo.rat.group, duo.rat.flood], at: V(-0.72, 0, -0.67), front: Math.PI + 0.4, h: 0.72, w: 0.9, face: () => world(duo.rat.skull), near: 0.62 },
      man: { keep: [duo.man.group], at: V(), front: Math.PI / 2, h: 2.75, w: 2.1, step: dt => duo.man.hurl(dt, 1, 0, 0, { drop: 0, dip: 0.03, cock: 0, go: 0, held: false, wind: 0.2 }), face: () => V(0, 2.12, 0), near: 1.25 },
      skater: { keep: [duo.skater.group], at: V(), front: -2.75, h: 2.1, w: 1.9, step: dt => duo.skater.ride(dt, 0, 0, -1), face: () => world(duo.skater.skull), near: 0.85 },
      cat: { keep: [cat.group], at: V(), front: 0, h: 3.45, w: 2.5, step: pet, face: () => world(cat.head).lerp(world(sleeper.head), 0.5), near: 1.75 },
      girl: { get keep() { return opened.girl ? [girl.group, elements.group] : [girl.group]; } /* シルエットのときは、まわりの炎や光は出さない */, at: V(), front: 0, h: 1.95, w: 1.5, step: dt => { girl.update(dt, { speed: 0, pose: true }); elements.update(dt, { speed: 0 }); }, face: () => world(girl.head), near: 0.72 },
      rival: { keep: [maru.group], at: V(), front: 0, get h() { return opened.rival ? 2.55 : 1.8; }, get w() { return opened.rival ? 3.3 : 1.5; }, step: dt => maru.update(dt, { z: opened.rival ? 0.3 : 0, speed: 1, act: { wave: opened.rival ? 1 : 0 } }) /* シルエットのときは、ナメクジを出さない */, face: () => world(maru.head), near: 0.72 },
      kenta: { keep: [uma.group], at: V(), front: 0, h: 1.9, w: 1.3, step: dt => uma.update(dt, { speed: 0 }), face: () => world(uma.head), near: 0.62 },
      dog: { keep: [boss.rig], at: V(), front: 0, h: 2.75, w: 3.7, step: dt => boss.exhibit(dt), face: () => world(boss.heads[4].h), near: 0.86 },
    };
    const PARTS = [stage.root, cat.group, girl.group, elements.group, maru.group, uma.group, duo.man.group, duo.man.umbrella, duo.skater.group, boss.rig, ...[...root.children, ...cart.children].filter(o => !o.isLight)]; // 光と、光の入った root は消さない（光の数が変わると、材質が作り直しになって引っかかる）
    // 丸い台：ホームの床と黄色い線
    const stand = new THREE.Group(); stand.visible = false; scene.add(stand);
    [[1, 0xfdfdf8, -0.03], [0.94, 0xffd23a, -0.02], [0.86, 0xb5654a, 0]].forEach(([r, c, y], i) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.1, 64), new THREE.MeshLambertMaterial({ color: c })); m.position.y = y - 0.05; m.receiveShadow = i > 0; stand.add(m); });

    // ───────── 画面 ─────────
    const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
    const el = document.createElement('div'); el.id = 'zukan'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'キャラ図鑑');
    el.innerHTML = '<div class="head"><h2>キャラ図鑑</h2><div class="tabs" role="tablist" aria-label="図鑑の種類"><button role="tab">キャラ</button><button role="tab">ボス</button></div></div><div class="view"><span>ドラッグで回す</span></div><article><header><div class="no"></div><h3></h3></header><p></p><button class="play">カットインを見る</button><nav><button data-go="-1">前へ</button><button data-go="1">次へ</button></nav></article><button class="back">タイトルへ戻る</button><ul></ul>'; document.body.append(el);
    el.style.setProperty('--n', LIST.filter(c => !c.boss).length); /* 一覧の絵の大きさは、どちらのタブでも同じ */ const q = s => el.querySelector(s), view = q('.view'), thumbs = LIST.map((c, i) => { const li = document.createElement('li'), b = document.createElement('button'), cv = document.createElement('canvas'); cv.width = cv.height = 208; b.setAttribute('aria-label', plain(c.name)); b.append(cv); li.append(b); q('ul').append(li); b.addEventListener('click', () => { beep('knock', 0.6, 1.2); pick(i); }); return { b, cv }; });

    let on = false, away = false, now = 0, was = null, drawn = false, yaw = 0, tilt = 0, held = null, touched = false, t = 0;
    const bg = new THREE.Color(0xf4dcae), at = V(), eye = V();
    const step = (s, dt) => { // そのキャラだけを動かして、ほかを隠す
      if (s.step) s.step(dt); else { duo.speed = 0; duo.aiki.on = !!s.aiki; if (s.aiki) { duo.aiki.at.set(0, 0, 0); duo.aiki.side = 1; duo.aiki.guard = duo.aiki.flow = 0; } duo.update(dt); }
      PARTS.forEach(o => { o.visible = s.keep.includes(o); });
    };
    const aim = (s, mid, dir, up, dist) => { cam.position.set(mid.x + Math.sin(dir) * Math.cos(up) * dist, mid.y + Math.sin(up) * dist, mid.z + Math.cos(dir) * Math.cos(up) * dist); cam.lookAt(mid); sun.position.copy(eye.set(Math.sin(dir + 0.65) * 6, 7, Math.cos(dir + 0.65) * 6)); };
    const place = s => { stand.visible = true; stand.position.copy(s.at); const r = Math.max(s.w * 0.52, 0.55); stand.scale.set(r, 1, r); };
    const TAN = Math.tan(15 * Math.PI / 180), HIDE = '？？？', opened = {}; LIST.forEach(({ id }) => { try { opened[id] = !!localStorage.getItem('kago-met-' + id); } catch (e) {} }); const locked = c => !opened[c.id];
    const INK = new THREE.Color(0x3a2430), shoot = (c, s) => { // 隠すときは、台だけ描いてから、その上にシルエットを重ねる。真っ黒な霧で包むので、髪や毛並みの形もそのまま出る
      if (!locked(c)) { ren.render(scene, cam); return; }
      const body = s.keep.filter(o => o !== root), back = scene.background, fog = scene.fog, old = { near: fog.near, far: fog.far, c: fog.color.clone() }, lines = new Map();
      body.forEach(o => { o.visible = false; }); ren.render(scene, cam); body.forEach(o => { o.visible = true; o.traverse(m => { const u = m.material && m.material.uniforms; if (u && u.c && u.c.value.isColor && !lines.has(u.c)) { lines.set(u.c, u.c.value.clone()); u.c.value.copy(INK); } }); });
      stand.visible = false; scene.background = null; fog.near = 0; fog.far = 1e-4; fog.color.copy(INK); ren.autoClear = false; ren.render(scene, cam);
      ren.autoClear = true; fog.near = old.near; fog.far = old.far; fog.color.copy(old.c); lines.forEach((v, u) => u.value.copy(v)); scene.background = back; stand.visible = true;
    };
    const paint = () => { // 一覧の顔写真：1人ずつ描いて、まん中を切り取る
      cam.clearViewOffset(); cam.fov = 30; cam.updateProjectionMatrix(); const cv = ren.domElement;
      LIST.forEach((c, i) => { const s = SHOW[c.id]; for (let k = 0; k < 12; k++) step(s, 0.05); place(s); scene.updateMatrixWorld(true); const wide = Math.max(1, 1 / cam.aspect); if (locked(c)) aim(s, s.mid || V(s.at.x, s.at.y + s.h * 0.5, s.at.z), s.front, 0.04, Math.max(s.w, s.h) * 1.15 * wide / (2 * TAN) + s.w * 0.25); else aim(s, s.face(), s.front + 0.18, 0.04, s.near * 1.12 * wide / (2 * TAN)); shoot(c, s); thumbs[i].b.setAttribute('aria-label', locked(c) ? HIDE : plain(c.name)); const n = Math.min(cv.width, cv.height); thumbs[i].cv.getContext('2d').drawImage(cv, (cv.width - n) / 2, (cv.height - n) / 2, n, n, 0, 0, 208, 208); });
    };
    const same = () => LIST.map((_, i) => i).filter(i => !LIST[i].boss === !LIST[now].boss), last = [0, LIST.findIndex(c => c.boss)], tabs = [...el.querySelectorAll('.tabs button')], move = d => { const ids = same(); if (ids.length < 2) return; beep('knock', 0.6, 1.2); pick(ids[(ids.indexOf(now) + d + ids.length) % ids.length]); }; // 前へ・次へは、同じタブの中だけで回る。last：タブごとの、最後に見ていたキャラ
    const pick = i => { now = (i + LIST.length) % LIST.length; const c = LIST[now], s = SHOW[c.id]; yaw = tilt = t = 0; touched = false; held = null; if (duo.rat.pos) duo.rat.vel.set(0, 0, 0); for (let k = 0; k < 12; k++) step(s, 0.05); place(s);
      const ids = same(), tab = LIST[now].boss ? 1 : 0; last[tab] = now; tabs.forEach((b, k) => { b.setAttribute('aria-selected', k === tab); b.tabIndex = k === tab ? 0 : -1; }); thumbs.forEach(({ b }, k) => { b.parentNode.hidden = !ids.includes(k); }); el.querySelectorAll('nav [data-go="-1"], nav [data-go="1"]').forEach(b => { b.disabled = ids.length < 2; });
      q('.no').textContent = `No.${ids.indexOf(now) + 1}`; q('h3').innerHTML = locked(c) ? HIDE : c.name.replace(/\{(.+?)\|(.+?)\}/g, '<ruby>$1<rt>$2</rt></ruby>'); q('p').textContent = locked(c) ? HIDE : c.text; q('p').scrollTop = 0; q('.play').hidden = locked(c) || !CUTS[c.id]; thumbs.forEach(({ b }, k) => b.setAttribute('aria-current', k === now)); };
    const zukan = {
      get on() { return on; }, LIST, pick, meet(...ids) { ids.forEach(id => { if (opened[id]) return; opened[id] = true; try { localStorage.setItem('kago-met-' + id, 1); } catch (e) {} }); }, // 出会った記録を残す
      open() {
        if (on) return; on = true; was = { seen: PARTS.map(o => o.visible), bg: scene.background.clone(), sun: sun.position.clone() }; scene.background.copy(bg); ['cart', 'breath', 'water'].forEach(k => S.loop(k, 0));
        if (!drawn) { drawn = true; paint(); } document.body.classList.add('zukan'); pick(now); thumbs[now].b.focus({ preventScroll: true }); beep('punch', 0.7);
      },
      close() {
        if (!on) return; on = false; boss.exhibit(null); PARTS.forEach((o, i) => { o.visible = was.seen[i]; }); stand.visible = false; scene.background.copy(was.bg); sun.position.copy(was.sun); cam.clearViewOffset(); duo.aiki.on = false; duo.speed = speed; document.body.classList.remove('zukan'); beep('knock', 0.6, 1.3); closed();
      },
      leave() { away = true; boss.exhibit(null); PARTS.forEach((o, i) => { o.visible = was.seen[i]; }); stand.visible = false; scene.background.copy(was.bg); sun.position.copy(was.sun); cam.clearViewOffset(); duo.aiki.on = false; duo.speed = speed; document.body.classList.add('demo'); },
      back() { away = false; scene.background.copy(bg); document.body.classList.remove('demo'); pick(now); q('.play').focus({ preventScroll: true }); },
      frame(dt) {
        t += dt; ['cart', 'breath', 'water'].forEach(k => S.loop(k, 0)); S.loop('station', 0.1); const s = SHOW[LIST[now].id]; step(s, dt);
        const W = innerWidth, H = innerHeight, r = view.getBoundingClientRect(), fw = Math.max(80, r.width), fh = Math.max(80, r.height - 52); // 空いている所のまん中に、ちょうど収める
        cam.fov = 30; cam.setViewOffset(W, H, W / 2 - (r.left + fw / 2), H / 2 - (r.top + fh / 2), W, H);
        if (s.mid) at.copy(s.mid); else at.copy(s.at).setY(s.at.y + s.h * 0.45); if (!touched) yaw = 0.32 * Math.sin(t * 0.6);
        aim(s, at, s.front + yaw, 0.1 + tilt, Math.max(s.h * H / fh, s.w * H / fw) * 1.12 / (2 * TAN) + s.w * 0.25); shoot(LIST[now], s);
      },
    };
    el.addEventListener('pointerdown', e => { e.stopPropagation(); S.start(); if (e.button || e.target.closest('article, ul, .head, .back')) return; held = { x: e.clientX, y: e.clientY, yaw, tilt }; touched = true; el.setPointerCapture(e.pointerId); el.classList.add('drag'); });
    el.addEventListener('pointermove', e => { if (!held) return; yaw = held.yaw - (e.clientX - held.x) * 0.01; tilt = clamp(held.tilt + (e.clientY - held.y) * 0.005, -0.08, 0.9); });
    const drop = () => { held = null; el.classList.remove('drag'); }; el.addEventListener('pointerup', drop); el.addEventListener('pointercancel', drop);
    q('.play').addEventListener('click', () => { beep('punch', 0.7); play(CUTS[LIST[now].id]); });
    el.querySelectorAll('nav button').forEach(b => b.addEventListener('click', () => { move(+b.dataset.go); })); el.querySelector('.back').addEventListener('click', () => zukan.close());
    tabs.forEach((b, k) => b.addEventListener('click', () => { if (k === (LIST[now].boss ? 1 : 0)) return; beep('knock', 0.6, 1.2); pick(last[k]); }));
    addEventListener('keydown', e => { if (!on || away) return; if (e.code === 'Escape') { e.preventDefault(); zukan.close(); } else if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') { e.preventDefault(); const d = e.code === 'ArrowRight' ? 1 : -1, k = tabs.indexOf(document.activeElement); if (k >= 0) { const to = 1 - k; tabs[to].click(); tabs[to].focus({ preventScroll: true }); } else { move(d); thumbs[now].b.focus({ preventScroll: true }); } } });
    return zukan;
  }
  window.KagoZukan = { create };
})();
