// Postura e gestos de um pirata sentado à mesa, calculados osso a osso (o pacote de modelos só traz animações de pé, para jogos de ação).
// Tudo é medido no espaço do lugar (holder): +z aponta para o centro da mesa, +x é o lado esquerdo do pirata.
import * as THREE from 'three';

const SHOULDER_Y = 1.12;  // todos ficam com os ombros a esta altura, seja qual for o tamanho
const HEAD_TOP = 1.57;    // o esqueleto vem muito maior do que os outros
const TABLE_TOP = 0.95;   // mão pousada
const clamp = (v, a) => Math.max(-a, Math.min(a, v));
const smooth = k => k * k * (3 - 2 * k);
const vec = (x, y, z) => new THREE.Vector3(x, y, z);

const REST_R = vec(-0.24, TABLE_TOP, 0.33), REST_L = vec(0.17, 1.0, 0.33);
// Gestos da mão direita: [momento 0–1, posição, inclinação do tronco]
const GESTURES = {
  play: { s: 0.95, keys: [[0, REST_R, 0], [0.22, vec(0.02, 1.08, 0.36), 0], [0.5, vec(-0.05, 1.02, 0.85), 0.3], [0.62, vec(-0.05, 0.99, 0.85), 0.3], [1, REST_R, 0]] },
  slam: { s: 0.95, keys: [[0, REST_R, 0], [0.32, vec(-0.36, 1.6, 0.12), -0.12], [0.44, vec(-0.2, TABLE_TOP, 0.42), 0.25], [0.7, vec(-0.2, TABLE_TOP, 0.42), 0.25], [1, REST_R, 0]] },
  Yes: { s: 1.5 },
  No: { s: 1.5 },
};

function sample(keys, k) {
  const j = Math.max(1, keys.findIndex(q => k <= q[0]));
  const [t0, a, la] = keys[j - 1], [t1, b, lb] = keys[j];
  const e = smooth((k - t0) / (t1 - t0));
  return { at: a.clone().lerp(b, e), lean: la + (lb - la) * e };
}

// body = modelo já dentro de holder, na pose de repouso (Idle no instante 0)
export function createPose(body, holder) {
  const bone = {}, base = [];
  body.traverse(o => {
    if (!o.isBone) { if (/^Weapon/.test(o.name)) o.visible = false; return; } // mãos livres para as cartas
    bone[o.name] = o;
    base.push([o, o.quaternion.clone(), o.position.clone()]);
  });
  const local = b => holder.worldToLocal(b.getWorldPosition(vec()));

  const tall = local(bone.Head_end).y;
  if (tall > HEAD_TOP * 1.1) { body.scale.multiplyScalar(HEAD_TOP / tall); body.position.y *= HEAD_TOP / tall; }
  const floorY = body.position.y;
  const lift = SHOULDER_Y - local(bone.UpperArmR).y;
  const seatY = local(bone.Hips).y + lift - 0.1;

  const phase = Math.random() * 6.28, rate = 1.3 + Math.random() * 0.5; // cada um respira ao seu ritmo
  const right = REST_R.clone(), left = REST_L.clone();
  let yaw = 0, pitch = 0, gesture = null;

  const pq = new THREE.Quaternion(), hq = new THREE.Quaternion(), R = new THREE.Quaternion();
  // aplica a rotação R (do espaço do lugar) a um osso, seja qual for a orientação própria dele
  function rotate(b) {
    b.parent.getWorldQuaternion(pq);
    pq.premultiply(hq.copy(holder.quaternion).invert());
    b.quaternion.premultiply(pq).premultiply(R).premultiply(pq.invert());
  }
  const X = vec(1, 0, 0), Y = vec(0, 1, 0), Z = vec(0, 0, 1);
  const turn = (b, axis, angle) => { R.setFromAxisAngle(axis, angle); rotate(b); };
  function aim(b, end, target) {
    const at = local(b);
    R.setFromUnitVectors(local(end).sub(at).normalize(), target.clone().sub(at).normalize());
    rotate(b);
  }

  function arm(s, target) {
    const up = bone['UpperArm' + s], low = bone['LowerArm' + s], hand = bone['Middle1' + s];
    const S = local(up), E = local(low), a = S.distanceTo(E), b = E.distanceTo(local(hand));
    const u = target.clone().sub(S);
    const d = Math.min(Math.max(u.length(), Math.abs(a - b) + 0.02), (a + b) * 0.995);
    u.normalize();
    const x = (a * a - b * b + d * d) / (2 * d);
    const pole = vec(s === 'L' ? 0.8 : -0.8, -0.6, -0.3); // cotovelo para fora e para baixo
    pole.addScaledVector(u, -pole.dot(u)).normalize();
    aim(up, low, S.clone().addScaledVector(u, x).addScaledVector(pole, Math.sqrt(Math.max(0, a * a - x * x))));
    aim(low, hand, S.addScaledVector(u, d));
  }

  function leg(s, side) {
    const up = bone['UpperLeg' + s], low = bone['LowerLeg' + s], end = bone[`LowerLeg${s}_end`], foot = bone['Foot' + s];
    aim(up, low, local(up).add(vec(0.12 * side, -0.12, 1)));
    aim(low, end, local(low).add(vec(0, -1, -0.12)));
    foot.position.copy(foot.parent.worldToLocal(end.getWorldPosition(vec()))); // o pé não é filho da perna neste esqueleto
  }

  return {
    seatY, floorY, lift,
    gesture(name) { gesture = { name, t: 0 }; },
    // lookAt = ponto do mundo para onde olha; hold = ponto do mundo a agarrar com a mão direita; cheer = festejar
    update(t, dt, { lookAt, hold, cheer }) {
      for (const [b, q, p] of base) { b.quaternion.copy(q); b.position.copy(p); }
      body.position.set(0, floorY + lift, 0);
      const breath = Math.sin(t * rate + phase);
      let lean = 0.1 + breath * 0.015, nod = 0, shake = 0;
      const R1 = REST_R.clone(), L1 = REST_L.clone();
      R1.y += breath * 0.004;

      if (gesture) {
        gesture.t += dt;
        const g = GESTURES[gesture.name], k = gesture.t / g.s;
        if (k >= 1) gesture = null;
        else if (g.keys) { const f = sample(g.keys, k); R1.copy(f.at); lean += f.lean; }
        else {
          const wave = Math.sin(k * Math.PI * 5) * Math.sin(k * Math.PI);
          if (gesture.name === 'Yes') nod = wave * 0.28; else shake = wave * 0.45;
        }
      }
      if (cheer) {
        const w = Math.sin(t * 7);
        R1.set(-0.42, 1.72 + w * 0.06, 0.1);
        L1.set(0.42, 1.72 - w * 0.06, 0.1);
        lean = -0.05;
        shake = Math.sin(t * 3.5) * 0.12;
      }
      if (hold) {
        R1.copy(holder.worldToLocal(hold.clone()));
        lean = 0.02;
        shake = Math.sin(t * 38) * 0.012; // a tremer
      }

      turn(bone.Abdomen, X, lean * 0.5);
      turn(bone.Torso, X, lean * 0.5);
      turn(bone.Torso, Z, Math.sin(t * rate * 0.37 + phase) * 0.02 + (cheer ? Math.sin(t * 3.5) * 0.08 : 0));

      const eye = local(bone.Head).add(vec(0, 0.15, 0)), to = holder.worldToLocal(lookAt.clone()).sub(eye);
      const ease = 1 - Math.exp(-5 * dt);
      yaw += (clamp(Math.atan2(to.x, to.z), 1.1) - yaw) * ease;
      pitch += (clamp(Math.atan2(-to.y, Math.hypot(to.x, to.z)), 0.45) - pitch) * ease;
      for (const [b, w] of [[bone.Neck, 0.35], [bone.Head, 0.65]]) {
        turn(b, X, (pitch + nod - lean) * w); // o tronco inclina-se, a cabeça não
        turn(b, Y, (yaw + shake) * w);
      }

      const quick = 1 - Math.exp(-22 * dt);
      arm('R', right.lerp(R1, quick));
      arm('L', left.lerp(L1, quick));
      leg('L', 1);
      leg('R', -1);
    },
  };
}
