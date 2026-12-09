# meeting-room-engine

Motor Phaser da sala de reuniões virtual. É uma biblioteca TypeScript **sem framework de UI**: não importa Angular, React, socket.io nem LiveKit. O front injeta tudo o que o motor precisa por meio de *adapters* (portas).

Projeto irmão: [`meeting-room`](../meeting-room), o front React que consome este pacote.

## Requisitos

- Node.js e npm (desenvolvido e testado com Node 24)
- Phaser `^4.1.0` como **peer dependency**: o app que consome instala o Phaser, e o motor usa essa cópia (evita duas cópias no bundle).

## Comandos

| Comando | O que faz |
|---|---|
| `npm install` | Instala as dependências de desenvolvimento |
| `npm run build` | Gera `dist/` (ESM, CJS e `.d.ts`) com tsup |
| `npm run dev` | Build em modo watch |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Testes (Vitest) |

O front consome o **`dist/`**, então rode `npm run build` (ou `npm run dev`) depois de mudar o motor.

## Uso

```ts
import { createGame } from 'meeting-room-engine';

const game = createGame({
  parent: document.getElementById('game-container')!,
  network,        // NetworkAdapter
  voice,          // VoiceAdapter
  notifier,       // Notifier
  catalog,        // CharacterCatalog
  assetsBaseUrl: '/assets',
});

game.on('roomChanged', room => console.log(room));
game.on('stateChanged', state => console.log(state));
game.placeBomb();
await game.changeRoom('office');
game.destroy();   // chame ao desmontar
```

`createGame` devolve um `GameHandle`:

| Membro | Descrição |
|---|---|
| `placeBomb()` | Solta uma bomba, se o jogador estiver na sala do Bomberman |
| `changeRoom(room)` | Troca de mapa (e avisa o servidor) |
| `on('roomChanged' \| 'stateChanged', fn)` | Assina eventos; devolve a função de cancelar |
| `destroy()` | Encerra o jogo e libera as assinaturas |

### Preview de avatar

```ts
import { createAvatarPreview } from 'meeting-room-engine';

const preview = createAvatarPreview({ parent, assetsBaseUrl: '/assets', config, animation: 'idle' });
preview.update(novaConfig, 'walk');
preview.destroy();
```

## Adapters (portas)

Todas ficam em `src/ports/` e são exportadas pelo pacote.

| Porta | Responsabilidade |
|---|---|
| `NetworkAdapter` | Estado da sessão, eventos do servidor, `emit`, troca de sala, geração de sessão, `markReady` e `failSession` |
| `VoiceAdapter` | Participantes, volume por proximidade, microfone, aceitar e fechar compartilhamento de tela, metadados |
| `Notifier` | Pedidos interativos exibidos pela UI (ex.: "Fulano está por perto. Deseja ligar o áudio?") |
| `CharacterCatalog` | Carregar o catálogo, resolver customizações e ler o avatar salvo do usuário |

Contratos que o front deve respeitar:

- `NetworkAdapter.onStateChange` e `onConfirmedPlayer` **emitem o valor atual ao assinar** (semântica de `BehaviorSubject`).
- `NetworkAdapter.on('currentPlayers', fn)` também entrega o **último valor** a quem assina tarde.
- Escute apenas os nomes canônicos dos eventos. O servidor também emite nomes legados (`SYNC_PLAYERS`, `PLAYER_SPAWNED`, `new_player_joined`, `UPDATE_APPEARANCE`) e o motor processaria o mesmo payload várias vezes.
- O motor só chama `markReady` quando avatar, mapa e colisões estão prontos. Se o front nunca receber isso, a sessão deve falhar por timeout.

Os tipos de rede (`ServerEvents`, `ClientEvents`, `PlayerSnapshot`, `SessionState`, `JoinRequest`...) estão em `src/contracts/network.ts`.

## Assets

O motor não embute imagens. Os mapas e sprites usam URLs no formato `assets/...`, e `assetsBaseUrl` troca esse prefixo pela URL real servida pelo front (`resolveAssetUrl`). Exemplo: com `assetsBaseUrl: '/static'`, `assets/maps/x.png` vira `/static/maps/x.png`.

## Estrutura

```
src/
  index.ts          API pública
  game.ts           createGame / GameHandle
  avatarPreview.ts  createAvatarPreview
  contracts/        tipos de rede e de avatar
  ports/            interfaces dos adapters
  scenes/           MainScene, PreviewScene
  maps/             MapManager e as salas (main, meeting, office, dungeon,
                    cafeteria, football, chess, bomberman, out)
  systems/          rede, jogadores, voz por proximidade, combate, animações...
  entities/         jogadores (paper-doll)
tests/              testes com adapters falsos (tests/fakes.ts)
```

## Testes

`npm test` cobre a lógica que não depende de Phaser (sessão de rede, proximidade de voz, emitter, URLs de assets) usando adapters falsos. Cenas e mapas dependem de um navegador e são verificados rodando o front.

## Observações

- O `tsconfig` **não** usa `noUncheckedIndexedAccess`: o código foi portado do projeto Angular, que não o usa.
- O TypeScript está fixado em 5.x porque o gerador de `.d.ts` do tsup não funciona com o TypeScript 7.
- A origem do código é o projeto Angular `SHRoom` (`src/app/game`), mantido apenas como referência.
