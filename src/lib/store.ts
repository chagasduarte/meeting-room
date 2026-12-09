/** Valor observável mínimo, compatível com useSyncExternalStore (equivalente a um BehaviorSubject). */
export class Store<T> {
  private listeners = new Set<() => void>();
  constructor(private value: T) {}

  get = (): T => this.value;

  set(value: T): void {
    if (Object.is(this.value, value)) return;
    this.value = value;
    this.listeners.forEach(l => l());
  }

  /** Para useSyncExternalStore: não emite ao assinar. */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  /** Semântica de BehaviorSubject: emite o valor atual ao assinar. */
  watch(handler: (value: T) => void): () => void {
    handler(this.value);
    return this.subscribe(() => handler(this.value));
  }
}
