import { describe, expect, it } from 'vitest';

import { accountDescription } from './manual-invoice-account-terms';

describe('ce que dit la carte « Au compte »', () => {
  const debited = { means: 'sepa_debit', collectionDay: '2027-01-15', refusal: null } as const;

  it('annonce la date du prélèvement d’une facture, pas celle d’un devis', () => {
    expect(accountDescription(debited, false)).toContain('15');
    expect(accountDescription(debited, false)).toContain('avec ses autres factures');
    expect(accountDescription(debited, true)).not.toContain('15');
  });

  it('dit le refus du serveur, tel quel', () => {
    const refused = { ...debited, collectionDay: null, refusal: 'Aucun mandat.' };

    expect(accountDescription(refused, false)).toBe('Aucun mandat.');
    expect(accountDescription(refused, true)).toContain('au moment de facturer');
  });

  it('reste générale tant que le serveur n’a pas répondu', () => {
    expect(accountDescription(null, false)).toContain('prélèvement, virement ou lien de carte');
  });
});
