// Cena 3D da taberna: um pirata por jogador à volta da mesa, cartas jogadas no centro e a cena da roleta.
// Só mostra o que a página lhe diz (update/react/roulette); as regras e as cartas estão no servidor.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { addRoom } from './taberna.js';
import { createPose } from './postura.js';

const FILES = ['capitao', 'henry', 'anne', 'mako', 'sharky', 'esqueleto'];
export const PIRATE_NAMES = ['Capitão', 'Henry', 'Anne', 'Mako', 'Sharky', 'Esqueleto'];
const TABLE_R = 1.7, SEAT_R = 1.98, EYES_R = 2.15, TABLE_Y = 0.86, HEAD_Y = 1.55;
const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function createScene(canvas, hud, sound) {
  // ---------- Renderizador, câmara e luz ----------
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x120a05);
  scene.fog = new THREE.Fog(0x120a05, 9, 24);

  const camera = new THREE.PerspectiveCamera(55, 1, 0.05, 50);
  const home = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  const look = new THREE.Vector3();
  let busy = false; // durante a roleta a câmara não volta ao sítio
  let portrait = false, focusX = 0; // na vertical a câmara roda para o pirata da vez
  const desired = { pos: new THREE.Vector3(), look: new THREE.Vector3() }; // para onde a câmara vai
  let fp = -1; // pirata de quem está a jogar neste ecrã: vê pelos olhos dele
  // Olhar para os lados (só na horizontal): arrastar o dedo/rato, ou A/D e setas. Volta a olhar de frente quando muda a vista.
  let yaw = 0, drag = null, lastFp = -2, turnKey = 0;
  const KEYS = { a: 1, arrowleft: 1, d: -1, arrowright: -1 };
  addEventListener('keydown', e => { if (KEYS[e.key.toLowerCase()] && e.target.tagName !== 'INPUT') { turnKey = KEYS[e.key.toLowerCase()]; e.preventDefault(); } });
  addEventListener('keyup', e => { if (KEYS[e.key.toLowerCase()] === turnKey) turnKey = 0; });
  addEventListener('blur', () => { turnKey = 0; });
  const clampYaw = y => Math.max(-1.3, Math.min(1.3, y));
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => {
    if (!drag) return;
    yaw = clampYaw(yaw + (e.clientX - drag.x) * 0.003);
    drag = { x: e.clientX, y: e.clientY };
  });
  for (const ev of ['pointerup', 'pointercancel']) canvas.addEventListener(ev, () => { drag = null; });
  const UP = new THREE.Vector3(0, 1, 0), aim = new THREE.Vector3();
  let won = -1; // vencedor: a câmara fica nele a festejar

  // Pequenos movimentos (cartas a voar, fumo): fn recebe 0→1 ao longo de ms, a começar daqui a delay.
  const tweens = new Set();
  const tween = (ms, delay, fn, done) => tweens.add({ t0: performance.now() + delay, ms, fn, done });
  function runTweens() {
    for (const tw of tweens) {
      const k = Math.max(0, Math.min(1, (performance.now() - tw.t0) / tw.ms));
      tw.fn(k);
      if (k === 1) { tweens.delete(tw); if (tw.done) tw.done(); }
    }
  }

  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    portrait = w < h;
    camera.fov = portrait ? 74 : 48; // telemóvel na vertical precisa de mais ângulo
    // vista de quem espera: de cima, a ver a mesa e os piratas todos
    home.pos.set(0, portrait ? 6.4 : 5.0, portrait ? 3.6 : 4.4);
    home.look.set(0, portrait ? 0.3 : 0.5, portrait ? -0.2 : 0);
    camera.updateProjectionMatrix();
    if (!busy) { computeView(); camera.position.copy(desired.pos); look.copy(desired.look); }
  }

  // Na tua vez: 1.ª pessoa, dos olhos do teu pirata (o corpo esconde-se). À espera: a mesa toda.
  function computeView() {
    const me = pirates[fp] && !pirates[fp].dead ? pirates[fp] : null;
    if (fp !== lastFp) { yaw = 0; lastFp = fp; }
    for (const p of pirates) p.body.visible = p.fan.visible = p !== me;
    if (me) {
      const toC = new THREE.Vector3(-me.holder.position.x, 0, -me.holder.position.z).normalize();
      desired.pos.copy(me.holder.position).addScaledVector(toC, SEAT_R - EYES_R).setY(1.62);
      desired.look.set(0, TABLE_Y, 0).addScaledVector(toC, 0.5);
    } else if (pirates[won]) {
      const at = pirates[won].holder.position;
      desired.pos.copy(at).multiplyScalar(-0.15).setY(2.1);
      desired.look.copy(at).setY(1.25);
    } else {
      const fx = portrait ? focusX : 0;
      desired.pos.copy(home.pos).setX(fx * 0.45);
      desired.look.copy(home.look).setX(fx * 0.8);
    }
  }
  addEventListener('resize', resize);

  scene.add(new THREE.HemisphereLight(0x9a7a5a, 0x2a1a10, 1.6));
  const lamp = new THREE.PointLight(0xffaa55, 26, 0, 2);
  lamp.position.set(0, 2.8, 0);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(1024, 1024);
  lamp.shadow.bias = -0.002;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.07), new THREE.MeshBasicMaterial({ color: 0xffd08a }));
  bulb.position.copy(lamp.position);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.22, 16, 1, true), new THREE.MeshStandardMaterial({ color: 0x3a2412, side: THREE.DoubleSide }));
  shade.position.set(0, 2.92, 0);
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.4), new THREE.MeshBasicMaterial({ color: 0x111111 }));
  cord.position.set(0, 3.7, 0);
  const flashLight = new THREE.PointLight(0xfff2cc, 0, 0, 2);
  // foco em quem tem a vez
  const spot = new THREE.SpotLight(0xffd9a0, 0, 0, 0.32, 0.7, 2);
  const spotAt = new THREE.Vector3();
  let spotOn = false;
  spot.position.set(0, 4.5, 0);
  scene.add(lamp, bulb, shade, cord, flashLight, spot, spot.target);

  // ---------- Mesa (formas simples; a sala está em taberna.js) ----------
  const wood = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 });
  const top = new THREE.Mesh(new THREE.CylinderGeometry(TABLE_R, TABLE_R, 0.09, 48), wood(0x6b3f1d));
  top.position.y = TABLE_Y;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(TABLE_R, 0.05, 8, 48), wood(0x4a2a12));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = TABLE_Y;
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.45, 0.82, 16), wood(0x4a2a12));
  leg.position.y = 0.41;
  for (const m of [top, rim, leg]) { m.castShadow = true; m.receiveShadow = true; }
  scene.add(top, rim, leg);

  // Monte de cartas jogadas, ao centro (só costas: ninguém vê o que são)
  const pileGroup = new THREE.Group();
  scene.add(pileGroup);
  const backMat = new THREE.MeshStandardMaterial({ color: 0x6e1d17, roughness: 0.6 });
  const cardGeo = new THREE.BoxGeometry(0.16, 0.004, 0.23);
  // Voo em arco de a para b, a rodar.
  function fly(mesh, a, b, ms, delay, spin, done) {
    const ry = mesh.rotation.y;
    mesh.position.copy(a);
    tween(ms, delay, k => {
      const e = 1 - (1 - k) ** 2;
      mesh.position.lerpVectors(a, b, e);
      mesh.position.y += Math.sin(k * Math.PI) * 0.35;
      mesh.rotation.y = ry + (1 - e) * spin;
    }, done);
  }
  const handPos = (p, r, y) => p.holder.position.clone().setLength(r).setY(y);

  // from = quem jogou as cartas novas (voam da mão dele)
  function setPile(n, from = -1) {
    n = Math.min(n, 18);
    while (pileGroup.children.length > n) pileGroup.remove(pileGroup.children.at(-1));
    let j = 0;
    while (pileGroup.children.length < n) {
      const k = pileGroup.children.length;
      const c = new THREE.Mesh(cardGeo, backMat);
      c.position.set((Math.random() - 0.5) * 0.25, TABLE_Y + 0.05 + k * 0.005, (Math.random() - 0.5) * 0.25 - 0.1);
      c.rotation.y = Math.random() * Math.PI;
      c.castShadow = true;
      pileGroup.add(c);
      if (pirates[from]) fly(c, handPos(pirates[from], 1.25, 1.05), c.position.clone(), 450, 380 + 80 * j++, 9); // espera que a mão chegue à mesa
    }
  }

  // Início de ronda: cinco cartas para cada pirata vivo.
  function deal() {
    pirates.filter(p => p.holder.visible && !p.dead).forEach((p, i) => {
      for (let k = 0; k < 5; k++) {
        const c = new THREE.Mesh(cardGeo, backMat);
        scene.add(c);
        fly(c, new THREE.Vector3(0, TABLE_Y + 0.08, 0), handPos(p, 1.55, TABLE_Y + 0.06), 400, k * 120 + i * 25, 7, () => scene.remove(c));
      }
    });
  }

  // ---------- Modelos ----------
  const loader = new GLTFLoader();
  const load = name => loader.loadAsync(`/modelos/${name}.glb`);

  // Os modelos vêm em escalas diferentes: cada um fica com a altura pedida e assente no chão.
  function fit(obj, height) {
    const box = new THREE.Box3().setFromObject(obj);
    obj.scale.multiplyScalar(height / (box.max.y - box.min.y));
    obj.position.y -= new THREE.Box3().setFromObject(obj).min.y;
    obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return obj;
  }

  function propHolder(gltf, height) {
    const holder = new THREE.Group();
    holder.add(fit(gltf.scene, height));
    return holder;
  }
  function placeProp(gltf, height, x, y, z, ry = 0) {
    const holder = propHolder(gltf, height);
    holder.position.set(x, y, z);
    holder.rotation.y = ry;
    scene.add(holder);
  }

  const gun = new THREE.Group(); // aponta para +z (para usar lookAt)
  gun.visible = false;
  scene.add(gun);

  const [models, props] = await Promise.all([
    Promise.all(FILES.map(load)),
    Promise.all(['garrafa', 'moedas', 'caveira', 'barril', 'bau', 'revolver'].map(load)),
  ]);
  const [garrafa, moedas, caveira, barril, bau, revolver] = props;
  placeProp(garrafa, 0.32, 0.55, TABLE_Y + 0.045, 0.45, 0.3);
  placeProp(moedas, 0.1, -0.6, TABLE_Y + 0.045, 0.5);
  placeProp(caveira, 0.22, 0.8, TABLE_Y + 0.045, -0.45, -0.6);
  const animateRoom = addRoom(scene, { barril: propHolder(barril, 1.0), bau: propHolder(bau, 0.6) });
  {
    const o = revolver.scene;
    const size = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
    o.scale.multiplyScalar(0.42 / Math.max(size.x, size.y, size.z));
    o.rotation.y = -Math.PI / 2; // o cano do modelo está em +x; passa a +z
    gun.add(o);
  }

  // ---------- Piratas ----------
  const pirates = [];

  function makePirate(k) {
    const g = models[k];
    const body = fit(g.scene, 1.75);
    const holder = new THREE.Group();
    holder.add(body);
    scene.add(holder);
    const mixer = new THREE.AnimationMixer(body);
    const clips = {};
    for (const c of g.animations) {
      const m = c.name.match(/\|(Death|Idle)\|/);
      if (m) clips[m[1]] = mixer.clipAction(c);
    }
    const label = document.createElement('div');
    label.className = 'etiqueta';
    hud.append(label);
    clips.Idle.play();
    mixer.update(0); // pose de repouso, de onde parte a postura sentada
    const pose = createPose(body, holder);
    if (FILES[k] === 'esqueleto') { // o modelo vem sem crânio: leva o que já há na mesa
      const skull = propHolder({ scene: caveira.scene.clone() }, 0.46), neck = body.getObjectByName('Head');
      neck.getWorldPosition(skull.position);
      skull.position.y -= 0.02;
      scene.add(skull);
      neck.attach(skull);
    }
    mixer.stopAllAction();

    const stool = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.07, 16), wood(0x5a3519));
    seat.position.y = pose.seatY;
    stool.add(seat);
    for (let j = 0; j < 4; j++) {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, pose.seatY, 6), wood(0x3a2110));
      const a = Math.PI / 4 + j * Math.PI / 2;
      l.position.set(Math.cos(a) * 0.15, pose.seatY / 2, Math.sin(a) * 0.15);
      stool.add(l);
    }
    stool.traverse(o => { o.castShadow = o.receiveShadow = true; });
    const fan = new THREE.Group(); // as cartas que tem na mão, de costas para os outros
    fan.position.set(0.13, 1.0, 0.36);
    fan.rotation.x = 1.25;
    holder.add(stool, fan);
    const p = { k, holder, body, mixer, clips, pose, stool, fan, dead: false, label, hold: null, glance: null, glanceAt: 0 };
    stoolUp(p);
    return p;
  }

  function stoolUp(p) {
    p.stool.rotation.x = 0;
    p.stool.position.set(0, 0, -0.16);
  }

  function setFan(p, n) {
    while (p.fan.children.length > n) p.fan.remove(p.fan.children.at(-1));
    while (p.fan.children.length < n) p.fan.add(new THREE.Mesh(cardGeo, backMat));
    p.fan.children.forEach((c, j) => {
      const a = (j - (n - 1) / 2) * 0.24;
      c.position.set(Math.sin(a) * 0.16, j * 0.005, -Math.cos(a) * 0.16);
      c.rotation.y = -a;
    });
  }

  // Lugares à volta da mesa toda, igualmente espaçados, pela ordem do jogo.
  function setPlayers(n) {
    while (pirates.length < n) pirates.push(makePirate(pirates.length));
    const step = 360 / n;
    pirates.forEach((p, k) => {
      const on = k < n;
      p.holder.visible = on;
      p.label.hidden = !on;
      if (!on) return;
      const a = THREE.MathUtils.degToRad(90 + k * step);
      p.holder.position.set(Math.cos(a) * SEAT_R, 0, Math.sin(a) * SEAT_R);
      p.holder.lookAt(0, 0, 0);
    });
  }

  // Cai do banco para trás. now = já deitado (quem entra a meio ou refresca a página não vê a queda outra vez)
  function die(p, now = false) {
    p.dead = true;
    p.hold = null;
    setFan(p, 0);
    const a = p.clips.Death, ms = a.getClip().duration * 1000;
    a.reset();
    a.setLoop(THREE.LoopOnce);
    a.clampWhenFinished = true;
    a.play();
    if (now) a.time = ms / 1000;
    tween(now ? 1 : 550, 0, e => {
      if (!p.dead) return;
      p.body.position.set(0, p.pose.floorY + p.pose.lift * (1 - e * e), -0.55 * e);
      p.stool.rotation.x = -Math.PI / 2 * e;
      p.stool.position.set(0.5 * e, 0.22 * e, -0.16 - 0.2 * e);
    });
    return ms;
  }

  function revive(p) {
    p.dead = false;
    p.mixer.stopAllAction();
    stoolUp(p);
  }

  // play = joga cartas, slam = bate na mesa, Yes / No = com a cabeça
  function react(k, name) {
    const p = pirates[k];
    if (p && !p.dead) p.pose.gesture(name);
  }

  // Para onde olham: attention = pirata (ou ponto) que interessa agora; de vez em quando espreitam outro lado.
  let attention = null;
  const headOf = p => p.holder.position.clone().setY(p.dead ? 0.4 : HEAD_Y);
  const ownCards = p => p.holder.localToWorld(new THREE.Vector3(0.1, 1.0, 0.55));
  function lookTarget(p, t) {
    if (p.hold) return camera.position;
    if (won === p.k) return camera.position;
    if (attention && attention.isVector3) return attention;
    if (t > p.glanceAt) {
      const others = pirates.filter(o => o !== p && o.holder.visible && !o.dead);
      p.glance = Math.random() < 0.3 && others.length ? others[Math.floor(Math.random() * others.length)] : null;
      p.glanceAt = t + (p.glance ? 0.8 + Math.random() : 2 + Math.random() * 4);
    }
    const o = busy ? pirates[attention] : p.glance || pirates[attention];
    return o && o !== p ? headOf(o) : ownCards(p);
  }

  // ---------- Estado vindo do jogo ----------
  // players: [{ name, alive, cards, shots, online }], turn, pile, me (−1 = ninguém), winner
  // from = quem fez a última jogada; fp = quem joga neste ecrã, se for a vez dele (−1 = vista da mesa toda)
  function update({ players, turn, pile, from, me, winner, fp: firstPerson = -1 }) {
    setPlayers(players.length);
    fp = firstPerson;
    focusX = winner == null && pirates[turn] ? pirates[turn].holder.position.x : 0;
    setPile(pile, from);
    if ((winner ?? -1) !== won) {
      won = winner ?? -1;
    }
    attention = winner ?? turn;
    const lit = pirates[winner ?? turn];
    spotOn = !!lit && fp < 0;
    if (lit) spotAt.copy(lit.holder.position).setY(1);
    if (!busy) computeView();
    players.forEach((pl, k) => {
      const p = pirates[k];
      if (!pl.alive && !p.dead) die(p, true);
      if (pl.alive && p.dead) revive(p); // jogo novo
      setFan(p, pl.alive && winner == null ? pl.cards : 0);
      p.label.className = ['etiqueta', k === turn && winner == null ? 'turn' : '', pl.alive ? '' : 'dead', k === me ? 'me' : '', pl.online === false ? 'off' : ''].join(' ');
      p.label.replaceChildren(
        Object.assign(document.createElement('b'), { textContent: pl.name + (k === me ? ' (tu)' : '') }),
        Object.assign(document.createElement('span'), {
          textContent: pl.alive ? `🂠 ${pl.cards} · 🔫 ${pl.shots}/6` : '☠ ao fundo do mar',
        }),
        ...(pl.says ? [Object.assign(document.createElement('span'), { className: 'diz', textContent: pl.says })] : []),
      );
    });
  }

  // ---------- Ciclo de desenho ----------
  const clock = new THREE.Clock();
  const v = new THREE.Vector3();
  let shake = 0;
  renderer.setAnimationLoop(() => {
    const dt = clock.getDelta(), t = clock.elapsedTime;
    for (const p of pirates) {
      if (!p.holder.visible) continue;
      if (p.dead) p.mixer.update(dt);
      else if (p.body.visible) p.pose.update(t, dt, { lookAt: lookTarget(p, t), hold: p.hold, cheer: won === p.k });
    }
    lamp.intensity = 26 + Math.sin(t * 7) * 1.4 + Math.sin(t * 17.3) * 0.9; // candeeiro a tremeluzir
    animateRoom(t);
    runTweens();
    spot.target.position.lerp(spotAt, 1 - Math.exp(-6 * dt));
    spot.intensity += ((spotOn ? 70 : 0) - spot.intensity) * (1 - Math.exp(-6 * dt));
    if (!busy) { // desliza suavemente para a vista pedida, à mesma velocidade em ecrãs de 60 ou 120 Hz
      camera.position.lerp(desired.pos, 1 - Math.exp(-3.7 * dt));
      if (turnKey) yaw = clampYaw(yaw + turnKey * 1.6 * dt);
      aim.copy(desired.look).sub(desired.pos).applyAxisAngle(UP, yaw).add(desired.pos); // para onde estás a olhar
      look.lerp(aim, 1 - Math.exp(-9.8 * dt));
    }
    camera.lookAt(look);
    if (shake > 0) {
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake;
      shake = shake < 0.002 ? 0 : shake * 0.9;
    }
    renderer.render(scene, camera);
    // etiquetas por cima de cada pirata
    const w = canvas.clientWidth, h = canvas.clientHeight;
    for (const p of pirates) {
      if (!p.holder.visible) continue;
      v.copy(p.holder.position).setY(p.dead ? 0.9 : 2.05).project(camera);
      const x = Math.min(w - 58, Math.max(58, (v.x + 1) / 2 * w)); // quem está fora do ecrã fica encostado à borda
      const y = Math.min(h * 0.6, Math.max(150, (1 - v.y) / 2 * h)); // nunca por cima do cabeçalho nem das cartas
      p.label.style.transform = `translate(-50%, -100%) translate(${x}px, ${y}px)`;
      p.label.style.visibility = v.z < 1 && !busy && p.body.visible ? 'visible' : 'hidden';
    }
  });

  // Conta pelo relógio (setTimeout), não pelos frames: com o separador escondido ou o ecrã bloqueado
  // o browser pára os frames, e a roleta tem de acabar na mesma.
  function moveCamera(pos, target, ms = 900) {
    const p0 = camera.position.clone(), l0 = look.clone(), t0 = performance.now();
    let over = false;
    (function step() {
      if (over) return;
      const k = Math.min(1, (performance.now() - t0) / ms);
      const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      camera.position.lerpVectors(p0, pos, e);
      look.lerpVectors(l0, target, e);
      requestAnimationFrame(step);
    })();
    return sleep(ms).then(() => { over = true; camera.position.copy(pos); look.copy(target); });
  }

  // ---------- A cena da roleta ----------
  const fala = Object.assign(document.createElement('p'), { className: 'fala' });
  const drum = document.createElement('div');
  drum.className = 'cyl';
  for (let k = 0; k < 6; k++) {
    const ch = document.createElement('span');
    ch.className = 'ch';
    ch.style.setProperty('--k', k);
    drum.append(ch);
  }
  const roul = Object.assign(document.createElement('div'), { className: 'roleta3d', hidden: true });
  const flash = Object.assign(document.createElement('div'), { className: 'flash' });
  roul.append(fala, drum);
  hud.append(roul, flash);

  const smokeTex = (() => {
    const c = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
    const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(220,210,195,.8)');
    g.addColorStop(1, 'rgba(220,210,195,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  function smoke(at) {
    for (let k = 0; k < 10; k++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false }));
      const to = at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.9, 0.3 + Math.random() * 0.7, (Math.random() - 0.5) * 0.9));
      scene.add(s);
      tween(1600 + Math.random() * 900, 0, e => {
        s.position.lerpVectors(at, to, 1 - (1 - e) ** 2);
        s.scale.setScalar(0.1 + e * 0.8);
        s.material.opacity = 0.7 * (1 - e);
      }, () => { scene.remove(s); s.material.dispose(); });
    }
  }

  // k = quem perdeu; shots = gatilhos já com este (vem do servidor); died = se saiu a bala.
  async function roulette(k, name, shots, died) {
    const p = pirates[k];
    busy = true;
    spotAt.copy(p.holder.position).setY(1);
    spotOn = true;
    attention = k;
    p.fan.visible = false; // pousa as cartas (computeView volta a mostrá-las)
    p.body.visible = true; // se for o teu pirata, aparece para a roleta
    roul.hidden = false;
    const head = p.holder.position.clone().setY(HEAD_Y);
    const toCenter = new THREE.Vector3(-head.x, 0, -head.z).normalize();
    const side = new THREE.Vector3(-toCenter.z, 0, toCenter.x); // lado da mão direita do pirata
    const camPos = head.clone().addScaledVector(toCenter, 2.5).setY(1.95);

    fala.textContent = `${name} pega no revólver… (risco: 1 em ${7 - shots})`;
    await moveCamera(camPos, head.clone().setY(1.35), 1000);

    gun.position.copy(head).addScaledVector(side, 0.5).addScaledVector(toCenter, 0.08).setY(1.43);
    gun.lookAt(head);
    p.hold = gun.position.clone().addScaledVector(side, 0.04).setY(1.25); // os dedos chegam à coronha
    gun.visible = true;
    drum.classList.add('spin');
    sound('spin');
    const push = moveCamera(head.clone().addScaledVector(toCenter, 1.7).setY(1.75), head.clone().setY(1.45), 2500); // aperta o plano
    let still = false;
    (function tremble() {
      if (still) return;
      gun.position.y = 1.43 + Math.sin(performance.now() / 40) * 0.004; // a mão treme
      requestAnimationFrame(tremble);
    })();
    await sleep(1800);
    fala.textContent = '…';
    await push;
    still = true;

    drum.classList.remove('spin');
    if (died) {
      flash.classList.add('on');
      flashLight.position.copy(gun.position);
      flashLight.intensity = 40;
      shake = 0.08;
      sound('bang');
      smoke(gun.position.clone());
      fala.textContent = `💥 BANG! ${name} foi ao fundo do mar.`;
      await sleep(60);
      flash.classList.remove('on');
      flashLight.intensity = 0;
      gun.visible = false;
      const fall = die(p);
      moveCamera(camPos, head.clone().setY(0.6), fall); // a câmara segue a queda
      await sleep(fall + 900);
    } else {
      fala.textContent = `Clique… ${name} safou-se! (${shots}/6)`;
      sound('click');
      gun.visible = false;
      p.hold = null;
      react(k, 'Yes');
      await sleep(1800);
    }

    roul.hidden = true;
    busy = false;
    computeView(); // volta a deslizar para a vista certa
  }

  // ---------- Desafio: as cartas viram-se em cima da mesa ----------
  // Face da carta desenhada num canvas; a moldura já diz se a carta estava certa (só se vê depois de virar).
  function faceTexture({ label, icon, ok, dark }) {
    const c = Object.assign(document.createElement('canvas'), { width: 128, height: 184 });
    const x = c.getContext('2d');
    x.fillStyle = dark ? '#1c1c1c' : '#f5ead2';
    x.fillRect(0, 0, 128, 184);
    x.lineWidth = 10;
    x.strokeStyle = ok ? '#3fae3a' : '#d33a2c';
    x.strokeRect(5, 5, 118, 174);
    x.fillStyle = dark ? '#f1f1f1' : '#2a1a0c';
    x.textAlign = 'center';
    x.font = '72px serif';
    x.fillText(icon, 64, 100);
    x.font = 'bold 20px sans-serif';
    x.fillText(label, 64, 150);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  const bigCardGeo = new THREE.BoxGeometry(0.32, 0.01, 0.46);
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0xeadbb8 });

  // cards = [{ label, icon, ok, dark }]; shout = quem gritou MENTIROSO; verdict = mentiu ou não (texto)
  async function reveal(cards, shout, verdict, lied, caller, accused) {
    busy = true;
    attention = new THREE.Vector3(0, TABLE_Y, -0.1);
    roul.hidden = false;
    drum.hidden = true;
    fala.textContent = shout;
    setPile(Math.max(0, pileGroup.children.length - cards.length)); // as desafiadas saem do monte
    const row = cards.map((cd, k) => {
      const front = new THREE.MeshBasicMaterial({ map: faceTexture(cd) }); // sem luz: o verde/vermelho não fica laranja do candeeiro
      const m = new THREE.Mesh(bigCardGeo, [edgeMat, edgeMat, front, backMat, edgeMat, edgeMat]);
      m.position.set((k - (cards.length - 1) / 2) * 0.42, TABLE_Y + 0.12, -0.1); // atrás da garrafa, para não ficar tapada
      m.rotation.z = Math.PI; // virada para baixo
      m.castShadow = true;
      scene.add(m);
      const to = m.position.clone(), centre = new THREE.Vector3(0, TABLE_Y + 0.08, -0.1);
      tween(500, 0, e => m.position.lerpVectors(centre, to, e));
      return m;
    });
    await moveCamera(new THREE.Vector3(0, 2.3, 1.75), new THREE.Vector3(0, TABLE_Y, -0.2), 800);
    for (const m of row) { // vira uma a uma, pelo relógio (como a roleta)
      const t0 = performance.now();
      let over = false;
      sound('flip');
      (function flip() {
        if (over) return;
        const k = Math.min(1, (performance.now() - t0) / 450);
        m.rotation.z = Math.PI * (1 - k);
        m.position.y = TABLE_Y + 0.12 + Math.sin(k * Math.PI) * 0.18;
        requestAnimationFrame(flip);
      })();
      await sleep(450);
      over = true;
      m.rotation.z = 0;
      m.position.y = TABLE_Y + 0.12;
      await sleep(250);
    }
    fala.textContent = verdict;
    sound(lied ? 'lie' : 'truth');
    attention = lied ? accused : caller;
    react(lied ? caller : accused, 'Yes');
    react(lied ? accused : caller, 'No');
    await sleep(1600);
    for (const m of row) { scene.remove(m); m.material[2].map.dispose(); m.material[2].dispose(); }
    drum.hidden = false;
    roul.hidden = true;
  }

  resize();
  camera.position.copy(desired.pos);
  look.copy(desired.look);
  // Desafio: todos passam a ver a mesa toda até ao fim da roleta.
  function beginChallenge(caller) {
    busy = true;
    attention = caller;
    spotOn = false;
    for (const p of pirates) p.body.visible = p.fan.visible = true;
    const fx = portrait ? focusX : 0;
    moveCamera(home.pos.clone().setX(fx * 0.45), home.look.clone().setX(fx * 0.8), 700);
  }
  return { update, react, deal, roulette, beginChallenge, reveal };
}
