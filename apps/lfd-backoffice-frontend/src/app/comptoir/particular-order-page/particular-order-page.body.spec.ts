import { TestBed } from '@angular/core/testing';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { of } from 'rxjs';
import { describe, expect, it } from 'vitest';

import { tomorrowIso } from '../../commandes/nouvelle-commande/draft.store';
import { OTHER_APP_CHOICE } from '../particular-settlement-draft';
import type { ParticularOrderPage } from './particular-order-page';
import { estimateOf, openedFor } from './particular-order-page.testing';

/**
 * **Ce que la saisie d'un particulier envoie**, au devis puis à la passation : le
 * corps entier, à l'identique, et la route. Le pendant de
 * `nouvelle-commande-page.spec.ts` : un corps qui change ici change ce que la
 * personne paie, ou l'endroit où elle le paie.
 */

const PICKUP = {
  buyerUserId: 'u1',
  fulfillmentMethod: 'pickup',
  deliveryAddress: null,
  deliveryAddressId: null,
  pickupAddressId: 'a',
  requestedWindow: { start: '08:00', end: '09:00' },
  note: '',
  lines: [{ sku: 'S1', quantity: 2 }],
};

const DELIVERED = {
  ...PICKUP,
  settlement: { venue: 'shop_till_prepaid' },
  fulfillmentMethod: 'delivery',
  pickupAddressId: null,
  deliveryAddress: {
    label: '',
    ligne1: '1 rue',
    ligne2: '',
    codePostal: '73150',
    ville: 'Val',
    pays: 'France',
  },
  requestedWindow: { start: '17:30', end: '18:30' },
};

const OFFER = { nature: 'tasting', note: 'Salon', notifyCustomer: false } as const;
const MAY_OFFER: readonly StaffPermission[] = ['b2b_offer_order:write'];

function deliver(page: ParticularOrderPage): void {
  page['route'].method.set('delivery');
  page['route'].patchAddress({ ligne1: ' 1 rue ', codePostal: '73150', ville: 'Val' });
  page['route'].window.set({ start: '17:30', end: '18:30' });
}

function offer(page: ParticularOrderPage): void {
  page['entry'].offer.offering.set(true);
  page['entry'].offer.nature.set(OFFER.nature);
  page['entry'].offer.note.set(OFFER.note);
}

describe('ParticularOrderPage — le corps du devis et de la passation', () => {
  const noted: readonly {
    readonly name: string;
    readonly granted?: readonly StaffPermission[];
    readonly enter?: (page: ParticularOrderPage) => void;
    readonly body: Readonly<Record<string, unknown>>;
  }[] = [
    { name: 'à la caisse, au retrait', body: { ...PICKUP, settlement: { venue: 'shop_till' } } },
    {
      name: 'à la caisse : « Livraison » choisie avant ne compte plus',
      enter: (page) => {
        page['settlementDraft'].mode.set('shop_till_prepaid');
        deliver(page);
        TestBed.tick();
        page['settlementDraft'].mode.set('shop_till');
        TestBed.tick();
        page['route'].window.set(PICKUP.requestedWindow);
      },
      body: { ...PICKUP, settlement: { venue: 'shop_till' } },
    },
    {
      name: 'prépayée en boutique',
      enter: (page) => page['settlementDraft'].mode.set('shop_till_prepaid'),
      body: { ...PICKUP, settlement: { venue: 'shop_till_prepaid' } },
    },
    {
      name: 'réglée par une application tierce',
      enter: (page) => {
        page['settlementDraft'].mode.set('third_party_app');
        page['settlementDraft'].appChoice.set(OTHER_APP_CHOICE);
        page['settlementDraft'].otherName.set(' Weezevent ');
      },
      body: { ...PICKUP, settlement: { venue: 'third_party_app', appName: 'Weezevent' } },
    },
    {
      name: 'déjà réglée, livrée',
      enter: (page) => {
        page['settlementDraft'].mode.set('shop_till_prepaid');
        deliver(page);
      },
      body: DELIVERED,
    },
    {
      name: 'déjà réglée, livraison offerte',
      granted: MAY_OFFER,
      enter: (page) => {
        page['settlementDraft'].mode.set('shop_till_prepaid');
        deliver(page);
        page['entry'].offer.offerDelivery.set(true);
      },
      body: { ...DELIVERED, offerDelivery: true },
    },
    {
      name: 'déjà réglée, livrée avec un complément d’adresse',
      enter: (page) => {
        page['settlementDraft'].mode.set('shop_till_prepaid');
        deliver(page);
        page['route'].patchAddress({ ligne2: ' Bât. B ' });
      },
      body: {
        ...DELIVERED,
        deliveryAddress: { ...DELIVERED.deliveryAddress, ligne2: 'Bât. B' },
      },
    },
  ];

  for (const { name, granted, enter, body } of noted) {
    it(name, async () => {
      const { page, estimate, place, offeredEstimate, quoted } = await openedFor(
        () => of(estimateOf(2000)),
        granted,
      );
      enter?.(page);
      await quoted();
      const expected = { ...body, requestedDeliveryDate: tomorrowIso() };
      expect(estimate).toHaveBeenLastCalledWith(expected);

      await page['onPlace']();
      expect(place).toHaveBeenCalledExactlyOnceWith(
        { ...expected, expectedTotalCents: 2000 },
        expect.any(String),
      );
      expect(offeredEstimate).not.toHaveBeenCalled();
    });
  }

  const { settlement: _settledElsewhere, ...offeredDelivery } = DELIVERED;
  for (const { name, enter, body } of [
    { name: 'offerte, au retrait', enter: offer, body: PICKUP },
    {
      name: 'offerte, livrée',
      enter: (page: ParticularOrderPage): void => {
        offer(page);
        deliver(page);
      },
      body: offeredDelivery,
    },
  ]) {
    it(`${name} : par la route offerte, sans règlement`, async () => {
      const { page, place, offeredEstimate, offeredPlace, quoted } = await openedFor(
        () => of(estimateOf(2000)),
        MAY_OFFER,
      );
      enter(page);
      await quoted();
      const expected = { ...body, offer: OFFER, requestedDeliveryDate: tomorrowIso() };
      expect(offeredEstimate).toHaveBeenLastCalledWith(expected);

      await page['onPlace']();
      expect(offeredPlace).toHaveBeenCalledExactlyOnceWith(
        { ...expected, expectedTotalCents: 0 },
        expect.any(String),
      );
      expect(place).not.toHaveBeenCalled();
    });
  }
});
