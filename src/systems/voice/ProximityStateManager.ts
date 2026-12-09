import { NotificationFactory } from '../../ports';
import type { Notifier, VoiceAdapter } from '../../ports';

export class ProximityStateManager {
    private readonly inRange = new Set<string>();
    private readonly screenRequested = new Set<string>();
    constructor(private voice: VoiceAdapter, private notifications: Notifier) { }

    update(identity: string, name: string, nearby: boolean): void {
        if (!nearby) {
            if (this.inRange.delete(identity)) {
                this.notifications.remove(`voice-${identity}`);
                this.notifications.remove(`screen-${identity}`);
                this.voice.closeAcceptedScreenShare(identity);
            }
            this.screenRequested.delete(identity);
            return;
        }
        if (!this.inRange.has(identity)) {
            this.inRange.add(identity);
            if (!this.voice.isMicrophoneEnabled()) {
                this.notifications.add({
                    ...NotificationFactory.voiceRequest(identity, () => {
                        if (!this.inRange.has(identity)) return;
                        void this.voice.enableMicrophone().then(() => {
                            this.notifications.remove(`voice-${identity}`);
                        }).catch(() => undefined);
                    }, () => this.notifications.remove(`voice-${identity}`)),
                    message: `${name} está por perto. Deseja ligar o áudio?`
                });
            }
        }
        const sharing = this.voice.getParticipant(identity)?.isScreenShareEnabled === true;
        if (sharing && !this.screenRequested.has(identity)) {
            this.screenRequested.add(identity);
            this.notifications.add({
                ...NotificationFactory.screenShareRequest(identity, () => {
                    if (this.inRange.has(identity)) this.voice.acceptScreenShare(identity);
                    this.notifications.remove(`screen-${identity}`);
                }, () => this.notifications.remove(`screen-${identity}`)),
                message: `${name} está compartilhando a tela. Deseja assistir?`
            });
        } else if (!sharing && this.screenRequested.delete(identity)) {
            this.notifications.remove(`screen-${identity}`);
            this.voice.closeAcceptedScreenShare(identity);
        }
    }
    dispose(): void {
        for (const identity of [...this.inRange]) this.update(identity, identity, false);
        this.screenRequested.clear();
    }
}
