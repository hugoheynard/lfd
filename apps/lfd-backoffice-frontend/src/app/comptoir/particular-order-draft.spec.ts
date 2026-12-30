import { NO_PICKUP_DISCOUNTS, type PickupAddressView } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { defaultPickupIdOf, particularPickupsOf } from './particular-order-draft';

function point(id: string, b2c = true): PickupAddressView {
  return {
    id,
    label: id,
    ligne1: '1 rue',
    ligne2: '',
    codePostal: '73000',
    ville: 'Chambéry',
    pays: 'FR',
    discounts: NO_PICKUP_DISCOUNTS,
    pickupAudiences: { b2b: true, b2c },
    opening: { publicOpening: null, proPickup: null },
  };
}

describe('la saisie particulier au comptoir', () => {
  it('ne propose que les points ouverts aux particuliers', () => {
    expect(particularPickupsOf([point('a'), point('pro', false)]).map((p) => p.id)).toEqual(['a']);
  });

  it('prend par défaut le point du comptoir, s’il est ouvert au particulier', () => {
    expect(defaultPickupIdOf([point('a'), point('b')], 'b')).toBe('b');
    expect(defaultPickupIdOf([point('a')], 'pro')).toBeNull();
    expect(defaultPickupIdOf([point('a')], null)).toBeNull();
  });
});
