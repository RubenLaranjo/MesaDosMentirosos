// Regras da Taberna dos Mentirosos. Sem rede: o servidor chama estas funções e envia view() a cada jogador.
const RANKS = ['K', 'Q', 'A'];
const JOKER = 'J';
const HAND = 5, CHAMBERS = 6, MIN_PLAYERS = 2, MAX_PLAYERS = 6;

// Até 4 jogadores: 20 cartas (6+6+6 + 2 Caveiras). 5–6: 30 cartas na mesma proporção (9+9+9 + 3).
function makeDeck(nPlayers) {
  const per = nPlayers <= 4 ? 6 : 9;
  const deck = [];
  for (const r of RANKS) for (let i = 0; i < per; i++) deck.push(r);
  for (let i = 0; i < per / 3; i++) deck.push(JOKER);
  return deck;
}

function shuffle(a, rnd) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function newGame(ids, rnd = Math.random) {
  if (ids.length < MIN_PLAYERS || ids.length > MAX_PLAYERS) throw new Error(`São precisos ${MIN_PLAYERS} a ${MAX_PLAYERS} jogadores`);
  const g = {
    rnd, round: 0, winner: null, tableCard: null, lastPlay: null, pile: 0, turn: 0,
    players: ids.map(id => ({ id, alive: true, hand: [], shots: 0, bullet: Math.floor(rnd() * CHAMBERS) })),
  };
  startRound(g, Math.floor(rnd() * ids.length));
  return g;
}

function startRound(g, starter) {
  const deck = shuffle(makeDeck(g.players.filter(p => p.alive).length), g.rnd);
  for (const p of g.players) p.hand = p.alive ? deck.splice(0, HAND) : [];
  g.tableCard = RANKS[Math.floor(g.rnd() * RANKS.length)];
  g.lastPlay = null;
  g.pile = 0;
  g.round++;
  g.turn = starter;
}

const indexOf = (g, id) => g.players.findIndex(p => p.id === id);

function nextIndex(g, from, ok) {
  const n = g.players.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n;
    if (ok(g.players[i])) return i;
  }
  return -1;
}

// Só o jogador da vez ainda tem cartas: tem de desafiar a última jogada.
const mustCall = g => !!g.lastPlay && g.players.every((p, i) => i === g.turn || !p.alive || !p.hand.length);

function checkTurn(g, id) {
  if (g.winner != null) throw new Error('O jogo acabou');
  const i = indexOf(g, id);
  if (i !== g.turn) throw new Error('Não é a tua vez');
  return i;
}

// picks = posições das cartas na mão do jogador.
function play(g, id, picks) {
  const i = checkTurn(g, id);
  if (mustCall(g)) throw new Error('Só tu tens cartas: tens de desafiar');
  const hand = g.players[i].hand;
  const set = [...new Set(picks)];
  if (set.length < 1 || set.length > 3 || set.length !== picks.length
    || set.some(k => !Number.isInteger(k) || k < 0 || k >= hand.length)) throw new Error('Escolhe 1 a 3 cartas');
  const cards = set.sort((a, b) => b - a).map(k => hand.splice(k, 1)[0]);
  g.lastPlay = { player: i, cards };
  g.pile += cards.length;
  g.turn = nextIndex(g, i, p => p.alive && p.hand.length > 0);
}

function callLiar(g, id) {
  const i = checkTurn(g, id);
  if (!g.lastPlay) throw new Error('Ainda ninguém jogou nesta ronda');
  const { player: accused, cards } = g.lastPlay;
  const lied = cards.some(c => c !== g.tableCard && c !== JOKER);
  const loser = lied ? accused : i;
  const L = g.players[loser];
  const died = L.shots === L.bullet;
  L.shots++;
  if (died) L.alive = false;
  const result = { caller: i, accused, cards, tableCard: g.tableCard, lied, loser, died, shots: L.shots };
  const alive = g.players.filter(p => p.alive);
  if (alive.length === 1) {
    g.winner = indexOf(g, alive[0].id);
    g.lastPlay = null;
  } else {
    startRound(g, died ? nextIndex(g, loser, p => p.alive) : loser);
  }
  return result;
}

// Passa a vez de quem está ausente. Se não sobra ninguém que possa desafiar a última jogada, dá cartas de novo.
function skip(g) {
  if (g.winner != null) return;
  const next = nextIndex(g, g.turn, p => p.alive && p.hand.length > 0);
  if (next === g.turn || (g.lastPlay && next === g.lastPlay.player)) startRound(g, nextIndex(g, g.turn, p => p.alive));
  else g.turn = next;
}

// Acabou o tempo de quem está ligado: joga uma carta ao acaso por ele, ou desafia se for obrigado (devolve o desafio).
function timeUp(g) {
  const p = g.players[g.turn];
  if (mustCall(g)) return callLiar(g, p.id);
  play(g, p.id, [Math.floor(g.rnd() * p.hand.length)]);
  return null;
}

// Desistir: fica eliminado e a ronda recomeça com cartas novas para os que ficam.
function quit(g, id) {
  const i = indexOf(g, id);
  if (i < 0 || g.winner != null || !g.players[i].alive) return;
  g.players[i].alive = false;
  g.players[i].hand = [];
  const alive = g.players.filter(p => p.alive);
  if (alive.length === 1) {
    g.winner = indexOf(g, alive[0].id);
    g.lastPlay = null;
  } else {
    startRound(g, i === g.turn ? nextIndex(g, i, p => p.alive) : g.turn);
  }
}

// O que um jogador pode ver: só a sua mão; nunca as mãos alheias nem as balas.
function view(g, id) {
  const me = indexOf(g, id);
  return {
    me, turn: g.turn, round: g.round, tableCard: g.tableCard, pile: g.pile, winner: g.winner,
    mustCall: mustCall(g),
    lastPlay: g.lastPlay && { player: g.lastPlay.player, count: g.lastPlay.cards.length },
    players: g.players.map(p => ({ alive: p.alive, cards: p.hand.length, shots: p.shots })),
    hand: me >= 0 ? [...g.players[me].hand] : [],
  };
}

module.exports = { RANKS, JOKER, HAND, CHAMBERS, MIN_PLAYERS, MAX_PLAYERS, makeDeck, newGame, play, callLiar, skip, timeUp, quit, view };
