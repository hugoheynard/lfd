import { describe, expect, it } from 'vitest';

import {
  EMPTY_GIFT_OFFER,
  giftOfferDraftOf,
  type GiftOfferDraft,
  readGiftOffer,
  sameGiftOffer,
} from '../gift-offer-draft';
import { giftOffer } from '../gift-offer.testing';

const FILLED: GiftOfferDraft = {
  itemSku: 'CIDRE-02',
  rule: 'per_item',
  orderLimit: 500,
  maxGifts: null,
  audience: 'public',
  operationKey: 'noel-2026',
  startDay: '2026-12-26',
  startTime: '06:30',
  endless: false,
  endDay: '2027-07-10',
  endTime: '19:00',
};

const problemOf = (draft: GiftOfferDraft): string | null => {
  const reading = readGiftOffer(draft, null);
  return reading.ok ? null : reading.problem;
};

describe('la saisie d’une offre cadeau', () => {
  it('convertit l’heure de Paris, hiver comme été', () => {
    expect(readGiftOffer(FILLED, null)).toEqual({
      ok: true,
      payload: {
        itemSku: 'CIDRE-02',
        rule: 'per_item',
        orderLimit: 500,
        maxGifts: null,
        audience: 'public',
        operationKey: 'noel-2026',
        startsAt: '2026-12-26T05:30:00.000Z',
        endsAt: '2027-07-10T17:00:00.000Z',
      },
    });
  });

  it('« sans fin » part à null, même si une fin reste saisie', () => {
    const reading = readGiftOffer({ ...FILLED, endless: true }, null);
    expect(reading.ok && reading.payload.endsAt).toBeNull();
  });

  it('dit ce qui manque, champ après champ', () => {
    expect(problemOf(EMPTY_GIFT_OFFER)).toContain("l'article offert");
    expect(problemOf({ ...FILLED, rule: null })).toContain('combien de cadeaux');
    expect(problemOf({ ...FILLED, orderLimit: null })).toContain('nombre de commandes');
    expect(problemOf({ ...FILLED, audience: null })).toContain('clientèle');
    expect(problemOf({ ...FILLED, operationKey: null })).toContain("l'opération");
    expect(problemOf({ ...FILLED, startTime: '' })).toContain('début');
    expect(problemOf({ ...FILLED, endDay: '', endTime: '' })).toContain('Sans fin');
    expect(problemOf({ ...FILLED, endTime: '' })).toContain('fin');
  });

  it('refuse une heure qui n’existe pas à Paris', () => {
    expect(problemOf({ ...FILLED, startDay: '2027-03-28', startTime: '02:30' })).toContain(
      "n'existe pas à Paris",
    );
  });

  it('une date non retouchée repart telle quelle, secondes comprises', () => {
    const offer = giftOffer();
    const draft = giftOfferDraftOf(offer);
    const same = readGiftOffer({ ...draft, orderLimit: 600 }, offer);
    expect(same.ok && same.payload.startsAt).toBe('2026-12-26T05:30:12.000Z');
    const moved = readGiftOffer({ ...draft, startTime: '07:00' }, offer);
    expect(moved.ok && moved.payload.startsAt).toBe('2026-12-26T06:00:00.000Z');
  });

  it('sait si quelque chose a changé', () => {
    const draft = giftOfferDraftOf(giftOffer());
    expect(sameGiftOffer(draft, { ...draft })).toBe(true);
    expect(sameGiftOffer(draft, { ...draft, maxGifts: 10 })).toBe(false);
  });
});
