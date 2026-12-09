# meeting-room

Front-end React da sala de reuniões virtual: mapa 2D com jogadores em tempo real (socket.io), voz e compartilhamento de tela por proximidade (LiveKit) e criador de avatar. O jogo roda no [`meeting-room-engine`](../meeting-room-engine) (Phaser); este app cuida da UI e dos adapters de rede e de mídia.

Substitui o front Angular (`SHRoom`), que fica como referência.

## Requisitos

- Node.js e npm (desenvolvido e testado com Node 24)
- O repositório [`meeting-room-engine`](../meeting-room-engine) clonado **ao lado** deste (`../meeting-room-engine`)
- O backend `SHRoom.Socket.IO` rodando (socket.io e emissão de token do LiveKit)

## Como rodar

```bash
# 1. Construir o engine (o app consome o dist/ dele)
cd ../meeting-room-engine
npm install && npm run build

# 2. Instalar e iniciar o front
cd ../meeting-room
npm install
cp .env.example .env.local   # ajuste se necessário
npm run dev                  # http://localhost:5173
```

> O `package.json` aponta para `"meeting-room-engine": "file:../meeting-room-engine"`, e o `npm install` cria um link para essa pasta. Ao mudar o engine, rode `npm run build` (ou `npm run dev`, em watch) nele.

### Backend e CORS

O backend só aceita origens listadas em `CORS_ORIGINS` (padrão: `http://localhost:4200` e os domínios de produção do Angular). Para o React em desenvolvimento, inclua a porta do Vite:

```bash
cd ../SHRoom.Socket.IO
CORS_ORIGINS=http://localhost:5173 npm run dev
```

O backend precisa do `.env` com as chaves do LiveKit (`LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`).

## Variáveis de ambiente

| Variável | Padrão | Descrição |
|---|---|---|
| `VITE_SOCKET_URL` | `http://localhost:3000` | URL do backend (socket.io e `/api/livekit/token`) |
| `VITE_LIVEKIT_URL` | `wss://shroom-kt2956hu.livekit.cloud` | Servidor LiveKit (WebSocket) |

São lidas em build, então reinicie o `npm run dev` ao mudar. Em produção defina-as no build.

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Servidor de desenvolvimento (porta 5173) |
| `npm run build` | Checa os tipos e gera `dist/` |
| `npm run preview` | Serve o build gerado |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Testes (Vitest) |

## Estrutura

```
src/
  services.ts           composição das dependências (singleton)
  session/              SessionClient: sessão socket.io (NetworkAdapter do motor)
  media/                LivekitClient: voz, tela e metadados (VoiceAdapter)
  avatar/               criador de avatar, modelo puro e AvatarStore
  catalog/              catálogo de personagens e resolução de customização
  notifications/        NotificationStore (Notifier do motor)
  components/           GameCanvas, GameScreen, VideoWindow, Notifications
  lib/, hooks/          Store/Emitter mínimos e useStore (useSyncExternalStore)
public/assets/          sprites, mapas e character-catalog.json
tests/                  sessão, modelo do criador e AvatarStore
```

### Como o app e o motor se conectam

`GameCanvas` chama `createGame` com os adapters do app:

| Motor espera | Este app fornece |
|---|---|
| `NetworkAdapter` | `SessionClient` |
| `VoiceAdapter` | `LivekitClient` |
| `Notifier` | `NotificationStore` |
| `CharacterCatalog` | `CharacterCatalogProvider` |

O estado de UI (sessão, sala, microfone, telas) vive em `Store`s e entra nos componentes com `useStore`. O motor não conhece o React.

## Fluxo da aplicação

1. **Criador de avatar** (`state: idle`): escolhe gênero e camadas, vê o preview e informa o nome. O avatar é salvo em `localStorage` (`user_avatar_config`) e publicado nos metadados do LiveKit.
2. **Entrar** (`joining`): `SessionClient.joinGame` envia o pedido; o servidor confirma e o motor carrega avatar e mapa, depois chama `markReady` (`active`).
3. **Jogo** (`active`): HUD com microfone, tela, sala atual e sair. Perto de outro jogador aparece o pedido para ligar o áudio; se ele compartilha a tela, o pedido de assistir.
4. **Recarregar a página** restaura a sessão (credenciais em `sessionStorage`, janela de reconexão de 30 s).

## Assets

`public/assets` foi copiado do projeto Angular (`SHRoom/src/assets`). O `character-catalog.json` é gerado lá por `generate-catalog.js`; se adicionar personagens, gere o catálogo de novo e copie.

## Testes

`npm test` cobre a máquina de estados da sessão (com socket falso), o modelo do criador de avatar (com o catálogo real) e o `AvatarStore`. A integração com o motor e o backend foi verificada num Chrome headless; não há suíte E2E no repositório.

## Observações

- **StrictMode:** o app roda em `StrictMode`, que monta efeitos duas vezes em desenvolvimento. `GameCanvas` destrói e recria o jogo com segurança, e os serviços são um singleton para não abrir dois sockets.
- **`window.__game`:** apenas em modo dev, o handle do motor é exposto em `window.__game` para testes automatizados. Não existe no build de produção.
- **Phaser e React duplicados:** como o engine é ligado por link, o `vite.config.ts` usa `resolve.dedupe` para `phaser`, `react` e `react-dom`. Se aparecer erro de duas cópias, confira isso.
- **Bundle:** cerca de 2,3 MB, em grande parte o Phaser.
