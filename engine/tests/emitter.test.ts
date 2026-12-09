import { describe, expect, it, vi } from 'vitest';
import { Emitter } from '../src/emitter';

describe('Emitter', () => {
  it('entrega eventos e permite cancelar a assinatura', () => {
    const e = new Emitter<{ a: number }>(); const fn = vi.fn();
    const off = e.on('a', fn);
    e.emit('a', 1); off(); e.emit('a', 2);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith(1);
  });
});
