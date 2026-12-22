import { describe, expect, it } from 'vitest';

import { countryOptions } from './country-options';

describe('countryOptions', () => {
  it('rend les 249 pays, sans doublon, France en tête, nommés en français', () => {
    const options = countryOptions();
    expect(options).toHaveLength(249);
    expect(new Set(options.map(({ value }) => value)).size).toBe(249);
    expect(options[0]).toEqual({ value: 'FR', label: 'France' });
    expect(options.find(({ value }) => value === 'BE')?.label).toBe('Belgique');
  });
});
