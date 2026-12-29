import { describe, expect, it } from 'vitest';

import { renderFact, type FactInput } from '../render-fact';

/** **Les phrases du devis libre** : créé, envoyé, refusé, facturé. */

function fact(type: string, payload: Record<string, unknown>): FactInput {
  return {
    type,
    payload: { subjectLabel: 'DV-LFD-2026-000001', ...payload },
    subjectType: 'manual_quote',
    subjectId: 'quote_1',
    actorName: 'Colette Martin',
    actorType: 'staff',
  };
}

describe('le devis libre au journal', () => {
  it('dit la création, avec l’acheteur et la validité', () => {
    const sentence = renderFact(
      fact('manual_quote.created', {
        legalEntity: { id: 'e1', name: 'La Folie Douce' },
        buyerName: 'Traiteur Martin',
        totalCents: 4_220,
        validUntil: '2027-01-10',
        duplicatedFrom: null,
      }),
    ).sentence;
    expect(sentence).toMatch(
      /^Colette Martin a créé le devis « DV-LFD-2026-000001 » pour Traiteur Martin/u,
    );
    expect(sentence).toContain('La Folie Douce');
  });

  it('dit l’envoi, le refus et la facturation', () => {
    expect(
      renderFact(
        fact('manual_quote.sent', {
          buyerName: 'Traiteur Martin',
          totalCents: 4_220,
          validUntil: '2027-01-10',
          noticeSending: 'manual',
        }),
      ).sentence,
    ).toMatch(/envoi de l’e-mail manuel/iu);
    expect(
      renderFact(
        fact('manual_quote.declined', { buyerName: 'Traiteur Martin', reason: 'Trop cher' }),
      ).sentence,
    ).toContain('motif : Trop cher');
    expect(
      renderFact(
        fact('manual_quote.signed_received', {
          buyerName: 'Traiteur Martin',
          fileName: 'signe.pdf',
        }),
      ).sentence,
    ).toContain('a joint l’exemplaire signé par Traiteur Martin');
    expect(
      renderFact(
        fact('manual_quote.invoiced', {
          invoice: { id: 'inv_1', name: 'FA-LFD-2026-000003' },
          totalCents: 4_220,
        }),
      ).sentence,
    ).toContain('FA-LFD-2026-000003');
  });
});
