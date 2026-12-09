# meeting-room

Sala de reuniões virtual em React, num único repositório com duas partes:

| Pasta | O que é |
|---|---|
| [`engine/`](engine) | Motor do jogo (Phaser), publicado como o pacote `meeting-room-engine`. Sem dependência de framework: rede, voz e notificações entram por adapters. |
| [`web/`](web) | Front React: UI, adapters de socket.io e LiveKit, criador de avatar. Consome o `engine/` como dependência local (`file:../engine`). |

Cada pasta tem seu próprio `package.json` e README. O backend (`SHRoom.Socket.IO`) e o front Angular de referência (`SHRoom`) ficam em repositórios à parte.

## Começando

```bash
cd engine && npm install && npm run build
cd ../web && npm install && cp .env.example .env.local && npm run dev   # http://localhost:5173
```

Ao alterar o engine, rode `npm run build` (ou `npm run dev`, em watch) em `engine/`.
