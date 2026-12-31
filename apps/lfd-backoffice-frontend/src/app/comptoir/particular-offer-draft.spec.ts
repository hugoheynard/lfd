import { describe, expect, it } from 'vitest';

import type { FulfillmentChoice } from '../commandes/nouvelle-commande/acheminement-commande/acheminement-commande';
import {
  mayDeliverParticular,
  ParticularOfferDraft,
  particularEstimateBodyOf,
  type ParticularOrderChoice,
} from './particular-offer-draft';

const PICKUP: FulfillmentChoice = {
  method: 'pickup',
  pickupAddressId: 'p1',
  deliveryAddress: null,
  saveToBook: false,
  window: { start: '08:00', end: '09:00' },
  issue: null,
};
const DELIVERY: FulfillmentChoice = {
  method: 'delivery',
  pickupAddressId: null,
  deliveryAddress: {
    label: '',
    ligne1: '1 rue des Lilas',
    ligne2: '',
    codePostal: '75011',
    ville: 'Paris',
    pays: 'France',
  },
  saveToBook: false,
  window: { start: '09:00', end: '11:00' },
  issue: null,
};
const LINES = [{ sku: 'S1', quantity: 2 }];
const choice = (over: Partial<ParticularOrderChoice> = {}): ParticularOrderChoice => ({
  buyerUserId: 'u1',
  fulfillment: PICKUP,
  requestedDate: '2026-12-01',
  note: '',
  origin: 'commercial',
  ...over,
});
const REASON = { nature: 'tasting', note: 'Dégustation', notifyCustomer: false } as const;

describe('particularEstimateBodyOf', () => {
  it('offrir la commande change de route ; un motif incomplet ne part pas', () => {
    const offered = particularEstimateBodyOf(choice(), { kind: 'order', reason: REASON }, LINES);
    expect(offered).toMatchObject({ offered: true, payload: { offer: REASON } });

    const unsaid = particularEstimateBodyOf(choice(), { kind: 'order', reason: null }, LINES);
    expect(unsaid?.offered).toBe(true);
    expect(unsaid?.payload).not.toHaveProperty('offer');
  });

  it('offerte au comptoir, elle le dit ; réglée en boutique, sa route le sait déjà', () => {
    const atCounter = choice({ origin: 'counter' });
    const gift = { kind: 'order', reason: REASON } as const;
    expect(particularEstimateBodyOf(atCounter, gift, LINES)?.payload).toMatchObject({
      entryOrigin: 'counter',
    });
    expect(particularEstimateBodyOf(choice(), gift, LINES)?.payload).not.toHaveProperty(
      'entryOrigin',
    );
    expect(particularEstimateBodyOf(atCounter, null, LINES)?.payload).not.toHaveProperty(
      'entryOrigin',
    );
  });

  it('offrir la livraison ne vaut que pour une livraison', () => {
    const gift = { kind: 'delivery' } as const;
    expect(particularEstimateBodyOf(choice(), gift, LINES)?.payload).not.toHaveProperty(
      'offerDelivery',
    );
    expect(particularEstimateBodyOf(choice({ fulfillment: DELIVERY }), gift, LINES)).toMatchObject({
      offered: false,
      payload: { offerDelivery: true },
    });
  });

  it('ne compose rien sans article, sans jour, ou sans acheminement complet', () => {
    expect(particularEstimateBodyOf(choice(), null, [])).toBeNull();
    expect(particularEstimateBodyOf(choice({ requestedDate: '' }), null, LINES)).toBeNull();
    expect(particularEstimateBodyOf(choice({ fulfillment: null }), null, LINES)).toBeNull();
    const missing = { ...PICKUP, window: null, issue: 'Créneau de retrait à choisir.' };
    expect(particularEstimateBodyOf(choice({ fulfillment: missing }), null, LINES)).toBeNull();
  });
});

describe('l’offre d’un particulier', () => {
  it('le motif part rogné, et seulement complet', () => {
    const draft = new ParticularOfferDraft();
    draft.nature.set('tasting');
    draft.note.set('  ');
    expect(draft.reason()).toBeNull();
    draft.note.set(' Dégustation ');
    expect(draft.reason()).toEqual(REASON);
  });

  it('à payer au retrait, une commande se retire ; offerte ou déjà réglée, elle se livre', () => {
    expect(mayDeliverParticular(false, 'shop_till')).toBe(false);
    expect(mayDeliverParticular(true, 'shop_till')).toBe(true);
    expect(mayDeliverParticular(false, 'third_party_app')).toBe(true);
  });
});
