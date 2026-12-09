import type { EngineNotification, Notifier } from 'meeting-room-engine';
import { Store } from '../lib/store';

export class NotificationStore implements Notifier {
  readonly items = new Store<readonly EngineNotification[]>([]);

  add(notification: EngineNotification): void {
    const current = this.items.get();
    if (!current.some(n => n.id === notification.id)) this.items.set([...current, notification]);
  }
  remove(id: string): void { this.items.set(this.items.get().filter(n => n.id !== id)); }
  clearAll(): void { this.items.set([]); }
}
