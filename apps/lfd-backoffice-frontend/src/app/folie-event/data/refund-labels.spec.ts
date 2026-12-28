import { describe, expect, it } from 'vitest';

import { counted } from './refund-labels';

describe('counted', () => {
  it('accorde le nom au nombre, zéro au singulier', () => {
    expect(counted(0, 'commande')).toBe('0 commande');
    expect(counted(1, 'commande')).toBe('1 commande');
    expect(counted(1200, 'commande').replace(/\s/gu, ' ')).toBe('1 200 commandes');
  });
});
