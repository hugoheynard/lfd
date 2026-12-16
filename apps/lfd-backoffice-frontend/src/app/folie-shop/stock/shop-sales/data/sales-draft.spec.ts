import { signal } from '@angular/core';
import type { FolieShopStockWithBinsView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { AT_SHOP } from '../__tests__/sales-fixture';
import { SALES_LINES_MAX, SalesDraft } from './sales-draft';

describe('SalesDraft', () => {
  it('garde une vente au-delà du stock, et l’annonce comme un écart', () => {
    const draft = new SalesDraft(signal([AT_SHOP]));
    draft.scan('fs-a');
    draft.add([
      { sku: 'FS-A', quantity: 2 },
      { sku: 'FS-Z', quantity: 1 },
    ]);
    expect(draft.rows()).toEqual([
      { sku: 'FS-A', name: 'T-shirt', quantity: 3, onHand: 2, computed: false, beyond: 1 },
      { sku: 'FS-Z', name: '—', quantity: 1, onHand: 0, computed: false, beyond: 1 },
    ]);
    expect(draft.beyond()).toBe(2);
    draft.remove('FS-Z');
    expect(draft.pieces()).toBe(3);
  });

  it('un kit monté à la vente se mesure à ce que ses composants permettent, pas à zéro', () => {
    const kit = { ...AT_SHOP, sku: 'FS-DUO', onHand: 0, available: 4, computed: true, bins: [] };
    const draft = new SalesDraft(signal([kit]));
    draft.add([{ sku: 'FS-DUO', quantity: 3 }]);
    expect(draft.rows()[0]).toMatchObject({ onHand: 4, computed: true, beyond: 0 });
  });

  it('sans le stock, ne prétend rien', () => {
    const draft = new SalesDraft(signal<readonly FolieShopStockWithBinsView[] | null>(null));
    draft.scan('FS-A');
    expect(draft.rows()[0]).toMatchObject({ onHand: null, beyond: 0 });
  });

  it('ne reconnaît pas un code-barres, et refuse une liste vide ou trop longue', () => {
    const draft = new SalesDraft(signal([AT_SHOP]));
    expect(draft.scan('3760123456789')).toBe(false);
    expect(draft.blocker()).toContain('au moins une vente');
    draft.add(
      Array.from({ length: SALES_LINES_MAX + 1 }, (_, index) => ({
        sku: `FS-${String(index)}`,
        quantity: 1,
      })),
    );
    expect(draft.blocker()).toContain('au plus');
  });
});
