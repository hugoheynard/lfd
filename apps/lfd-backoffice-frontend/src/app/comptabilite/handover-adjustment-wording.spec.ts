import { describe, expect, it } from 'vitest';

import { eachOnPlannedDaySentence } from '../commandes/rattrapages/handover-batch-wording';
import { receptionBuyersOf, receptionSentence } from './handover-adjustment-wording';

const pro = { companyId: 'co_1' };
const retail = { companyId: null };

/** La phrase d'avant l'enregistrement : une facture pour un pro, une vente pour un particulier. */
describe('la phrase du jour de réception', () => {
  it('un particulier : sa vente porte le jour, aucune facture n’est annoncée', () => {
    const buyers = receptionBuyersOf([retail]);
    for (const text of [
      receptionSentence('2026-12-03', buyers),
      eachOnPlannedDaySentence(buyers),
    ]) {
      expect(text).toContain('vente portera ce jour');
      expect(text).not.toContain('facture');
      expect(text).toContain('Ce jour ne pourra plus changer.');
    }
  });

  it('un lot mêlé dit les deux', () => {
    const buyers = receptionBuyersOf([pro, retail]);
    expect(buyers).toBe('mixed');
    for (const text of [
      receptionSentence('2026-12-03', buyers),
      eachOnPlannedDaySentence(buyers),
    ]) {
      expect(text).toContain('facture');
      expect(text).toContain('vente portera ce jour');
    }
  });

  it('des pros seuls : la facture', () => {
    expect(receptionBuyersOf([pro, pro])).toBe('pro');
  });
});
