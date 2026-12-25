import { describe, expect, it } from 'vitest';

import { commerceOperation } from '../../operations/commerce-operation.testing';
import {
  frozenReason,
  giftsPhrase,
  operationName,
  operationOptions,
  ordersPhrase,
  paidPhrase,
  windowPhrase,
} from '../gift-offer-words';
import { giftOffer, NOTHING_GIVEN } from '../gift-offer.testing';

describe('les mots d’une offre cadeau', () => {
  it('compte les commandes, les payées et les cadeaux', () => {
    expect(ordersPhrase(giftOffer())).toBe('137 commandes sur 500');
    expect(ordersPhrase(giftOffer({ tally: NOTHING_GIVEN }))).toBe('0 commande sur 500');
    expect(paidPhrase(giftOffer().tally)).toBe('dont 120 payées ou sans rien à payer');
    expect(giftsPhrase(giftOffer())).toBe('312 cadeaux donnés, sans maximum');
    expect(giftsPhrase(giftOffer({ maxGifts: 600 }))).toBe('312 cadeaux donnés sur 600 au plus');
  });

  it('dit les dates en heure de Paris', () => {
    expect(windowPhrase(giftOffer())).toBe('À partir du sam. 26 déc. 2026 à 06:30, sans fin');
    expect(windowPhrase(giftOffer({ endsAt: '2027-01-10T18:00:00.000Z' }))).toBe(
      'Du sam. 26 déc. 2026 à 06:30 au dim. 10 janv. 2027 à 19:00',
    );
  });

  it('fige dès la première commande, pas avant', () => {
    expect(frozenReason(NOTHING_GIVEN)).toBeNull();
    expect(frozenReason({ engagedOrders: 1, remainingOrders: 499 })).toContain(
      '1 commande porte déjà ce cadeau',
    );
  });

  it('figée, dit quoi faire : la pause, puis une nouvelle offre avec le reste', () => {
    const said = frozenReason(giftOffer().tally) ?? '';
    expect(said).toContain('mettez cette offre en pause, puis créez une nouvelle offre');
    expect(said).toContain('avec le reste pour nombre de commandes : 363.');
    expect(frozenReason({ engagedOrders: 500, remainingOrders: 0 })).toMatch(/nouvelle offre\.$/u);
  });

  it('nomme l’opération, ou garde sa clé quand elle ne se lit pas', () => {
    expect(operationName('noel-2026', [commerceOperation()])).toBe('Noël 2026');
    expect(operationName('noel-2026', null)).toBe('noel-2026');
  });

  it('ne propose ni archivée ni terminée, sauf celle que l’offre porte', () => {
    const operations = [
      commerceOperation(),
      commerceOperation({ key: 'finie', name: { fr: 'Finie' }, state: 'ended' }),
      commerceOperation({
        key: 'rangee',
        name: { fr: 'Rangée' },
        archivedAt: '2026-02-01T10:00:00.000Z',
      }),
    ];
    expect(operationOptions(operations, null).map(({ value }) => value)).toEqual(['noel-2026']);
    expect(operationOptions(operations, 'finie')[0]).toEqual({ value: 'finie', label: 'Finie' });
    expect(operationOptions(null, 'finie')).toEqual([{ value: 'finie', label: 'finie' }]);
  });
});
