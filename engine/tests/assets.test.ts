import { describe, expect, it } from 'vitest';
import { resolveAssetUrl } from '../src/assets';

describe('resolveAssetUrl', () => {
  it('troca o prefixo assets/ pela base', () => {
    expect(resolveAssetUrl('/static', 'assets/maps/a.png')).toBe('/static/maps/a.png');
    expect(resolveAssetUrl('/static/', 'assets/maps/a.png')).toBe('/static/maps/a.png');
  });
  it('mantém URLs absolutas e fora do prefixo', () => {
    expect(resolveAssetUrl('/static', 'https://cdn/x.png')).toBe('https://cdn/x.png');
    expect(resolveAssetUrl('/static', '/abs/x.png')).toBe('/abs/x.png');
  });
});
