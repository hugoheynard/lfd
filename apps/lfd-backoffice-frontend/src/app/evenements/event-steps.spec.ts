import type { EventDetailView, EventOrderTermsView } from '@lfd/backoffice-contracts';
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
  orders: [],
  kind: null,
  quote: null,
};
const ORDER = {
  id: 'o1',
  name: 'Cocktail',
  day: '2027-01-12',
  time: null,
  fulfillment: { method: 'pickup', pickupAddressId: 'labo', pickupName: 'Labo' },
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
    const chosen = { ...NEW, kind: 'customer' } as const;
    expect(arrivalStep(chosen)).toBe('client');
    expect(arrivalStep({ ...chosen, orderTerms: TERMS })).toBe('commandes');
    expect(arrivalStep({ ...chosen, orderTerms: TERMS, orders: [ORDER] })).toBe('fiches');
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
    expect(customerFitsKind({ kind: 'internal', orderTerms: HOUSE })).toBe(true);
    expect(customerFitsKind({ kind: 'internal', orderTerms: TERMS })).toBe(false);
    expect(customerFitsKind({ kind: 'customer', orderTerms: HOUSE })).toBe(false);
    expect(eventStepStates({ ...NEW, kind: 'internal', orderTerms: TERMS }).client).toBe('todo');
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

  it('lit un serveur d’avant, qui n’envoie ni type, ni commandes, ni devis', () => {
    const { kind: _k, quote: _q, orders: _o, orderTerms: _t, ...older } = NEW;
    expect(factsOf(older as EventDetailView)).toEqual({
      kind: null,
      orderTerms: null,
      orders: [],
      functionSheets: [],
      quote: null,
    });
  });
});
