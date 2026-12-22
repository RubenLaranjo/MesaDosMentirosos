// Sons e música feitos no browser (Web Audio), sem ficheiros. O browser só deixa tocar depois do primeiro toque ou tecla.
const Som = (() => {
  const MUSIC_VOL = 0.16, FX_VOL = 0.6;
  let ctx = null, fx, music, noiseBuf;
  let muted = localStorage.getItem('taberna-som') === 'off';

  // Ruído curto filtrado: cartas, pancadas, tiro.
  function noise(t, dur, type, freq, vol, freqEnd = freq) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf;
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(fx);
    s.start(t, Math.random() * 0.5, dur);
  }

  function tone(t, dur, freq, vol, freqEnd = freq, type = 'sine', c = ctx, out = fx) {
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur);
  }

  const swish = (t, vol = 0.5) => noise(t, 0.09, 'bandpass', 2600, vol, 1200);
  const tick = (t, vol) => { noise(t, 0.03, 'highpass', 3000, vol); tone(t, 0.03, 1500, vol * 0.4, 900, 'square'); };

  const SOUNDS = {
    pick: t => swish(t, 0.2),
    card: t => { swish(t); noise(t + 0.45, 0.06, 'lowpass', 700, 0.5); }, // atirada e a cair na mesa
    flip: t => swish(t, 0.7),
    deal: t => { for (let k = 0; k < 5; k++) swish(t + k * 0.12, 0.35); },
    liar: t => { tone(t, 0.3, 130, 1, 45); noise(t, 0.12, 'lowpass', 900, 0.8); },
    truth: t => { tone(t, 0.25, 392, 0.25, 392, 'triangle'); tone(t + 0.15, 0.4, 523, 0.25, 523, 'triangle'); },
    lie: t => { tone(t, 0.25, 311, 0.3, 311, 'triangle'); tone(t + 0.15, 0.5, 220, 0.3, 208, 'triangle'); },
    // tambor: estalidos cada vez mais espaçados, e o coração a bater até ao gatilho
    spin: t => {
      for (let k = 0, at = 0; k < 18; k++, at += 0.04 + k * 0.007) tick(t + at, 0.25);
      for (const b of [1.15, 1.85]) { tone(t + b, 0.16, 70, 0.9, 45); tone(t + b + 0.2, 0.16, 60, 0.6, 40); }
    },
    tick: t => tick(t, 0.3),
    click: t => { tick(t, 0.8); tick(t + 0.05, 0.4); },
    bang: t => { noise(t, 1.1, 'lowpass', 6000, 0.8, 120); tone(t, 0.5, 140, 0.8, 30); },
    turn: t => { tone(t, 0.9, 880, 0.18); tone(t, 0.6, 1320, 0.08); },
    win: t => [523, 659, 784, 1047].forEach((f, k) => tone(t + k * 0.14, 0.6, f, 0.25, f, 'triangle')),
    lose: t => [392, 349, 311, 262].forEach((f, k) => tone(t + k * 0.22, 0.6, f, 0.22, f, 'triangle')),
  };

  // ---------- Música: melodia original em ré menor, compasso 6/8. [nota MIDI, duração em colcheias] por compasso ----------
  const A = [
    [38, [[62, 2], [65, 1], [69, 3]]], [38, [[69, 2], [67, 1], [65, 3]]],
    [36, [[64, 2], [67, 1], [72, 3]]], [36, [[72, 2], [69, 1], [67, 3]]],
    [38, [[69, 2], [69, 1], [74, 3]]], [45, [[72, 2], [69, 1], [67, 3]]],
    [45, [[65, 2], [64, 1], [60, 2], [64, 1]]], [38, [[62, 6]]],
  ];
  const B = [
    [41, [[72, 2], [72, 1], [72, 2], [69, 1]]], [41, [[65, 2], [69, 1], [72, 3]]],
    [36, [[67, 2], [67, 1], [67, 2], [64, 1]]], [36, [[60, 2], [64, 1], [67, 3]]],
    [38, [[69, 2], [67, 1], [65, 2], [64, 1]]], [46, [[65, 2], [62, 1], [58, 3]]],
    [45, [[57, 2], [61, 1], [64, 3]]], [38, [[62, 6]]],
  ];
  const CHORD = { 38: [57, 62, 65], 36: [55, 60, 64], 45: [57, 61, 64], 41: [57, 60, 65], 46: [58, 62, 65] };
  const EIGHTH = 0.24;
  const hz = m => 440 * 2 ** ((m - 69) / 12);

  // A música é desenhada uma vez para um buffer e fica em repetição: não gasta nada enquanto se joga.
  function renderMusic() {
    const bars = [...A, ...A, ...B, ...A], rate = 22050;
    const c = new OfflineAudioContext(1, Math.ceil(bars.length * 6 * EIGHTH * rate), rate);
    const soft = c.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 1800;
    soft.connect(c.destination);
    const end = bars.length * 6 * EIGHTH;
    const pluck = (t, dur, m, vol) => tone(t, Math.min(dur, end - t), hz(m), vol, hz(m), 'triangle', c, soft);
    bars.forEach(([root, notes], b) => {
      let t = b * 6 * EIGHTH;
      pluck(t, 1.2, root, 0.4);
      pluck(t + 3 * EIGHTH, 0.7, root + 7, 0.25);
      for (const at of [2, 5]) for (const m of CHORD[root]) pluck(t + at * EIGHTH, 0.3, m, 0.07);
      for (const [m, len] of notes) { pluck(t, len * EIGHTH + 0.25, m, 0.3); t += len * EIGHTH; }
    });
    return c.startRendering().then(b => { // estalidos da lareira por cima da música
      const d = b.getChannelData(0);
      for (let k = 0; k < end * 3; k++) {
        const at = Math.floor(Math.random() * (d.length - 200)), vol = 0.1 + Math.random() * 0.25;
        for (let i = 0; i < 200; i++) d[at + i] += (Math.random() * 2 - 1) * vol * Math.exp(-i / 40);
      }
      return b;
    });
  }

  function apply() {
    if (!ctx) return;
    fx.gain.value = muted ? 0 : FX_VOL;
    music.gain.value = muted || document.hidden ? 0 : MUSIC_VOL; // com o separador escondido só se ouve o aviso da vez
  }

  function start() {
    if (ctx) { if (ctx.state !== 'running') ctx.resume(); return; }
    ctx = new AudioContext();
    fx = ctx.createGain();
    music = ctx.createGain();
    fx.connect(ctx.destination);
    music.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    apply();
    renderMusic().then(buffer => {
      const s = ctx.createBufferSource();
      s.buffer = buffer;
      s.loop = true;
      s.connect(music);
      s.start();
    }).catch(e => console.warn('Sem música:', e));
  }
  for (const ev of ['pointerup', 'keydown']) addEventListener(ev, start);
  document.addEventListener('visibilitychange', apply);

  return {
    play(name) { if (ctx && ctx.state === 'running' && !muted) SOUNDS[name](ctx.currentTime); },
    get muted() { return muted; },
    toggle() {
      muted = !muted;
      localStorage.setItem('taberna-som', muted ? 'off' : 'on');
      apply();
    },
  };
})();
