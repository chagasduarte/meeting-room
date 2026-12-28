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

## Deploy (uma imagem Docker + túnel da Cloudflare)

O engine vira JavaScript dentro do build do front, e o backend serve esse build. Por isso uma única imagem e um único processo bastam, com front e API na mesma origem (sem CORS).

**Publicação:** cada push na `main` roda o CI (`.github/workflows/ci-cd.yml`), que testa e publica `ghcr.io/chagasduarte/meeting-room:latest`.

**No servidor** (mesmo padrão dos outros projetos):
```bash
mkdir -p ~/apps/meeting-room && cd ~/apps/meeting-room
# copie docker-compose.yml e crie o .env a partir do .env.example
docker login ghcr.io -u chagasduarte      # token com read:packages (o pacote nasce privado)
docker compose up -d
curl localhost:8081/api/health            # {"status":"ok",...}
```
Aponte o túnel da Cloudflare (Public Hostname) para `http://localhost:8081`. O HTTPS é da Cloudflare, o que libera microfone e tela compartilhada. O Watchtower atualiza a imagem sozinho. Para testar o build localmente: `docker build -t meeting-room .`.
