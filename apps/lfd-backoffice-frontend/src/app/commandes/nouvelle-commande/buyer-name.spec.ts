import { describe, expect, it } from 'vitest';

import { buyerName } from './buyer-name';

const BUYER = {
  userId: 'u1',
  firstName: 'Eva',
  lastName: 'Test',
  email: 'eva@example.test',
  role: 'admin',
} as const;

describe('buyerName', () => {
  it('nomme la personne, ou son adresse à défaut', () => {
    expect(buyerName(BUYER)).toBe('Eva Test');
    expect(buyerName({ ...BUYER, firstName: '', lastName: '' })).toBe('eva@example.test');
  });

  it('dit par quel compte principal elle a sa place', () => {
    expect(buyerName({ ...BUYER, via: { companyId: 'p1', name: 'Le Groupe' } })).toBe(
      'Eva Test, via Le Groupe',
    );
  });
});
