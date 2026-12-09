import { io } from 'socket.io-client';
import { config } from './config';
import { AvatarStore } from './avatar/AvatarStore';
import { CharacterCatalogProvider } from './catalog/CharacterCatalogProvider';
import { LivekitClient } from './media/LivekitClient';
import { NotificationStore } from './notifications/NotificationStore';
import { SessionClient } from './session/SessionClient';

/** Composição das dependências do app; os adapters são passados ao motor em GameCanvas. */
export function createServices() {
  const media = new LivekitClient({ tokenUrl: `${config.socketUrl}/api/livekit/token`, livekitUrl: config.livekitUrl });
  const session = new SessionClient({
    socket: io(config.socketUrl, { autoConnect: false }),
    media,
    socketUrl: config.socketUrl,
    storage: window.sessionStorage,
  });
  const notifications = new NotificationStore();
  const catalog = new CharacterCatalogProvider(`${config.assetsBaseUrl}/character-catalog.json`, window.localStorage);
  const avatar = new AvatarStore(media, window.localStorage);
  avatar.start();
  return { session, media, notifications, catalog, avatar };
}

export type Services = ReturnType<typeof createServices>;

let instance: Services | undefined;

/** Singleton do app: o StrictMode invoca inicializadores duas vezes, e não queremos dois sockets. */
export function getServices(): Services {
  return instance ??= createServices();
}
