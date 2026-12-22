// Servidor: serve a página e gere as mesas. É ele que guarda as cartas; cada jogador só recebe a sua vista.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const { Server } = require('socket.io');
const G = require('./game');

const ROOT = path.join(__dirname, '..');
// Pastas servidas: /three/ = biblioteca 3D (só o que está em node_modules/three), o resto = public/.
const DIRS = [['/three/', path.join(ROOT, 'node_modules', 'three')], ['/', path.join(ROOT, 'public')]];
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.glb': 'model/gltf-binary',
};
const EMPTY_ROOM_MS = 10 * 60 * 1000;
const AWAY_MS = 30 * 1000;    // tempo para voltar antes de perder a vez
const TURN_MS = 45 * 1000;    // tempo para jogar
const SHOW_MS = 12 * 1000;    // somado depois de um desafio: a página está a mostrar as cartas e a roleta
const BACK_MS = 10 * 1000;    // tempo mínimo para quem volta à mesa na sua vez
const MIN_SKIP_MS = 3 * 1000; // quem já está fora há mais tempo passa a vez ao fim disto

function notFound(res) { res.writeHead(404); res.end('Não encontrado'); }

// Só ficheiros dos tipos acima e dentro das pastas servidas (nada de ../ para fora).
const server = http.createServer((req, res) => {
  let url;
  try { url = decodeURIComponent(req.url.split('?')[0]); } catch { return notFound(res); }
  if (url === '/') url = '/index.html';
  const [prefix, dir] = DIRS.find(([p]) => url.startsWith(p));
  const file = path.resolve(dir, '.' + url.slice(prefix.length - 1));
  const type = TYPES[path.extname(file)];
  if (!type || !file.startsWith(dir + path.sep)) return notFound(res);
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return notFound(res);
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  });
});
const io = new Server(server);

const rooms = new Map(); // código -> { code, seats: [{ token, name, socket, leftAt }], game, result, n, timer, turnTimer, turnKey, shownN, deadline }

function newCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c;
  do c = Array.from({ length: 4 }, () => abc[Math.floor(Math.random() * abc.length)]).join('');
  while (rooms.has(c));
  return c;
}

function cleanName(name) {
  const n = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 16);
  if (!n) throw new Error('Escreve o teu nome');
  return n;
}

const hostIndex = room => room.seats.findIndex(s => s.socket);

// Relógio da vez: a quem está ausente passa a vez; a quem está ligado e não joga, joga-se por ele.
// Só com algum jogador vivo ligado, senão ninguém joga.
function armTurn(room) {
  clearTimeout(room.turnTimer);
  const g = room.game;
  if (!g || g.winner != null || !g.players.some((p, i) => p.alive && room.seats[i].socket)) return;
  const key = `${g.round}:${g.turn}:${g.pile}`; // muda a cada jogada; entradas e saídas não dão tempo extra
  if (key !== room.turnKey) {
    const n = room.result ? room.result.n : 0;
    room.deadline = Date.now() + TURN_MS + (n !== room.shownN ? SHOW_MS : 0);
    room.turnKey = key;
    room.shownN = n;
  }
  const seat = room.seats[g.turn];
  if (!seat.socket) {
    room.turnTimer = setTimeout(() => { G.skip(g); send(room); }, Math.max(MIN_SKIP_MS, seat.leftAt + AWAY_MS - Date.now()));
    return;
  }
  room.turnTimer = setTimeout(() => {
    const r = G.timeUp(g);
    if (r) room.result = { ...r, n: ++room.n };
    io.to(seat.socket).emit('timeup');
    send(room);
  }, Math.max(0, room.deadline - Date.now()));
}

function send(room) {
  armTurn(room);
  const host = hostIndex(room);
  room.seats.forEach((s, i) => {
    if (!s.socket) return;
    io.to(s.socket).emit('state', {
      code: room.code, me: i, isHost: i === host,
      seats: room.seats.map(x => ({ name: x.name, online: !!x.socket })),
      game: room.game && G.view(room.game, s.token),
      result: room.result,
      timeLeft: room.game && room.seats[room.game.turn].socket ? Math.max(0, room.deadline - Date.now()) : null,
    });
  });
}

function emptyCheck(room) {
  if (hostIndex(room) >= 0) return;
  clearTimeout(room.timer);
  room.timer = setTimeout(() => { if (hostIndex(room) < 0) rooms.delete(room.code); }, EMPTY_ROOM_MS);
}

io.on('connection', socket => {
  socket.data = {};

  // Cada pedido responde { error } ou o resultado; os erros das regras chegam ao jogador como texto.
  const on = (ev, fn) => socket.on(ev, (data, ack) => {
    if (typeof ack !== 'function') ack = () => {};
    try { ack(fn(data && typeof data === 'object' ? data : {}) || {}); }
    catch (e) { ack({ error: e.message }); }
  });

  function mine() {
    const room = rooms.get(socket.data.code);
    const i = room ? room.seats.findIndex(s => s.token === socket.data.token) : -1;
    if (i < 0) throw new Error('Não estás em nenhuma mesa');
    return { room, i, seat: room.seats[i] };
  }

  function inGame() {
    const m = mine();
    if (!m.room.game) throw new Error('O jogo ainda não começou');
    return m;
  }

  function sit(room, token) {
    leave();
    socket.data = { code: room.code, token };
    room.seats.find(s => s.token === token).socket = socket.id;
    clearTimeout(room.timer);
    if (room.game && room.seats[room.game.turn].token === token) room.deadline = Math.max(room.deadline, Date.now() + BACK_MS);
    send(room);
    return { code: room.code, token };
  }

  function join(room, name) {
    name = cleanName(name);
    if (room.game) throw new Error('O jogo já começou nesta mesa');
    if (room.seats.length >= G.MAX_PLAYERS) throw new Error('A mesa está cheia');
    if (room.seats.some(s => s.name.toLowerCase() === name.toLowerCase())) throw new Error('Esse nome já está à mesa');
    const token = randomUUID();
    room.seats.push({ token, name, socket: null });
    return sit(room, token);
  }

  // Quem sai mantém o lugar (pode voltar com o token); as mesas vazias apagam-se ao fim de 10 min.
  function leave() {
    const room = rooms.get(socket.data.code);
    const seat = room && room.seats.find(s => s.token === socket.data.token);
    socket.data = {};
    if (!seat || seat.socket !== socket.id) return;
    seat.socket = null;
    seat.leftAt = Date.now();
    emptyCheck(room);
    send(room);
  }

  on('create', ({ name }) => {
    cleanName(name);
    const room = { code: newCode(), seats: [], game: null, result: null, n: 0, timer: null };
    rooms.set(room.code, room);
    return join(room, name);
  });

  on('join', ({ code, name }) => {
    const room = rooms.get(String(code || '').trim().toUpperCase());
    if (!room) throw new Error('Mesa não encontrada');
    return join(room, name);
  });

  on('rejoin', ({ code, token }) => {
    const room = rooms.get(String(code || ''));
    if (!room || !room.seats.some(s => s.token === token)) throw new Error('Essa mesa já não existe');
    return sit(room, token);
  });

  // Sair de vez: a meio do jogo desiste (o lugar fica até ao fim da partida); na sala de espera liberta o lugar.
  on('quit', () => {
    const { room, seat } = mine();
    if (room.game) G.quit(room.game, seat.token);
    else room.seats = room.seats.filter(s => s !== seat);
    seat.socket = null;
    seat.leftAt = Date.now();
    socket.data = {};
    emptyCheck(room);
    send(room);
  });

  on('start', () => {
    const { room, i } = mine();
    if (i !== hostIndex(room)) throw new Error('Só o anfitrião pode começar');
    if (room.game) throw new Error('O jogo já começou');
    const seats = room.seats.filter(s => s.socket); // quem saiu da sala de espera fica de fora
    room.game = G.newGame(seats.map(s => s.token));
    room.seats = seats;
    room.result = null;
    room.turnKey = null;
    room.shownN = 0;
    send(room);
  });

  on('play', ({ picks }) => {
    const { room, seat } = inGame();
    G.play(room.game, seat.token, Array.isArray(picks) ? picks : []);
    send(room);
  });

  on('liar', () => {
    const { room, seat } = inGame();
    room.result = { ...G.callLiar(room.game, seat.token), n: ++room.n };
    send(room);
  });

  on('again', () => {
    const { room } = inGame();
    if (room.game.winner == null) throw new Error('O jogo ainda não acabou');
    room.game = null;
    room.result = null;
    room.seats = room.seats.filter(s => s.socket);
    send(room);
  });

  socket.on('disconnect', leave);
});

const PORT = Number(process.env.PORT) || 3000;
server.listen(PORT, () => console.log(`Taberna dos Mentirosos em http://localhost:${PORT}`));
