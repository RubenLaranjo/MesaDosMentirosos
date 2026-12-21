// Página do jogo: mostra o estado que o servidor envia e manda as ações. Não sabe as cartas dos outros.
const socket = io();
const $ = s => document.querySelector(s);
const CARD = { K: ['Rei', '♚'], Q: ['Rainha', '♛'], A: ['Ás', '⚓'], J: ['Caveira', '☠'] };
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

let S = null;            // último estado recebido
let sel = new Set();     // posições das cartas escolhidas
let handKey = '';
let seen = 0;            // último desafio já animado
let anim = 0;            // anula animações antigas
let saved = JSON.parse(sessionStorage.getItem('taberna') || 'null'); // por separador: cada separador é um jogador
let hot = null;          // modo «jogar por todos»: { socks, states, timer } — uma ligação por pirata
let lastPile = 0;
const PIRATAS = ['Capitão', 'Henry', 'Anne', 'Mako', 'Sharky', 'Esqueleto'];

// Cena 3D: se o telemóvel não aguentar (sem WebGL), fica a mesa 2D.
let cena = null;
import('/cena3d.js')
  .then(m => m.createScene($('#cena'), $('#cena-hud')))
  .then(c => { cena = c; if (S && S.game) onState(S); })
  .catch(e => console.warn('Sem 3D, fica a mesa 2D:', e));

// Cria elementos; o texto entra sempre como texto (nomes de outros jogadores nunca viram HTML).
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter(k => k != null && k !== false));
  return e;
}

function show(id) {
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== id;
}

let toastTimer;
function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2500);
}

// No modo «jogar por todos» as ações saem pela ligação do pirata da vez.
const active = () => (hot && S ? hot.socks[S.me] : socket);
function send(ev, data) {
  active().emit(ev, data, r => { if (r && r.error) toast(r.error); });
}

const nameOf = i => S.seats[i].name;

function card(c, extra = '') {
  const [label, icon] = CARD[c];
  return h('span', { class: `card c-${c} ${extra}`, 'aria-label': label },
    h('b', {}, icon), h('small', {}, label));
}

// ---------- Ecrã inicial ----------
$('#name').value = localStorage.getItem('taberna-nome') || '';
$('#code').value = new URLSearchParams(location.search).get('mesa') || '';

function enter(r) {
  if (r.error) { $('#msg').textContent = r.error; return; }
  $('#msg').textContent = '';
  saved = r;
  sessionStorage.setItem('taberna', JSON.stringify(r));
  history.replaceState(null, '', '/');
}

function nameOrWarn() {
  const n = $('#name').value.trim();
  if (!n) { $('#msg').textContent = 'Escreve o teu nome de pirata'; $('#name').focus(); return null; }
  localStorage.setItem('taberna-nome', n);
  return n;
}

$('#create').onclick = () => { const name = nameOrWarn(); if (name) socket.emit('create', { name }, enter); };
$('#join').onclick = () => {
  const name = nameOrWarn();
  const code = $('#code').value.trim().toUpperCase();
  if (!name) return;
  if (code.length !== 4) { $('#msg').textContent = 'O código tem 4 letras'; $('#code').focus(); return; }
  socket.emit('join', { name, code }, enter);
};
$('#code').addEventListener('keydown', e => { if (e.key === 'Enter') $('#join').click(); });

socket.on('connect', () => {
  if (!saved) return show('home');
  socket.emit('rejoin', saved, r => {
    if (!r.error) return;
    saved = null;
    sessionStorage.removeItem('taberna');
    show('home');
    toast(r.error);
  });
});
socket.on('disconnect', () => toast('Ligação perdida… a tentar voltar'));

function onState(s) {
  S = s;
  document.body.classList.toggle('mesa3d', !!(S.game && cena));
  if (!S.game) { renderLobby(); show('lobby'); return; }
  const fresh = S.result && S.result.n !== seen;
  if (fresh) { seen = S.result.n; if (cena && S.result.died) cena.expectDeath(S.result.loser); }
  renderTable();
  show('table');
  if (fresh) playResult(S.result);
}
socket.on('state', s => { if (!hot) onState(s); });

// ---------- Modo «jogar por todos» (teste num só ecrã) ----------
// Abre uma ligação por pirata e mostra sempre a vista do pirata da vez.
function hotState(k, s) {
  hot.states[k] = s;
  clearTimeout(hot.timer);
  hot.timer = setTimeout(() => { // espera que cheguem os estados de todos
    const g = hot.states[0].game;
    onState(hot.states[g && g.winner == null ? g.turn : 0] || hot.states[0]);
  }, 40);
}

$('#hot').onclick = async () => {
  const n = Number($('#hotn').value);
  const ask = (s, ev, d) => new Promise(res => s.emit(ev, d, res));
  hot = { socks: [socket], states: [], timer: 0 };
  for (let k = 1; k < n; k++) hot.socks.push(io({ forceNew: true }));
  hot.socks.forEach((s, k) => s.on('state', st => { if (hot) hotState(k, st); }));
  const r = await ask(socket, 'create', { name: PIRATAS[0] });
  if (r.error) { toast(r.error); return; }
  for (let k = 1; k < n; k++) await ask(hot.socks[k], 'join', { code: r.code, name: PIRATAS[k] });
  await ask(socket, 'start', {});
};

// ---------- Sala de espera ----------
function renderLobby() {
  const link = `${location.origin}/?mesa=${S.code}`;
  const online = S.seats.filter(s => s.online).length;
  $('#lobby').replaceChildren(
    h('h2', {}, 'Mesa ', h('span', { class: 'code' }, S.code)),
    h('div', { class: 'panel' },
      h('p', {}, 'Passa o código ou o link aos teus amigos:'),
      h('button', {
        class: 'btn alt small', onclick: async () => {
          try { await navigator.clipboard.writeText(link); toast('Link copiado'); }
          catch { toast(link); }
        },
      }, 'Copiar link'),
      h('ul', { class: 'seats' }, S.seats.map((s, i) => h('li', { class: s.online ? '' : 'off' },
        s.name, i === S.me ? ' (tu)' : '', s.online ? '' : ' — saiu'))),
      S.isHost
        ? h('button', { class: 'btn', disabled: online < 2, onclick: () => send('start') },
          online < 2 ? 'À espera de mais piratas…' : `Começar (${online} jogadores)`)
        : h('p', { class: 'wait' }, 'À espera que o anfitrião comece…'),
    ),
    rulesBox(),
  );
}

function rulesBox() {
  return h('details', { class: 'panel rules' }, h('summary', {}, 'Regras'),
    h('ul', {},
      h('li', {}, 'Cada um recebe 5 cartas e sorteia-se a carta da mesa: Rei, Rainha ou Ás.'),
      h('li', {}, 'Na tua vez jogas 1 a 3 cartas viradas para baixo e dizes que são a carta da mesa. Podes mentir.'),
      h('li', {}, 'O seguinte joga também ou grita MENTIROSO! A Caveira vale como qualquer carta.'),
      h('li', {}, 'Se apanhares uma mentira, quem mentiu vai à roleta. Se era verdade, vais tu.'),
      h('li', {}, 'Cada um tem um revólver de 6 câmaras com uma bala. Cada derrota é um gatilho: o risco sobe.'),
      h('li', {}, 'O último pirata vivo ganha.'),
    ));
}

// ---------- Mesa ----------
function renderTable() {
  const g = S.game;
  const key = g.round + ':' + g.hand.join('');
  if (key !== handKey) { handKey = key; sel.clear(); }

  const myTurn = g.turn === g.me && g.winner == null && g.players[g.me].alive;
  const [tableName, tableIcon] = CARD[g.tableCard];

  const players = h('ul', { class: 'players' }, g.players.map((p, i) => h('li', {
    class: [i === g.turn && g.winner == null ? 'turn' : '', p.alive ? '' : 'dead', i === g.me ? 'me' : '',
      S.seats[i].online ? '' : 'off'].join(' '),
  },
  h('span', { class: 'pname' }, nameOf(i), i === g.me ? ' (tu)' : ''),
  p.alive ? h('span', { class: 'pcards', 'aria-label': plural(p.cards, 'carta', 'cartas') }, '🂠 ', String(p.cards)) : h('span', {}, '☠'),
  h('span', { class: 'gun', title: 'Gatilhos puxados' }, `🔫 ${p.shots}/6`),
  S.seats[i].online ? null : h('small', {}, 'saiu'),
  )));

  let status;
  if (g.winner != null) status = g.winner === g.me ? '🏆 Ganhaste! És o último pirata de pé.' : `🏆 ${nameOf(g.winner)} é o último pirata de pé.`;
  else if (!g.players[g.me].alive) status = 'Foste ao fundo do mar. Fica a ver o resto da partida.';
  else if (myTurn && g.mustCall) status = 'Só tu tens cartas: tens de desafiar!';
  else if (myTurn && g.lastPlay) status = 'A tua vez: joga ou grita MENTIROSO!';
  else if (myTurn) status = `A tua vez: joga 1 a 3 cartas como se fossem ${tableName}.`;
  else status = `Vez de ${nameOf(g.turn)}…`;
  if (hot && g.winner == null) status = `🎭 Agora és ${nameOf(g.me)}. ${status}`;

  // reação na cena: quem jogou bate as cartas na mesa
  if (cena && g.lastPlay && g.pile > lastPile) cena.react(g.lastPlay.player, 'Punch');
  lastPile = g.pile;
  if (cena) cena.update({
    players: g.players.map((p, i) => ({ ...p, name: nameOf(i), online: S.seats[i].online })),
    turn: g.turn, pile: g.pile, me: hot ? -1 : g.me, winner: g.winner, fp: myTurn ? g.me : -1,
  });

  const center = h('div', { class: 'felt' },
    h('div', { class: 'tablecard' }, h('small', {}, 'Carta da mesa'), card(g.tableCard, 'big')),
    h('div', { class: 'pile' },
      g.pile ? h('div', { class: 'stack' }, Array.from({ length: Math.min(g.pile, 8) }, () => h('span', { class: 'back' }))) : null,
      h('p', {}, g.lastPlay
        ? `${nameOf(g.lastPlay.player)} jogou ${plural(g.lastPlay.count, 'carta', 'cartas')} e diz: “${tableName} ${tableIcon}”`
        : `Ronda ${g.round}. Ninguém jogou ainda.`)),
  );

  const hand = h('div', { class: 'hand' }, g.hand.map((c, k) => h('button', {
    class: `card c-${c} ${sel.has(k) ? 'sel' : ''}`,
    'aria-pressed': sel.has(k) ? 'true' : 'false',
    'aria-label': CARD[c][0],
    disabled: !myTurn || g.mustCall,
    onclick: () => {
      if (sel.has(k)) sel.delete(k);
      else if (sel.size < 3) sel.add(k);
      else toast('No máximo 3 cartas');
      renderTable();
    },
  }, h('kbd', {}, String(k + 1)), h('b', {}, CARD[c][1]), h('small', {}, CARD[c][0]))));

  const actions = g.winner != null
    ? h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: () => send('again') }, 'Jogar outra vez'))
    : h('div', { class: 'actions' },
      h('button', {
        class: 'btn', disabled: !myTurn || g.mustCall || sel.size === 0,
        onclick: () => send('play', { picks: [...sel] }),
      }, sel.size ? `Jogar ${plural(sel.size, 'carta', 'cartas')}` : 'Jogar', h('kbd', {}, 'Enter')),
      h('button', { class: 'btn liar', disabled: !myTurn || !g.lastPlay, onclick: () => send('liar') }, 'MENTIROSO!', h('kbd', {}, 'Shift dir.')),
    );

  // Cantos: à esquerda a carta da mesa, à direita as vidas (gatilhos que faltam; a bala continua aleatória).
  const lives = g.players[g.me].alive ? 6 - g.players[g.me].shots : 0;
  const top = h('header', { class: 'top' },
    h('span', { class: 'chip big' }, h('b', {}, `${tableIcon} Mesa de ${tableName === 'Rei' ? 'Reis' : tableName === 'Rainha' ? 'Rainhas' : 'Ases'}`)),
    h('span', { class: 'meta' }, `Mesa ${S.code} · Ronda ${g.round}`),
    h('span', { class: 'chip big lives', 'aria-label': `${plural(lives, 'vida', 'vidas')} de 6` },
      '❤'.repeat(lives), h('span', { class: 'lost' }, '♡'.repeat(6 - lives))));

  const statusEl = h('p', { class: `status ${myTurn ? 'mine' : ''}`, 'aria-live': 'polite' }, status);
  const showHand = g.players[g.me].alive && g.winner == null ? hand : null;
  if (cena) { // 3D: os piratas e as cartas jogadas estão na cena; aqui só a carta da mesa, o estado e a mão
    $('#table').replaceChildren(...[

      top,
      statusEl,
      g.lastPlay ? h('p', { class: 'lastplay' }, center.querySelector('.pile p').textContent) : null,
      h('div', { class: 'spacer' }),
      showHand,
      actions,
    ].filter(Boolean)); // replaceChildren escreveria "null"
    return;
  }
  $('#table').replaceChildren(...[
    top,
    players,
    center,
    statusEl,
    showHand,
    actions,
  ].filter(Boolean));
}

// Atalhos: 1–5 escolhem cartas, Enter joga, Shift direito grita MENTIROSO. Clicam nos botões, que já sabem se podem.
addEventListener('keydown', e => {
  if ($('#table').hidden || !$('#ov').hidden || e.target.tagName === 'INPUT') return;
  let b = null;
  if (/^(Digit|Numpad)[1-5]$/.test(e.code)) b = $(`#table .hand button:nth-child(${e.code.slice(-1)})`);
  else if (e.key === 'Enter') b = $('#table .actions .btn:not(.liar)');
  else if (e.code === 'ShiftRight') b = $('#table .btn.liar');
  if (!b) return;
  e.preventDefault(); // o Enter num botão com foco não clica duas vezes
  b.click();
});

// ---------- Desafio: revelar cartas e roleta ----------
async function playResult(r) {
  const id = ++anim;
  const ov = $('#ov');
  const live = () => id === anim;
  const close = () => { if (live()) ov.hidden = true; };
  const cards = r.cards.map(c => h('span', { class: 'flip' },
    h('span', { class: 'back' }), card(c, c === r.tableCard || c === 'J' ? 'ok' : 'bad')));
  const verdict = h('p', { class: 'verdict' });
  const roulette = h('div', { class: 'roulette', hidden: true },
    h('p', {}, `${nameOf(r.loser)} pega no revólver…`),
    h('div', { class: 'cyl' }, Array.from({ length: 6 }, (_, k) => h('span', { class: 'ch', style: `--k:${k}` }))),
    h('p', { class: 'odds' }, `Risco: 1 em ${7 - r.shots}`));
  const bang = h('p', { class: 'bang' });
  const btn = h('button', { class: 'btn small', onclick: () => { anim++; ov.hidden = true; } }, 'Continuar');

  ov.replaceChildren(h('div', { class: 'panel ovbox' },
    h('h2', {}, `${nameOf(r.caller)}: “MENTIROSO!”`),
    h('p', {}, `${nameOf(r.accused)} disse que eram ${CARD[r.tableCard][0]} ${CARD[r.tableCard][1]}`),
    h('div', { class: 'reveal' }, cards), verdict, roulette, bang, btn));
  ov.hidden = false;
  if (cena) { cena.beginChallenge(); cena.react(r.caller, 'Punch'); btn.hidden = true; } // no 3D a roleta não se salta

  await sleep(700);
  for (const c of cards) { if (!live()) return; c.classList.add('open'); await sleep(350); }
  await sleep(400);
  if (!live()) return;
  verdict.textContent = r.lied ? `${nameOf(r.accused)} mentiu!` : `${nameOf(r.accused)} disse a verdade!`;
  verdict.className = `verdict ${r.lied ? 'bad' : 'ok'}`;
  await sleep(1200);
  if (!live()) return;
  if (cena) { // a roleta passa-se na cena 3D
    ov.hidden = true;
    await cena.roulette(r.loser, nameOf(r.loser), r.shots, r.died);
    return;
  }
  roulette.hidden = false;
  roulette.querySelector('.cyl').classList.add('spin');
  await sleep(1800);
  if (!live()) return;
  roulette.querySelector('.cyl').classList.remove('spin');
  bang.textContent = r.died ? `💥 BANG! ${nameOf(r.loser)} foi ao fundo do mar.` : `Clique… ${nameOf(r.loser)} safou-se (${r.shots}/6).`;
  bang.className = `bang ${r.died ? 'dead' : 'safe'}`;
  if (r.died) ov.querySelector('.ovbox').classList.add('shake');
  await sleep(3500);
  close();
}
