import type { EventDetailView, EventOrderView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { eventQuotePrefill } from './event-quote-prefill';

const HALL = {
  label: '',
  ligne1: '1 rue des Lilas',
  ligne2: '',
  codePostal: '75011',
  ville: 'Paris',
  pays: 'France',
};
const COCKTAIL: EventOrderView = {
  lines: [],
  linesRevision: 0,
  purchaseOrders: [],
  supplyOrder: null,
  id: 'o1',
  name: 'Cocktail',
  day: '2027-01-12',
  time: '18:00',
  fulfillment: { method: 'delivery', address: HALL },
};
const BRUNCH: EventOrderView = {
  lines: [],
  linesRevision: 0,
  purchaseOrders: [],
  supplyOrder: null,
  id: 'o2',
  name: 'Brunch',
  day: '2027-01-14',
  time: null,
  fulfillment: { method: 'pickup', pickupAddressId: 'labo', pickupName: 'Labo' },
};
const EVENT: EventDetailView = {
  contact: null,
  id: 'evt_1',
  name: 'Séminaire',
  date: '2027-01-12',
  endDate: '2027-01-14',
  applications: ['lafoliecoffee'],
  archivedAt: null,
  functionSheets: [],
  orderTerms: {
    companyId: 'cmp_1',
    companyName: 'Alpina',
    buyerUserId: 'u1',
    buyerName: 'Ana Roy',
    settlement: 'transfer',
    deposit: null,
  },
  orders: [COCKTAIL, BRUNCH],
  kind: 'customer',
  organizer: null,
  quote: null,
};

describe('eventQuotePrefill', () => {
  it('reprend le client, les jours, et un groupe à remplir par commande', () => {
    const prefill = eventQuotePrefill(EVENT);
    expect(prefill).toMatchObject({
      buyer: { mode: 'company', companyId: 'cmp_1' },
      paymentChoice: 'transfer',
      deliveredOn: '2027-01-12',
      deliveredUntil: '2027-01-14',
    });
    expect(
      prefill?.entries.map((entry) => (entry.kind === 'group' ? entry.group.heading : '')),
    ).toEqual(['Cocktail, mardi 12 janvier 2027', 'Brunch, jeudi 14 janvier 2027']);
  });

  it('ne reprend l’adresse que si toutes les commandes y vont', () => {
    expect(eventQuotePrefill(EVENT)?.deliveryAddress).toBe('');
    expect(eventQuotePrefill({ ...EVENT, orders: [COCKTAIL, COCKTAIL] })?.deliveryAddress).toBe(
      '1 rue des Lilas\n75011 Paris',
    );
  });

  it('un seul jour, sans commande : une ligne vierge, pas de dernier jour', () => {
    const prefill = eventQuotePrefill({ ...EVENT, endDate: EVENT.date, orders: [] });
    expect(prefill?.deliveredUntil).toBe('');
    expect(prefill?.entries).toMatchObject([{ kind: 'line' }]);
  });

  it('sans client, ou interne : rien', () => {
    expect(eventQuotePrefill({ ...EVENT, orderTerms: null })).toBeNull();
    const terms = EVENT.orderTerms;
    if (terms === null) throw new Error('client absent');
    expect(
      eventQuotePrefill({ ...EVENT, orderTerms: { ...terms, settlement: 'in_house' } }),
    ).toBeNull();
  });
});
