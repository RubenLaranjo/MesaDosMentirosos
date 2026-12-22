// A sala à volta da mesa: quatro paredes (bar, janela, porta e bandeira, lareira), feitas de formas simples e texturas desenhadas.
// Nada aqui faz sombra nem depende do jogo. addRoom devolve a função que anima o fogo, as velas e o pó.
import * as THREE from 'three';

const R = 5.5, H = 7; // meia largura e altura da sala

function canvasTex(w, h, draw) {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const planks = (base, rx, ry) => {
  const t = canvasTex(256, 256, (x, w, h) => {
    for (let k = 0; k < 4; k++) {
      x.fillStyle = `hsl(${base[0]} ${base[1]}% ${base[2] + (k * 7) % 5 - 2}%)`;
      x.fillRect(k * 64, 0, 64, h);
      for (let j = 0; j < 14; j++) { // veios
        x.fillStyle = `rgba(0,0,0,${0.05 + Math.random() * 0.12})`;
        x.fillRect(k * 64 + Math.random() * 60, Math.random() * h, 1 + Math.random() * 2, 40 + Math.random() * 160);
      }
      x.fillStyle = 'rgba(0,0,0,.65)';
      x.fillRect(k * 64, 0, 3, h);
      x.fillRect(k * 64, (k * 97) % 256, 64, 3);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 4;
  return t;
};

const glow = canvasTex(64, 64, x => {
  const g = x.createRadialGradient(32, 40, 0, 32, 34, 30);
  g.addColorStop(0, '#fff3c0');
  g.addColorStop(0.35, '#ffb040');
  g.addColorStop(1, 'rgba(255,80,0,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
});

function nightSea(x, w, h) {
  const sky = x.createLinearGradient(0, 0, 0, h * 0.65);
  sky.addColorStop(0, '#0b1740');
  sky.addColorStop(1, '#4a6fa8');
  x.fillStyle = sky;
  x.fillRect(0, 0, w, h);
  x.fillStyle = '#fff';
  for (let k = 0; k < 50; k++) x.fillRect(Math.random() * w, Math.random() * h * 0.5, 1.5, 1.5);
  x.fillStyle = '#fdf6d8';
  x.beginPath(); x.arc(w * 0.68, h * 0.24, 24, 0, 7); x.fill();
  x.fillStyle = '#12264d';
  x.fillRect(0, h * 0.65, w, h);
  x.fillStyle = 'rgba(253,246,216,.55)'; // luar na água
  for (let k = 0; k < 14; k++) x.fillRect(w * 0.68 - 8 - k * 1.6 + Math.random() * 8, h * 0.67 + k * 6, 16 + k * 3, 2);
  x.fillStyle = '#060a16'; // navio ao longe
  x.beginPath(); x.moveTo(40, h * 0.62); x.lineTo(125, h * 0.62); x.lineTo(112, h * 0.7); x.lineTo(52, h * 0.7); x.fill();
  for (const [mx, top] of [[65, 0.36], [90, 0.3]]) {
    x.fillRect(mx, h * top, 3, h * 0.33);
    x.beginPath(); x.moveTo(mx + 3, h * (top + 0.03)); x.quadraticCurveTo(mx + 32, h * 0.47, mx + 3, h * 0.58); x.fill();
  }
}

function jollyRoger(x, w, h) {
  x.fillStyle = '#15110f';
  x.fillRect(0, 0, w, h);
  x.strokeStyle = x.fillStyle = '#d9cdb4';
  x.lineWidth = 13;
  x.lineCap = 'round';
  for (const s of [-1, 1]) { x.beginPath(); x.moveTo(w / 2 - 62 * s, h - 28); x.lineTo(w / 2 + 62 * s, h - 72); x.stroke(); }
  x.beginPath(); x.arc(w / 2, h * 0.38, 38, 0, 7); x.fill();
  x.fillRect(w / 2 - 21, h * 0.38 + 20, 42, 32);
  x.fillStyle = '#15110f';
  for (const s of [-1, 1]) { x.beginPath(); x.arc(w / 2 + 15 * s, h * 0.38, 10, 0, 7); x.fill(); }
  for (const s of [-10, 0, 10]) x.fillRect(w / 2 + s - 1, h * 0.38 + 36, 3, 16);
}

function poster(x, w, h) {
  x.fillStyle = '#cdb27c';
  x.fillRect(0, 0, w, h);
  x.fillStyle = '#3a2412';
  x.textAlign = 'center';
  x.font = 'bold 21px serif';
  x.fillText('PROCURA-SE', w / 2, 30);
  x.beginPath(); x.arc(w / 2, 84, 24, 0, 7); x.fill();
  x.fillRect(w / 2 - 38, 58, 76, 10);
  x.beginPath(); x.moveTo(w / 2 - 28, 60); x.quadraticCurveTo(w / 2, 26, w / 2 + 28, 60); x.fill();
  x.fillRect(w / 2 - 34, 108, 68, 18);
  x.font = 'bold 17px serif';
  x.fillText('MENTIROSO', w / 2, 152);
  x.font = '14px serif';
  x.fillText('500 moedas', w / 2, 174);
}

// props = { barril, bau }: objetos já com o tamanho certo, a repetir pela sala
export function addRoom(scene, { barril, bau }) {
  const mat = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...extra });
  const dark = mat(0x3a2110), mid = mat(0x5a3519), stone = mat(0x6a625a), iron = mat(0x1a1a1a);
  const flames = []; // { s, w, h, y } — sprites que tremeluzem

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(R * 2, R * 2), new THREE.MeshStandardMaterial({ map: planks([24, 42, 24], 4, 3), roughness: 0.85 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const box = (g, m, w, h, d, x, y, z) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    o.position.set(x, y, z);
    g.add(o);
    return o;
  };
  const picture = (g, tex, w, h, x, y, z, lit) => {
    const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), lit ? new THREE.MeshBasicMaterial({ map: tex }) : new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }));
    o.position.set(x, y, z);
    g.add(o);
    return o;
  };
  const flame = (g, w, h, x, y, z) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
    s.position.set(x, y, z);
    g.add(s);
    flames.push({ s, w, h, y });
  };
  const wax = mat(0xe8dcc0, { emissive: 0x5a3a18 }), waxGeo = new THREE.CylinderGeometry(0.035, 0.04, 1, 8);
  const candle = (g, x, y, z, h = 0.18) => {
    const c = new THREE.Mesh(waxGeo, wax);
    c.scale.y = h;
    c.position.set(x, y + h / 2, z);
    g.add(c);
    flame(g, 0.13, 0.2, x, y + h + 0.06, z);
  };
  const clone = (src, x, z, ry, y = 0) => {
    const o = src.clone();
    o.position.set(x, y, z);
    o.rotation.y = ry;
    scene.add(o);
  };

  // Cada parede é um grupo virado para a mesa: x ao longo da parede, z = 0 na parede e positivo para dentro.
  const wallMat = new THREE.MeshStandardMaterial({ map: planks([25, 42, 21], 5, 2), roughness: 0.95 });
  const wallGeo = new THREE.PlaneGeometry(R * 2, H);
  const wall = side => {
    const g = new THREE.Group();
    g.position.set(-Math.sin(side) * R, 0, -Math.cos(side) * R);
    g.rotation.y = side;
    const w = new THREE.Mesh(wallGeo, wallMat);
    w.position.y = H / 2;
    w.receiveShadow = true;
    g.add(w);
    for (const x of [-R + 0.12, -2.6, 2.6, R - 0.12]) box(g, dark, 0.22, H, 0.2, x, H / 2, 0.1);
    box(g, dark, R * 2, 0.24, 0.22, 0, 3.5, 0.12);
    box(g, dark, R * 2, 0.18, 0.08, 0, 0.09, 0.04);
    scene.add(g);
    return g;
  };

  // Bar: balcão, prateleiras com garrafas e velas
  const bar = wall(0);
  box(bar, mid, 4.8, 1.0, 0.5, 0, 0.5, 0.75);
  box(bar, dark, 5.0, 0.08, 0.66, 0, 1.04, 0.75);
  for (const y of [1.6, 2.2, 2.8]) box(bar, mid, 4.8, 0.06, 0.32, 0, y, 0.2);
  const spots = [];
  for (const y of [1.63, 2.23, 2.83]) for (let x = -2.2; x <= 2.25; x += 0.25) if (Math.random() < 0.85) spots.push([x + Math.random() * 0.08, y, 0.75 + Math.random() * 0.45]);
  const glass = new THREE.MeshStandardMaterial({ roughness: 0.25, emissive: 0x1c1008 });
  const bodies = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.065, 0.07, 0.28, 8), glass, spots.length);
  const necks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.022, 0.035, 0.14, 6), glass, spots.length);
  const m = new THREE.Matrix4(), colour = new THREE.Color();
  spots.forEach(([x, y, s], k) => {
    colour.set([0x2f7a45, 0x9a4a1a, 0x2a5a80, 0xb08a30, 0x7a2030][Math.floor(Math.random() * 5)]);
    bodies.setMatrixAt(k, m.makeScale(1, s, 1).setPosition(x, y + 0.14 * s, 0.2));
    necks.setMatrixAt(k, m.makeScale(1, s, 1).setPosition(x, y + 0.35 * s, 0.2));
    bodies.setColorAt(k, colour);
    necks.setColorAt(k, colour);
  });
  bar.add(bodies, necks);
  for (const x of [-2.0, -0.2, 1.8]) candle(bar, x, 1.08, 0.75, 0.14 + Math.random() * 0.12);

  // Janela com o mar ao luar
  const win = wall(-Math.PI / 2);
  picture(win, canvasTex(256, 192, nightSea), 2.6, 1.95, 0, 2.15, 0.03, true);
  for (const y of [1.1, 3.2]) box(win, dark, 3.0, 0.18, 0.2, 0, y, 0.1);
  for (const x of [-1.4, 1.4]) box(win, dark, 0.18, 2.2, 0.2, x, 2.15, 0.1);
  box(win, dark, 0.07, 2.0, 0.1, 0, 2.15, 0.08);
  box(win, dark, 2.7, 0.07, 0.1, 0, 2.15, 0.08);
  const moon = new THREE.PointLight(0x7fa8ff, 9, 7, 1.6);
  moon.position.set(0, 2.3, 1.1);
  win.add(moon);

  // Porta, bandeira e cartaz
  const door = wall(Math.PI);
  box(door, mid, 1.5, 2.6, 0.12, -1.2, 1.3, 0.08);
  for (const y of [0.5, 2.1]) box(door, iron, 1.5, 0.1, 0.03, -1.2, y, 0.155);
  for (const x of [-2.02, -0.38]) box(door, dark, 0.16, 2.8, 0.2, x, 1.4, 0.1);
  box(door, dark, 1.8, 0.18, 0.2, -1.2, 2.75, 0.1);
  box(door, iron, 0.07, 0.2, 0.08, -0.62, 1.25, 0.18);
  picture(door, canvasTex(256, 192, jollyRoger), 2.0, 1.5, 1.25, 2.35, 0.06);
  picture(door, canvasTex(128, 184, poster), 0.6, 0.86, 3.4, 1.9, 0.03).rotation.z = 0.05;
  picture(door, canvasTex(128, 184, poster), 0.6, 0.86, -3.5, 1.9, 0.03).rotation.z = -0.07;

  // Lareira
  const hearth = wall(Math.PI / 2);
  for (const x of [-1.05, 1.05]) box(hearth, stone, 0.5, 1.5, 0.7, x, 0.75, 0.35);
  box(hearth, stone, 2.6, 0.4, 0.7, 0, 1.6, 0.35);
  box(hearth, stone, 1.7, H - 1.8, 0.45, 0, 1.8 + (H - 1.8) / 2, 0.22);
  box(hearth, dark, 2.9, 0.12, 0.85, 0, 1.86, 0.42);
  box(hearth, mat(0x0a0605), 1.7, 1.45, 0.05, 0, 0.72, 0.12);
  for (const [x, r] of [[-0.2, 0.3], [0.2, -0.3], [0, 0.05]]) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 1.0, 8), dark);
    log.rotation.set(0, r, Math.PI / 2);
    log.position.set(x, 0.12, 0.4);
    hearth.add(log);
  }
  for (const [x, w, h] of [[-0.3, 0.6, 0.75], [0.3, 0.6, 0.7], [0, 0.85, 1.1]]) flame(hearth, w, h, x, 0.2 + h * 0.4, 0.42);
  candle(hearth, -1.0, 1.92, 0.5);
  candle(hearth, 1.0, 1.92, 0.5, 0.25);
  const fire = new THREE.PointLight(0xff7a2a, 16, 8, 1.6);
  fire.position.set(0, 0.8, 1.1);
  hearth.add(fire);

  // Barris e baú nos cantos
  clone(barril, -4.6, -4.4, 0.4);
  clone(barril, 4.6, -4.3, 1.4);
  clone(barril, 4.7, -3.2, 2.2);
  clone(barril, -4.6, 4.5, 0.9);
  clone(barril, 4.6, 4.5, 2.9);
  clone(bau, 4.7, 2.9, -Math.PI / 2);

  // Pó a flutuar na luz do candeeiro
  const N = 90, pos = new Float32Array(N * 3);
  for (let k = 0; k < N; k++) pos.set([(Math.random() - 0.5) * 6, 0.9 + Math.random() * 2.2, (Math.random() - 0.5) * 6], k * 3);
  const dust = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)),
    new THREE.PointsMaterial({ color: 0xffc880, size: 0.014, transparent: true, opacity: 0.45, depthWrite: false }),
  );
  scene.add(dust);

  return t => {
    flames.forEach(({ s, w, h, y }, k) => {
      const f = 1 + Math.sin(t * 9 + k * 2.1) * 0.08 + Math.sin(t * 23 + k) * 0.05;
      s.scale.set(w * (2 - f), h * f, 1);
      s.position.y = y + h * (f - 1) * 0.5;
    });
    fire.intensity = 16 + Math.sin(t * 8) * 2 + Math.sin(t * 21) * 1.5;
    dust.rotation.y = t * 0.02;
    dust.position.y = Math.sin(t * 0.3) * 0.1;
  };
}
