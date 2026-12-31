import type { CounterParticularPastOrderView } from '@lfd/backoffice-contracts';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { estimateOf, JEANNE, openedFor } from './particular-order-page.testing';

const PAST: CounterParticularPastOrderView = {
  id: 'o9',
  orderNumber: 'CMD-9',
  placedAt: '2026-11-01T08:00:00.000Z',
  origin: 'self_service',
  settlement: 'due',
  totalCents: 1200,
  lines: [
    {
      sku: 'S1',
      productName: 'Baguette',
      quantity: 6,
      saleUnit: 'piece',
      unitPriceMillicents: 100_000,
    },
  ],
};
const quote = () => of(estimateOf(200));

describe('ParticularOrderPage — ce que la personne a déjà commandé', () => {
  it('montre ses commandes, et relit la choisie sans autre appel', async () => {
    const pastOrders = vi.fn(() => Promise.resolve([PAST]));
    const { fixture, page, el } = await openedFor(quote, [], { pastOrders });
    await fixture.whenStable();

    page['history'].selectedId.set(PAST.id);
    expect(page['history'].selected()?.lines).toEqual(PAST.lines);
    expect(pastOrders).toHaveBeenCalledOnce();
    expect(el.querySelector('[data-history-unread]')).toBeNull();
  });

  it('🔴 illisibles, le dit au lieu de prétendre qu’elle n’a rien pris', async () => {
    const pastOrders = vi
      .fn<() => Promise<readonly CounterParticularPastOrderView[]>>()
      .mockRejectedValueOnce(new Error('panne'))
      .mockResolvedValue([PAST]);
    const { fixture, page, el } = await openedFor(quote, [], { pastOrders });
    await fixture.whenStable();
    const notice = el.querySelector('[data-history-unread]');
    expect(notice).not.toBeNull();

    notice?.querySelector('button')?.click();
    await fixture.whenStable();
    expect(page['history'].orders()).toEqual([PAST]);
    expect(el.querySelector('[data-history-unread]')).toBeNull();
  });

  it('🔴 la réponse de la personne d’avant ne s’affiche pas pour la suivante', async () => {
    let answer: (orders: readonly CounterParticularPastOrderView[]) => void = () => undefined;
    const pastOrders = vi
      .fn<() => Promise<readonly CounterParticularPastOrderView[]>>()
      .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
      .mockResolvedValue([]);
    const { fixture, page } = await openedFor(quote, [], { pastOrders });
    page['choose']({ ...JEANNE, id: 'u2' });
    answer([PAST]);
    await fixture.whenStable();
    expect(page['history'].orders()).toEqual([]);
  });
});

describe('ParticularOrderPage — les options de son rayon', () => {
  it('les propose sur la ligne du panier', async () => {
    const { page } = await openedFor(quote, [], {
      shelf: [
        {
          sku: 'S1',
          unitPriceMillicents: 100_000,
          struckFromMillicents: null,
          unitPriceTtcCents: 106,
          struckFromTtcCents: null,
          lockedReason: null,
          optionGroups: [
            { id: 'cut', name: 'Tranchage', choices: [{ key: 'sliced', label: 'Tranché' }] },
          ],
        },
      ],
    });
    expect(page['cart'].optionGroupsOf('S1').map((group) => group.id)).toEqual(['cut']);
  });
});
