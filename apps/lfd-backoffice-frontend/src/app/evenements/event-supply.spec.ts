import type { EventPurchaseOrderView, EventSupplyOrderView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import {
  runningSupplyLabel,
  supplyEntryParams,
  supplyStandingOf,
  type SupplyStanding,
} from './event-supply';

const DAY = '2026-12-31';
const WORKSHOPS = new Set(['lfc']);

function bon(change: Partial<EventPurchaseOrderView> = {}): EventPurchaseOrderView {
  return {
    id: 'b1',
    number: 'BC-2026-0001',
    version: 1,
    supplierId: 'lfc',
    supplierName: 'LFC',
    status: 'issued',
    lineCount: 1,
    issuedAt: '2026-12-28T13:05:00.000Z',
    changes: [],
    pendingChanges: [],
    ...change,
  };
}
const PLACED: EventSupplyOrderView = {
  orderId: 'o1',
  orderNumber: 'ORD-0042',
  state: 'open',
  day: DAY,
  purchaseOrderId: 'b1',
  purchaseOrderVersion: 1,
};
const REPLACED = [bon({ id: 'b2', version: 2 }), bon({ status: 'replaced' })];

function standing(
  supplyOrder: EventSupplyOrderView | null,
  versions: readonly EventPurchaseOrderView[] = [bon()],
  workshops: ReadonlySet<string> = WORKSHOPS,
): SupplyStanding | null {
  return supplyStandingOf({ supplyOrder, day: DAY }, { supplierId: 'lfc', versions }, workshops);
}

describe('la commande à l’atelier', () => {
  it('ne concerne que l’atelier ; déjà passée, elle se lit sans la liste des fournisseurs', () => {
    expect(standing(null, [bon()], new Set())).toBeNull();
    expect(standing(PLACED, [bon()], new Set())?.order).toBe(PLACED);
  });

  it('se propose sur un bon en vigueur, une fois, puis de nouveau après une annulation', () => {
    expect(standing(null)).toMatchObject({ offer: 'first', bonId: 'b1' });
    expect(standing(null, [])?.offer).toBe('none');
    expect(standing(null, [bon({ status: 'cancelled' })])?.offer).toBe('none');
    expect(standing(PLACED)?.offer).toBe('none');
    expect(standing({ ...PLACED, state: 'done' })?.offer).toBe('none');
    expect(standing({ ...PLACED, state: 'cancelled' }, REPLACED)).toMatchObject({
      offer: 'again',
      bonId: 'b2',
      outdated: false,
    });
  });

  it('demande de réémettre d’abord un bon en retard, seulement s’il reste à commander', () => {
    const late = [
      bon({ pendingChanges: [{ kind: 'changed', label: 'Pizzas', from: '4', to: '8' }] }),
    ];
    expect(standing(null, late)).toMatchObject({ offer: 'first', reissueFirst: true });
    expect(standing(PLACED, late)?.reissueFirst).toBe(false);
  });

  it('dit qu’un bon plus récent reste à reporter, tant que la commande est en cours', () => {
    expect(standing(PLACED)?.outdated).toBe(false);
    expect(standing(PLACED, REPLACED)?.outdated).toBe(true);
    expect(standing({ ...PLACED, state: 'done' }, REPLACED)?.outdated).toBe(false);
  });

  it('dit qu’une commande continue quand son bon est annulé', () => {
    expect(standing(PLACED, [bon({ status: 'cancelled' })])).toMatchObject({
      orphaned: true,
      outdated: false,
    });
  });

  it('signale un autre jour, sauf sur une commande annulée', () => {
    const moved = { ...PLACED, day: '2027-01-02' };
    expect(standing(PLACED)?.otherDay).toBeNull();
    expect(standing(moved)?.otherDay).toBe('2027-01-02');
    expect(standing({ ...moved, state: 'cancelled' })?.otherDay).toBeNull();
  });

  it('nomme les commandes en cours, et elles seules', () => {
    expect(
      runningSupplyLabel([
        { name: 'Buffet', supplyOrder: PLACED },
        { name: 'Brunch', supplyOrder: { ...PLACED, state: 'done' } },
        { name: 'Cocktail', supplyOrder: null },
      ]),
    ).toBe('ORD-0042 (Buffet)');
  });

  it('ouvre la saisie avec l’événement, le bon et le retour', () => {
    expect(supplyEntryParams('evt', 'ord', 'b1')).toEqual({
      evenement: 'evt',
      bon: 'b1',
      retour: '/evenements/evt/commandes/ord/produits',
    });
  });
});
