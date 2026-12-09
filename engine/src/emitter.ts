import type { Unsubscribe } from './ports';

/** Emitter tipado mínimo; substitui RxJS na API pública do motor. */
export class Emitter<Events extends Record<string, unknown>> {
  private handlers = new Map<keyof Events, Set<(data: never) => void>>();

  on<K extends keyof Events>(event: K, handler: (data: Events[K]) => void): Unsubscribe {
    const set = this.handlers.get(event) ?? new Set();
    set.add(handler as (data: never) => void);
    this.handlers.set(event, set);
    return () => { set.delete(handler as (data: never) => void); };
  }

  emit<K extends keyof Events>(event: K, data: Events[K]): void {
    this.handlers.get(event)?.forEach(h => (h as (d: Events[K]) => void)(data));
  }

  clear(): void { this.handlers.clear(); }
}
