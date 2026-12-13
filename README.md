# meeting-room

Sala de reuniões virtual em React, num único repositório com duas partes:

| Pasta | O que é |
|---|---|
| [`engine/`](engine) | Motor do jogo (Phaser), publicado como o pacote `meeting-room-engine`. Sem dependência de framework: rede, voz e notificações entram por adapters. |
| [`web/`](web) | Front React: UI, adapters de socket.io e LiveKit, criador de avatar. Consome o `engine/` como dependência local (`file:../engine`). |
| [`server/`](server) | Backend Node: socket.io (estado do jogo) e emissão de token do LiveKit. Em produção também serve o build do `web/`. |

Cada pasta tem seu próprio `package.json`. O front Angular de referência (`SHRoom`) fica em repositório à parte.

## Começando

```bash
cd engine && npm install && npm run build
cd ../server && npm install && cp .env.example .env   # preencha as chaves do LiveKit
CORS_ORIGINS=http://localhost:5173 npm run dev         # http://localhost:3000
cd ../web && npm install && cp .env.example .env.local && npm run dev   # http://localhost:5173
```

Ao alterar o engine, rode `npm run build` (ou `npm run dev`, em watch) em `engine/`.

## Deploy (uma imagem Docker)

O engine vira JavaScript dentro do build do front, e o backend serve esse build. Por isso uma única imagem e um único processo bastam, com o front e a API na mesma origem (sem CORS).

```bash
cp .env.example .env      # DOMAIN, LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET
docker compose up -d --build
```

O `docker-compose.yml` sobe a aplicação e um Caddy na frente, que emite o HTTPS sozinho (necessário para microfone e compartilhamento de tela). O `DOMAIN` precisa apontar para o servidor, com as portas 80 e 443 abertas. O estado do jogo fica em memória, então rode **uma instância** só. Para usar apenas a imagem: `docker build -t meeting-room .` e `docker run -p 3000:3000 --env-file .env meeting-room`.
