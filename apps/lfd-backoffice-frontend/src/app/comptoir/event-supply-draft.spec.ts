import type { CatalogItemView } from '@lfd/contracts';
import type { CustomerShelfPricesView, EventSupplyLineView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import {
  asInternalValue,
  backLinkOf,
  contactStateOf,
  INTERNAL_VALUE_LABEL,
  leftOutLabel,
  onSiteContactOf,
  opensFromBon,
  prefillOf,
  supplyCartOf,
} from './event-supply-draft';

const SHELF: readonly CatalogItemView[] = [
  {
    sku: 'PIZZA',
    name: 'Mini pizza',
    unitPriceMillicents: 100_000,
    vatRate: 5.5,
    family: null,
    category: null,
    minQuantity: 50,
  },
];
const PRICES: CustomerShelfPricesView = {
  audience: 'public',
  items: [
    {
      sku: 'PIZZA',
      unitPriceMillicents: 90_000,
      struckFromMillicents: null,
      unitPriceTtcCents: 95,
      struckFromTtcCents: null,
      lockedReason: null,
    },
  ],
};
function line(change: Partial<EventSupplyLineView> = {}): EventSupplyLineView {
  return {
    sku: 'PIZZA',
    label: 'Mini pizzas',
    saleUnit: 'piece',
    quantity: 42,
    note: null,
    ...change,
  };
}

describe('du bon à la saisie', () => {
  it('reprend la quantité du bon telle quelle, au prix du rayon, un article une fois', () => {
    const { lines } = supplyCartOf(
      { lines: [line(), line({ quantity: 3 })], leftOut: [] },
      SHELF,
      PRICES,
    );
    expect(lines).toEqual([
      { sku: 'PIZZA', name: 'Mini pizza', unitPriceMillicents: 90_000, quantity: 45 },
    ]);
  });

  it('un article que le rayon ne montre pas se transmet à la main, il ne disparaît pas', () => {
    const free = { label: 'Buffet', quantity: '1 forfait', note: null, reason: 'free' } as const;
    const { lines, leftOut } = supplyCartOf(
      { lines: [line({ sku: 'GONE', note: '14 de chaque' })], leftOut: [free] },
      SHELF,
      PRICES,
    );
    expect(lines).toEqual([]);
    expect(leftOut.map(leftOutLabel)).toEqual([
      'Buffet, 1 forfait',
      'Mini pizzas, 42 pièces (14 de chaque)',
    ]);
    expect(leftOut[1]?.reason).toBe('off_shelf');
  });

  it('cherche par le téléphone puis le nom de famille : jamais le nom entier', () => {
    const contact = { name: ' Camille de Roy ', phone: '06 12', email: null };
    expect(prefillOf(contact)).toEqual({
      searches: ['06 12', 'de Roy'],
      firstName: 'Camille',
      lastName: 'de Roy',
      email: '',
      phone: '06 12',
    });
    expect(prefillOf({ name: 'Camille', phone: null, email: null })?.searches).toEqual(['Camille']);
    expect(prefillOf(null)).toBeNull();
  });

  it('le contact sur place : entier ou absent', () => {
    const named = onSiteContactOf({ name: 'Camille Roy', phone: '06', email: null });
    expect(contactStateOf(named)).toBe('complete');
    expect(contactStateOf({ ...named, nom: ' ' })).toBe('partial');
    expect(contactStateOf(onSiteContactOf({ name: 'Camille Roy', phone: null, email: null }))).toBe(
      'none',
    );
  });

  it('le total devient une valeur interne', () => {
    const total = { key: 'total', label: 'Total TTC', value: '5 €', strong: true };
    expect(asInternalValue([total])).toEqual([{ ...total, label: INTERNAL_VALUE_LABEL }]);
  });

  it('un seul des deux paramètres laisse la saisie ordinaire ; le retour garde son onglet', () => {
    expect(opensFromBon('evt', undefined)).toBe(false);
    expect(opensFromBon('evt', 'b1')).toBe(true);
    expect(backLinkOf('/evenements/e?onglet=commandes')).toEqual({
      path: '/evenements/e',
      queryParams: { onglet: 'commandes' },
    });
  });
});
