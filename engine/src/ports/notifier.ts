/** Pedido interativo que o motor quer mostrar ao usuário (a UI decide como). */
export interface EngineNotification {
  id: string;
  message: string;
  onAccept: () => void;
  onDecline: () => void;
}

export interface Notifier {
  add(notification: EngineNotification): void;
  remove(id: string): void;
  clearAll(): void;
}

export const NotificationFactory = {
  voiceRequest(identity: string, onAccept: () => void, onDecline: () => void): EngineNotification {
    return { id: `voice-${identity}`, message: `${identity} está por perto. Deseja ligar o áudio?`, onAccept, onDecline };
  },
  screenShareRequest(identity: string, onAccept: () => void, onDecline: () => void): EngineNotification {
    return { id: `screen-${identity}`, message: `${identity} está compartilhando a tela. Deseja assistir?`, onAccept, onDecline };
  },
};
