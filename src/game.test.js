const test = require('node:test');
const assert = require('node:assert');
const G = require('./game');

// Jogo com mãos e balas controladas: a ronda começa no jogador 0 com a carta da mesa 'K'.
function rigged(hands, bullets = hands.map(() => 5)) {
  const g = G.newGame(hands.map((_, i) => 'p' + i));
  g.players.forEach((p, i) => { p.hand = [...hands[i]]; p.bullet = bullets[i]; });
  g.turn = 0; g.tableCard = 'K'; g.lastPlay = null;
  return g;
}

test('baralho: 20 cartas até 4 jogadores, 30 para 5-6', () => {
  const count = (d, c) => d.filter(x => x === c).length;
  const d4 = G.makeDeck(4), d6 = G.makeDeck(6);
  assert.equal(d4.length, 20); assert.equal(count(d4, 'J'), 2); assert.equal(count(d4, 'K'), 6);
  assert.equal(d6.length, 30); assert.equal(count(d6, 'J'), 3); assert.equal(count(d6, 'A'), 9);
});

test('cada jogador recebe 5 cartas; 1 a 6 jogadores fora do limite dá erro', () => {
  for (const n of [2, 4, 5, 6]) {
    const g = G.newGame(Array.from({ length: n }, (_, i) => i));
    assert.ok(g.players.every(p => p.hand.length === 5));
    assert.ok(G.RANKS.includes(g.tableCard));
  }
  assert.throws(() => G.newGame(['a']));
  assert.throws(() => G.newGame([1, 2, 3, 4, 5, 6, 7]));
});

test('jogada inválida ou fora de vez é recusada', () => {
  const g = rigged([['K', 'K', 'Q', 'A', 'J'], ['Q', 'Q', 'Q', 'A', 'A']]);
  assert.throws(() => G.play(g, 'p1', [0]), /vez/);
  assert.throws(() => G.play(g, 'p0', []));
  assert.throws(() => G.play(g, 'p0', [0, 1, 2, 3]));
  assert.throws(() => G.play(g, 'p0', [0, 0]));
  assert.throws(() => G.play(g, 'p0', [9]));
  assert.throws(() => G.callLiar(g, 'p0'), /ninguém/);
});

test('verdade com Caveira: quem desafia perde e puxa o gatilho', () => {
  const g = rigged([['K', 'J', 'Q', 'A', 'A'], ['Q', 'Q', 'Q', 'A', 'A']]);
  G.play(g, 'p0', [0, 1]);
  assert.equal(g.turn, 1);
  const r = G.callLiar(g, 'p1');
  assert.equal(r.lied, false); assert.equal(r.loser, 1); assert.equal(r.died, false);
  assert.equal(g.players[1].shots, 1);
  assert.equal(g.turn, 1, 'quem perdeu começa a ronda seguinte');
  assert.equal(g.round, 2);
});

test('mentira: quem jogou perde; bala na câmara certa elimina e dá vencedor', () => {
  const g = rigged([['Q', 'K', 'K', 'A', 'A'], ['Q', 'Q', 'Q', 'A', 'A']], [0, 5]);
  G.play(g, 'p0', [0]);
  const r = G.callLiar(g, 'p1');
  assert.equal(r.lied, true); assert.equal(r.loser, 0); assert.equal(r.died, true);
  assert.equal(g.winner, 1);
  assert.throws(() => G.play(g, 'p1', [0]), /acabou/);
});

test('eliminado com 3 jogadores: começa o seguinte vivo e o baralho é refeito', () => {
  const g = rigged([['Q', 'K', 'K', 'A', 'A'], ['K', 'K', 'K', 'A', 'A'], ['A', 'A', 'A', 'Q', 'Q']], [0, 5, 5]);
  G.play(g, 'p0', [0]);
  G.callLiar(g, 'p1');
  assert.equal(g.winner, null);
  assert.equal(g.turn, 1);
  assert.equal(g.players[0].hand.length, 0);
  assert.equal(g.players[1].hand.length, 5);
});

test('quem fica sem cartas é saltado; o último com cartas é obrigado a desafiar', () => {
  const g = rigged([['K', 'K', 'K', 'Q', 'Q'], ['K', 'A'], ['A', 'A', 'A', 'A', 'A']]);
  G.play(g, 'p0', [0]);        // p0 fica com 4
  G.play(g, 'p1', [0, 1]);     // p1 fica sem cartas
  G.play(g, 'p2', [0, 1, 2]);  // p2 fica com 2
  assert.equal(g.turn, 0, 'p1 é saltado');
  G.play(g, 'p0', [0, 1, 2]);  // p0 fica com 1
  G.play(g, 'p2', [0, 1]);     // p2 sem cartas: só p0 tem
  assert.equal(g.turn, 0);
  assert.equal(G.view(g, 'p0').mustCall, true);
  assert.throws(() => G.play(g, 'p0', [0]), /desafiar/);
  const r = G.callLiar(g, 'p0');
  assert.equal(r.accused, 2); assert.equal(r.lied, true);
});

test('o risco sobe: com a bala na 6.ª câmara aguenta 5 derrotas', () => {
  const g = rigged([['K', 'K', 'K', 'K', 'K'], ['Q', 'Q', 'Q', 'Q', 'Q']], [5, 5]);
  for (let k = 1; k <= 6; k++) {
    g.players[0].hand = ['K', 'K', 'K', 'K', 'K']; g.turn = 0; g.lastPlay = null; g.tableCard = 'K';
    G.play(g, 'p0', [0]);
    const r = G.callLiar(g, 'p1');
    assert.equal(r.shots, k);
    assert.equal(r.died, k === 6);
  }
  assert.equal(g.winner, 0);
});

test('ausente: passa a vez e a última jogada continua por desafiar', () => {
  const g = rigged([['Q', 'K'], ['K', 'K'], ['A', 'A']]);
  G.play(g, 'p0', [0]);
  G.skip(g);
  assert.equal(g.turn, 2); assert.equal(g.round, 1);
  assert.equal(G.callLiar(g, 'p2').accused, 0);
});

test('ausente: ninguém se desafia a si próprio nem fica preso, começa ronda nova', () => {
  const two = rigged([['K', 'K'], ['K', 'K']]);
  G.play(two, 'p0', [0]);
  G.skip(two); // voltaria a p0, que fez a última jogada
  assert.equal(two.round, 2); assert.equal(two.turn, 0); assert.equal(two.lastPlay, null);

  const must = rigged([['K'], ['K', 'K'], []]);
  G.play(must, 'p0', [0]);
  assert.equal(G.view(must, 'p1').mustCall, true);
  G.skip(must); // só p1 tinha cartas
  assert.equal(must.round, 2); assert.equal(must.turn, 2);
});

test('acabou o tempo: joga uma carta, ou desafia quando é obrigado', () => {
  const g = rigged([['K', 'K'], ['Q']]);
  assert.equal(G.timeUp(g), null);
  assert.equal(g.players[0].hand.length, 1); assert.equal(g.pile, 1); assert.equal(g.turn, 1);
  G.play(g, 'p1', [0]); // p1 sem cartas: p0 é obrigado
  const r = G.timeUp(g);
  assert.equal(r.caller, 0); assert.equal(r.lied, true);
});

test('desistir: elimina, recomeça a ronda e o último que fica ganha', () => {
  const g = rigged([['K', 'K'], ['K', 'K'], ['A', 'A']]);
  G.play(g, 'p0', [0]);
  G.quit(g, 'p0'); // não é a vez dele
  assert.equal(g.turn, 1); assert.equal(g.round, 2); assert.equal(g.lastPlay, null);
  assert.equal(g.players[0].hand.length, 0);
  G.quit(g, 'p0'); // repetido não faz nada
  assert.equal(g.round, 2);
  G.quit(g, 'p1'); // era a vez dele
  assert.equal(g.winner, 2);
  G.quit(g, 'p2');
  assert.equal(g.winner, 2);
});

test('view só mostra a minha mão e nunca as balas', () => {
  const g = G.newGame(['a', 'b', 'c']);
  const v = G.view(g, 'b');
  assert.deepEqual(v.hand, g.players[1].hand);
  const json = JSON.stringify(v);
  assert.ok(!json.includes('bullet'));
  assert.ok(v.players.every(p => !('hand' in p) && !('id' in p)));
});
