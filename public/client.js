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
let anim = 0;            // anula animações antigas (mesa 2D)
let showing = false;     // desafio a ser mostrado: o estado novo espera em pending, para não estragar a surpresa
let pending = null;
let saved = JSON.parse(sessionStorage.getItem('taberna') || 'null'); // por separador: cada separador é um jogador
let hot = null;          // modo «jogar por todos»: { socks, states, timer } — uma ligação por pirata
let lastPile = 0, lastRound = 0, wasMyTurn = false, winnerShown = false;
const TITLE = document.title;
const PIRATAS = ['Capitão', 'Henry', 'Anne', 'Mako', 'Sharky', 'Esqueleto'];

// Cena 3D: se o telemóvel não aguentar (sem WebGL), fica a mesa 2D.
let cena = null;
import('/cena3d.js')
  .then(m => m.createScene($('#cena'), $('#cena-hud'), Som.play))
  .then(c => { cena = c; if (S && S.game && !showing) onState(S); })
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

// Sair de vez. Recarregar a página fecha as ligações (também as do modo «jogar por todos») e volta ao início.
function leaveTable() {
  const g = S.game;
  const playing = g && g.winner == null && (hot || g.players[g.me].alive);
  if (playing && !confirm('Sair da mesa? Desistes da partida e não podes voltar.')) return;
  const done = () => { sessionStorage.removeItem('taberna'); location.reload(); };
  if (hot) done();
  else socket.timeout(2000).emit('quit', {}, done);
}
const leaveButton = () => h('button', { class: 'btn alt small leave', onclick: leaveTable, 'aria-label': 'Sair da mesa' }, 'Sair');

const soundLabel = () => (Som.muted ? '🔇' : '🔊');
const soundButton = () => h('button', {
  class: 'btn alt small som', 'aria-label': 'Som', 'aria-pressed': String(!Som.muted),
  onclick: e => {
    Som.toggle();
    e.currentTarget.textContent = soundLabel();
    e.currentTarget.setAttribute('aria-pressed', String(!Som.muted));
  },
}, soundLabel());
$('#home').append(soundButton());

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
  if (s.endsAt === undefined) s.endsAt = s.timeLeft == null ? null : performance.now() + s.timeLeft; // no relógio deste aparelho
  if (showing) { pending = s; return; }
  if (s.result && s.result.n !== seen) {
    seen = s.result.n;
    if (S && S.game && s.game) { showResult(s); return; } // quem acabou de entrar não vê o desafio antigo
  }
  S = s;
  document.body.classList.toggle('mesa3d', !!(S.game && cena));
  if (!S.game) {
    lastPile = lastRound = 0;
    wasMyTurn = winnerShown = false;
    document.title = TITLE;
    renderLobby();
    show('lobby');
    return;
  }
  renderTable();
  show('table');
}

// Mostra o desafio sobre a mesa antiga; só no fim aparece o estado novo (vidas, cartas, vencedor).
async function showResult(s) {
  showing = true;
  pending = s;
  wasMyTurn = false;
  document.title = TITLE;
  document.body.classList.add('desafio');
  try { await playResult(s.result); }
  catch (e) { console.error(e); }
  showing = false;
  document.body.classList.remove('desafio');
  if (saved || hot) onState(pending); // sem mesa (o servidor reiniciou) fica no início
}
socket.on('state', s => { if (!hot) onState(s); });
socket.on('timeup', () => toast('O tempo acabou: jogou-se por ti'));

// Contagem da vez: discreta até aos 10 s, depois em destaque (e com estalido, se for a tua).
let lastSecond = -1;
function tickClock() {
  const el = $('#table .time');
  if (!el || showing || !S.game) return;
  const left = S.game.winner == null && S.endsAt != null ? Math.max(0, Math.ceil((S.endsAt - performance.now()) / 1000)) : null;
  el.textContent = left == null ? '' : ` · ${left} s`;
  el.parentElement.classList.toggle('low', left != null && left <= 10);
  if (left !== lastSecond && left != null && left <= 10 && wasMyTurn) Som.play('tick');
  lastSecond = left;
}
setInterval(tickClock, 250);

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
      h('div', { class: 'row' }, leaveButton(), soundButton()),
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
  const rankName = n => (n === 1 ? tableName : { Rei: 'Reis', Rainha: 'Rainhas', Ás: 'Ases' }[tableName]);
  const newRound = g.round !== lastRound;
  lastRound = g.round;

  if (myTurn && !wasMyTurn) { Som.play('turn'); if (navigator.vibrate) navigator.vibrate(80); }
  wasMyTurn = myTurn;
  document.title = myTurn ? '▶ É a tua vez!' : TITLE;
  if (g.winner != null && !winnerShown) Som.play(hot || g.winner === g.me ? 'win' : 'lose');
  winnerShown = g.winner != null;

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
  else if (myTurn) status = 'Agora é a tua vez';
  else status = `Vez de ${nameOf(g.turn)}${S.seats[g.turn].online ? '' : ' (saiu, vai passar a vez)'}`;

  // reação na cena: quem jogou bate as cartas na mesa
  if (g.lastPlay && g.pile > lastPile) {
    Som.play('card');
    if (cena) cena.react(g.lastPlay.player, 'play');
  }
  lastPile = g.pile;
  if (cena) cena.update({
    players: g.players.map((p, i) => ({ ...p, name: nameOf(i), online: S.seats[i].online,
      says: g.lastPlay && g.lastPlay.player === i ? `«${g.lastPlay.count} ${rankName(g.lastPlay.count)}!»` : '',
    })),
    turn: g.turn, pile: g.pile, from: g.lastPlay ? g.lastPlay.player : -1,
    me: hot ? -1 : g.me, winner: g.winner, fp: myTurn ? g.me : -1,
  });
  if (newRound && g.winner == null) { Som.play('deal'); if (cena) cena.deal(); }

  const center = h('div', { class: 'felt' },
    h('div', { class: 'tablecard' }, h('small', {}, 'Carta da mesa'), card(g.tableCard, 'big')),
    h('div', { class: 'pile' },
      g.pile ? h('div', { class: 'stack' }, Array.from({ length: Math.min(g.pile, 8) }, () => h('span', { class: 'back' }))) : null,
      h('p', {}, g.lastPlay
        ? `${nameOf(g.lastPlay.player)} jogou ${plural(g.lastPlay.count, 'carta', 'cartas')} e diz: “${tableName} ${tableIcon}”`
        : `Ronda ${g.round}. Ninguém jogou ainda.`)),
  );

  const hand = h('div', { class: `hand ${newRound ? 'deal' : ''}` }, g.hand.map((c, k) => h('button', {
    class: `card c-${c} ${sel.has(k) ? 'sel' : ''}`, style: `--k:${k}`,
    'aria-pressed': sel.has(k) ? 'true' : 'false',
    'aria-label': CARD[c][0],
    disabled: !myTurn || g.mustCall,
    onclick: () => {
      if (sel.has(k)) sel.delete(k);
      else if (sel.size < 3) sel.add(k);
      else toast('No máximo 3 cartas');
      Som.play('pick');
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
      h('button', { class: `btn liar ${myTurn && g.mustCall ? 'must' : ''}`, disabled: !myTurn || !g.lastPlay, onclick: () => send('liar') }, myTurn && g.mustCall ? 'Tens de desafiar!' : 'MENTIROSO!', h('kbd', {}, 'Shift dir.')),
    );

  // Cantos: à esquerda a carta da mesa, à direita as vidas (gatilhos que faltam; a bala continua aleatória).
  const lives = g.players[g.me].alive ? 6 - g.players[g.me].shots : 0;
  const top = h('header', { class: 'top' },
    h('span', { class: 'chip big' }, h('b', {}, `${tableIcon} Mesa de ${rankName(2)}`)),
    h('div', { class: 'mid' }, h('span', { class: 'meta' }, `Mesa ${S.code} · Ronda ${g.round}`),
      h('div', { class: 'row' }, leaveButton(), soundButton())),
    h('span', { class: 'chip big lives', 'aria-label': `${plural(lives, 'vida', 'vidas')} de 6` },
      '❤'.repeat(lives), h('span', { class: 'lost' }, '♡'.repeat(6 - lives))));

  const statusEl = h('p', { class: `status ${myTurn ? 'mine' : ''}`, 'aria-live': 'polite' }, status, h('span', { class: 'time', 'aria-hidden': 'true' }));
  const showHand = g.players[g.me].alive && g.winner == null ? hand : null;
  if (cena) { // 3D: os piratas e as cartas jogadas estão na cena; aqui só a carta da mesa, o estado e a mão
    $('#table').replaceChildren(...[

      top,
      statusEl,
      h('div', { class: 'spacer' }),
      showHand,
      actions,
    ].filter(Boolean)); // replaceChildren escreveria "null"
    tickClock();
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
  tickClock();
}

// Atalhos: 1–5 escolhem cartas, Enter joga, Shift direito grita MENTIROSO. Clicam nos botões, que já sabem se podem.
addEventListener('keydown', e => {
  if (showing || $('#table').hidden || !$('#ov').hidden || e.target.tagName === 'INPUT') return;
  let b = null;
  if (/^(Digit|Numpad)[1-5]$/.test(e.code)) b = $(`#table .hand button:nth-child(${e.code.slice(-1)})`);
  else if (e.key === 'Enter' && !e.target.closest('.top')) b = $('#table .actions .btn:not(.liar)');
  else if (e.code === 'ShiftRight') b = $('#table .btn.liar');
  if (!b) return;
  e.preventDefault(); // o Enter num botão com foco não clica duas vezes
  b.click();
});

// ---------- Desafio: revelar cartas e roleta ----------
async function playResult(r) {
  if (cena) { // 3D: as cartas viram-se em cima da mesa e a roleta segue na cena (não se salta)
    $('#ov').hidden = true;
    cena.beginChallenge(r.caller);
    cena.react(r.caller, 'slam');
    await sleep(420); // a mão chega à mesa
    Som.play('liar');
    await sleep(500);
    await cena.reveal(
      r.cards.map(c => ({ label: CARD[c][0], icon: CARD[c][1], ok: c === r.tableCard || c === 'J', dark: c === 'J' })),
      `${nameOf(r.caller)}: «MENTIROSO!»`,
      r.lied ? `${nameOf(r.accused)} mentiu!` : `${nameOf(r.accused)} disse a verdade!`,
      r.lied, r.caller, r.accused);
    await cena.roulette(r.loser, nameOf(r.loser), r.shots, r.died);
    return;
  }
  Som.play('liar');
  await new Promise(done => { overlay2D(r, done).then(done, done); });
}

// Mesa 2D: janela por cima; «Continuar» salta o resto (skip).
async function overlay2D(r, skip) {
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
  const btn = h('button', { class: 'btn small', onclick: () => { anim++; ov.hidden = true; skip(); } }, 'Continuar');

  ov.replaceChildren(h('div', { class: 'panel ovbox' },
    h('h2', {}, `${nameOf(r.caller)}: “MENTIROSO!”`),
    h('p', {}, `${nameOf(r.accused)} disse que eram ${CARD[r.tableCard][0]} ${CARD[r.tableCard][1]}`),
    h('div', { class: 'reveal' }, cards), verdict, roulette, bang, btn));
  ov.hidden = false;

  await sleep(700);
  for (const c of cards) { if (!live()) return; Som.play('flip'); c.classList.add('open'); await sleep(350); }
  await sleep(400);
  if (!live()) return;
  verdict.textContent = r.lied ? `${nameOf(r.accused)} mentiu!` : `${nameOf(r.accused)} disse a verdade!`;
  Som.play(r.lied ? 'lie' : 'truth');
  verdict.className = `verdict ${r.lied ? 'bad' : 'ok'}`;
  await sleep(1200);
  if (!live()) return;
  roulette.hidden = false;
  Som.play('spin');
  roulette.querySelector('.cyl').classList.add('spin');
  await sleep(1800);
  if (!live()) return;
  roulette.querySelector('.cyl').classList.remove('spin');
  Som.play(r.died ? 'bang' : 'click');
  bang.textContent = r.died ? `💥 BANG! ${nameOf(r.loser)} foi ao fundo do mar.` : `Clique… ${nameOf(r.loser)} safou-se (${r.shots}/6).`;
  bang.className = `bang ${r.died ? 'dead' : 'safe'}`;
  if (r.died) ov.querySelector('.ovbox').classList.add('shake');
  await sleep(3500);
  close();
}
