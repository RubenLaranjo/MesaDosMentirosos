# Taberna dos Mentirosos

Jogo de bluff com cartas para 2 a 6 amigos, no browser (PC ou telemóvel), sem instalar nada.
Taberna de piratas em 3D, cartas viradas para baixo e um revólver com uma bala.

## Como se joga
- Cada um recebe 5 cartas e sorteia-se a carta da mesa: Rei, Rainha ou Ás.
- Na tua vez jogas 1 a 3 cartas viradas para baixo e dizes que são a carta da mesa. Podes mentir.
- O seguinte joga também ou grita **MENTIROSO!** A Caveira vale como qualquer carta.
- Quem perde o desafio puxa o gatilho do seu revólver de 6 câmaras. O risco sobe a cada derrota.
- O último pirata vivo ganha.

Um jogador abre uma mesa e passa o código (ou o link) aos amigos.

## Correr no teu PC
Precisa do [Node.js](https://nodejs.org) 20 ou mais recente.
```
npm install
npm start
```
Abre `http://localhost:3000`. Na mesma rede, os outros entram com `http://<IP do PC>:3000`.
Para experimentar sozinho, usa «Jogar por todos» no ecrã inicial.

```
npm test   # testes das regras
```

## Pôr online
O `render.yaml` serve para alojar grátis no [Render](https://render.com) (Web Service, Node, `npm install` / `npm start`).

## Créditos
- Modelos 3D: [Pirate Kit](https://poly.pizza/bundle/Pirate-kit-0q5ulmIYqQ) e [Revolver](https://poly.pizza/m/E7IaG9TptR)
  de [Quaternius](https://quaternius.com), domínio público (CC0).
- 3D com [three.js](https://threejs.org); rede com [Socket.IO](https://socket.io).
