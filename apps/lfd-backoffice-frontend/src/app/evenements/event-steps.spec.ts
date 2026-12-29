import type {
  EventDetailView,
  EventOrderTermsView,
  EventOrderView,
} from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import {
  arrivalStep,
  customerFitsKind,
  eventStepStates,
  eventStepTabs,
  factsOf,
  neighbour,
  stepSentence,
} from './event-steps';

const TERMS: EventOrderTermsView = {
  companyId: 'cmp_1',
  companyName: 'Alpina',
  buyerUserId: 'u1',
  buyerName: 'Ana Roy',
  settlement: 'transfer',
  deposit: null,
};
const HOUSE: EventOrderTermsView = { ...TERMS, settlement: 'in_house' };
const NEW: EventDetailView = {
  id: 'evt_1',
  name: 'Séminaire',
  date: '2027-01-12',
  endDate: '2027-01-14',
  applications: ['lafoliecoffee'],
  archivedAt: null,
  functionSheets: [],
  orderTerms: null,
  contact: null,
  orders: [],
  kind: null,
  organizer: null,
  quote: null,
};
const ORGANIZER = { id: 'lfc', name: 'LFC' } as const;
const ORDER = {
  id: 'o1',
  name: 'Cocktail',
  day: '2027-01-12',
  time: null,
  fulfillment: { method: 'pickup', pickupAddressId: 'labo', pickupName: 'Labo' },
  lines: [],
  linesRevision: 0,
  purchaseOrders: [],
  supplyOrder: null,
} as const;

describe('les étapes d’un événement', () => {
  it('neuf : tout est à faire, et ce qui dépend du client l’attend', () => {
    expect(eventStepStates(NEW)).toEqual({
      evenement: 'todo',
      client: 'todo',
      commandes: 'locked',
      fiches: 'todo',
      devis: 'locked',
    });
    expect(arrivalStep(NEW)).toBe('evenement');
  });

  it('avance sur la première étape à remplir', () => {
    const chosen = { ...NEW, kind: 'customer', organizer: ORGANIZER } as const;
    expect(arrivalStep(chosen)).toBe('client');
    expect(arrivalStep({ ...chosen, orderTerms: TERMS })).toBe('commandes');
    expect(arrivalStep({ ...chosen, orderTerms: TERMS, orders: [ORDER] })).toBe('fiches');
  });

  it('l’étape 1 demande le type et l’organisateur, sans rien retenir ailleurs', () => {
    expect(eventStepStates({ ...NEW, organizer: ORGANIZER }).evenement).toBe('todo');
    const before = { ...NEW, kind: 'customer', orderTerms: TERMS, orders: [ORDER] } as const;
    expect(eventStepStates(before)).toMatchObject({
      evenement: 'todo',
      client: 'done',
      commandes: 'done',
      devis: 'todo',
    });
    expect(arrivalStep(before)).toBe('evenement');
  });

  it('un devis est en cours jusqu’à sa facture', () => {
    const event = { ...NEW, kind: 'customer', orderTerms: TERMS } as const;
    const quote = { id: 'q1', number: 'DV-1' };
    expect(eventStepStates(event).devis).toBe('todo');
    expect(eventStepStates({ ...event, quote: { ...quote, state: 'sent' } }).devis).toBe('waiting');
    expect(eventStepStates({ ...event, quote: { ...quote, state: 'invoiced' } }).devis).toBe(
      'done',
    );
  });

  it('interne : rien à facturer ; un client enregistré avant est à revoir', () => {
    expect(eventStepStates({ ...NEW, kind: 'internal' }).devis).toBe('done');
    expect(customerFitsKind({ kind: 'internal', orderTerms: HOUSE, contact: null })).toBe(true);
    expect(customerFitsKind({ kind: 'internal', orderTerms: TERMS, contact: null })).toBe(false);
    expect(customerFitsKind({ kind: 'customer', orderTerms: HOUSE, contact: null })).toBe(false);
    expect(eventStepStates({ ...NEW, kind: 'internal', orderTerms: TERMS }).client).toBe('todo');
  });

  it('un client sans compte vaut un client, et rien ne se facture ici', () => {
    const contact = { name: 'Mme Roy', phone: null, email: null };
    const event = { ...NEW, kind: 'customer', contact } as const;
    expect(eventStepStates(event)).toMatchObject({
      client: 'done',
      commandes: 'todo',
      devis: 'done',
    });
    expect(stepSentence(event, 'devis')).toBe('Étape 5 sur 5 · facturé hors de l’application');
  });

  it('un client de trop, ou sans compte sur un événement interne, est à revoir', () => {
    const contact = { name: 'Mme Roy', phone: null, email: null };
    const both = { ...NEW, kind: 'customer', contact, orderTerms: TERMS } as const;
    expect(eventStepStates(both)).toMatchObject({ client: 'todo', devis: 'todo' });
    expect(eventStepStates({ ...NEW, kind: 'internal', contact }).client).toBe('todo');
  });

  it('se numérote, se dit en mots et s’enchaîne', () => {
    expect(eventStepTabs(NEW).map(({ label }) => label)).toEqual([
      '1. Événement',
      '2. Client et conditions',
      '3. Commandes',
      '4. Fiches de fonction',
      '5. Devis et facturation',
    ]);
    expect(stepSentence(NEW, 'commandes')).toBe('Étape 3 sur 5 · attend le client');
    expect(neighbour('evenement', -1)).toBeNull();
    expect(neighbour('evenement', 1)).toBe('client');
    expect(neighbour('devis', 1)).toBeNull();
  });

  it('lit un serveur d’avant, qui n’envoie ni type, ni organisateur, ni commandes, ni devis', () => {
    const {
      kind: _k,
      organizer: _g,
      quote: _q,
      orders: _o,
      orderTerms: _t,
      contact: _c,
      ...older
    } = NEW;
    expect(factsOf(older as EventDetailView)).toEqual({
      kind: null,
      organizer: null,
      orderTerms: null,
      contact: null,
      orders: [],
      functionSheets: [],
      quote: null,
    });
  });

  it('une commande d’un serveur d’avant se lit sans ligne, ni bon, ni commande à l’atelier', () => {
    const { lines: _l, linesRevision: _r, purchaseOrders: _p, supplyOrder: _s, ...older } = ORDER;
    const [order] = factsOf({ ...NEW, orders: [older as EventOrderView] }).orders;
    expect(order).toMatchObject({
      lines: [],
      linesRevision: 0,
      purchaseOrders: [],
      supplyOrder: null,
    });
  });
});
