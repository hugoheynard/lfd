import { describe, expect, it } from 'vitest';

import { codeLabel, countryName, currencyName } from './iso-names';

describe('les noms ISO', () => {
  it('nomment un code connu, et se taisent sur le reste', () => {
    expect(countryName('CN')).toBe('Chine');
    expect(currencyName('USD')).toContain('dollar');
    expect(countryName('C')).toBeNull();
    expect(currencyName('usd')).toBeNull();
  });

  it('rendent le code seul sans nom', () => {
    expect(codeLabel('CN', 'Chine')).toBe('Chine (CN)');
    expect(codeLabel('QQ', null)).toBe('QQ');
  });
});
