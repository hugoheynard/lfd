import { describe, expect, it } from 'vitest';

import { priceCentsOf, priceLabel } from './price-input';

describe('priceCentsOf', () => {
  it('lit des euros en centimes, virgule ou point', () => {
    expect(priceCentsOf('24,90')).toBe(2490);
    expect(priceCentsOf('24.9')).toBe(2490);
  });

  it('accepte 0 € : un goodie offert a un prix', () => {
    expect(priceCentsOf('0')).toBe(0);
  });

  it('refuse plus fin que le centime et l’illisible', () => {
    expect(priceCentsOf('12,345')).toBeNull();
    expect(priceCentsOf('douze')).toBeNull();
    expect(priceCentsOf('')).toBeNull();
  });
});

describe('priceLabel', () => {
  it('dit l’absence de prix', () => {
    expect(priceLabel(null)).toBe('Sans prix');
    expect(priceLabel(2490)).toContain('24,90');
  });
});
