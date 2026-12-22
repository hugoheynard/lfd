import { describe, expect, it } from 'vitest';

import { ticketType } from '../__tests__/after-sale-fixtures';
import { promoCode } from '../__tests__/promo-fixtures';
import { type PromoDraft, promoDraftOf, promoTermsOf, windowProblem } from './promo-draft';

const TYPES = [ticketType(1000), ticketType(2000)];

function draft(change: Partial<PromoDraft> = {}): PromoDraft {
  return { ...promoDraftOf(null, TYPES), percent: 20, ticketTypeIds: ['tt_1000'], ...change };
}

describe('promo-draft', () => {
  it('ne laisse partir qu’un pourcentage entier de 1 à 99', () => {
    for (const percent of [null, 0, 12.5, 100]) {
      expect(promoTermsOf(draft({ percent }), null)).toBeNull();
    }
    expect(promoTermsOf(draft({ percent: 99 }), null)?.percentOff).toBe(99);
  });

  it('en euros, la remise part en centimes et le pourcentage saisi avant ne part pas', () => {
    expect(promoTermsOf(draft({ kind: 'amount', euros: '5,50' }), null)).toMatchObject({
      percentOff: null,
      amountOffCents: 550,
    });
    expect(promoTermsOf(draft({ kind: 'amount', euros: '0' }), null)).toBeNull();
    expect(promoTermsOf(draft({ kind: 'amount', euros: 'cinq' }), null)).toBeNull();
  });

  it('demande un tarif, et un maximum entier ou vide', () => {
    expect(promoTermsOf(draft({ ticketTypeIds: [] }), null)).toBeNull();
    expect(promoTermsOf(draft({ maxUses: 0 }), null)).toBeNull();
    expect(promoTermsOf(draft({ maxUses: null }), null)?.maxUses).toBeNull();
  });

  it('convertit l’heure de Paris en instant, été comme hiver', () => {
    const terms = promoTermsOf(
      draft({
        fromDay: '2030-01-10',
        fromTime: '12:00',
        untilDay: '2030-07-10',
        untilTime: '12:00',
      }),
      null,
    );
    expect(terms?.validFrom).toBe('2030-01-10T11:00:00.000Z');
    expect(terms?.validUntil).toBe('2030-07-10T10:00:00.000Z');
  });

  it('bloque un jour sans heure, une heure sans jour et une heure qui n’existe pas', () => {
    const dayOnly = draft({ fromDay: '2030-01-10' });
    expect(windowProblem(dayOnly, null)).toContain('Début : donnez le jour et l’heure');
    expect(promoTermsOf(dayOnly, null)).toBeNull();
    expect(windowProblem(draft({ untilTime: '12:00' }), null)).toContain('Fin : donnez');
    const missing = draft({ untilDay: '2030-03-31', untilTime: '02:30' });
    expect(windowProblem(missing, null)).toContain('n’existe pas');
    expect(promoTermsOf(missing, null)).toBeNull();
  });

  it('une borne non touchée repart à l’identique, secondes comprises ; vidée, elle s’efface', () => {
    const held = promoCode({
      validFrom: '2030-01-10T11:00:42.123Z',
      validUntil: '2030-10-27T01:30:00.000Z',
    });
    const opened = promoDraftOf(held, TYPES);
    expect(promoTermsOf(opened, held)).toMatchObject({
      validFrom: held.validFrom,
      validUntil: held.validUntil,
    });
    expect(promoTermsOf({ ...opened, untilDay: '', untilTime: '' }, held)?.validUntil).toBeNull();
  });

  it('n’ouvre pas sur un tarif que l’événement n’a plus', () => {
    const held = promoCode({ ticketTypeIds: ['tt_gone', 'tt_2000'] });
    expect(promoDraftOf(held, TYPES).ticketTypeIds).toEqual(['tt_2000']);
  });
});
