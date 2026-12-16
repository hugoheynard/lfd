import { TestBed } from '@angular/core/testing';
import type {
  FolieShopPurchaseOrderStatus,
  FolieShopPurchaseOrderSummaryView,
} from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../../stock/__tests__/settled';
import { httpRefusal } from '../../../stock/transfers/__tests__/http-refusal';
import { ORDER } from '../../__tests__/purchasing-fixture';
import { PurchaseOrdersService } from '../../data/purchase-orders.service';
import { PurchasingValueService } from '../../data/purchasing-value.service';
import { INVOICE } from '../__tests__/invoice-fixture';
import { SupplierInvoicesService } from '../data/supplier-invoices.service';
import { AddInvoiceLinesPanel } from './add-invoice-lines-panel';

const IN_EUROS = { ...ORDER, id: 'po_eur', reference: 'PO-EUROS', currencyCode: 'EUR' };
const OTHER = { ...ORDER, id: 'po_x', reference: 'PO-AUTRE', supplierId: 'sup_x' };

async function render(orders: readonly FolieShopPurchaseOrderSummaryView[] = [ORDER]) {
  const setLine = vi.fn(
    async (_id: string, _item: string, _line: unknown): Promise<void> => undefined,
  );
  const close = vi.fn();
  const pricing = {
    orderId: 'po_1',
    reference: 'PO-TEST-0001',
    currencyCode: 'USD',
    exponent: 2,
    totalMinor: null,
    lines: ORDER.lines.map(({ id, position }) => ({
      lineId: id,
      position,
      pieces: 1,
      unitPriceMinor: 450,
      totalMinor: 450,
    })),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: SupplierInvoicesService, useValue: { setLine } },
      {
        provide: PurchaseOrdersService,
        useValue: {
          list: async (status: FolieShopPurchaseOrderStatus) => (status === 'placed' ? orders : []),
          one: async () => ORDER,
        },
      },
      { provide: PurchasingValueService, useValue: { pricingOf: async () => pricing } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(AddInvoiceLinesPanel);
  fixture.componentRef.setInput('data', { invoice: INVOICE });
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, panel: fixture.componentInstance, root, setLine, close };
}

describe('AddInvoiceLinesPanel', () => {
  it('reprend le prix de la commande, et envoie ligne par ligne ce qui a une quantité', async () => {
    const { fixture, panel, root, setLine, close } = await render();
    await panel.chooseOrder('po_1');
    await settled(fixture);
    // Déjà sur la facture : FS-A-M se corrige sur sa ligne.
    expect(panel.rows().map(({ sku }) => sku)).toEqual(['FS-A-S', 'FS-CAP']);
    expect([...root.querySelectorAll('input')].some(({ value }) => value === '4,50')).toBe(true);
    const [small, cap] = panel.rows();
    if (small === undefined || cap === undefined) {
      throw new Error('fixture');
    }
    panel.edit(small, { pieces: 10 });
    panel.edit(cap, { pieces: 5, price: '3' });
    await Promise.all([panel.submit(), panel.submit()]);
    expect(setLine.mock.calls).toEqual([
      ['inv_1', 'item_s', { pieces: 10, unitPriceMinor: 450 }],
      ['inv_1', 'item_c', { pieces: 5, unitPriceMinor: 300 }],
    ]);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('un refus garde le panneau, sans renvoyer ce qui est passé', async () => {
    const { panel, setLine, close } = await render();
    await panel.chooseOrder('po_1');
    for (const row of panel.rows()) {
      panel.edit(row, { pieces: 1 });
    }
    setLine.mockResolvedValueOnce(undefined).mockRejectedValueOnce(httpRefusal('Trop de lignes.'));
    await panel.submit();
    expect(close).not.toHaveBeenCalled();
    expect(panel.rows().map(({ sku }) => sku)).toEqual(['FS-CAP']);
  });

  it('ne propose ni un autre fournisseur ni une autre devise', async () => {
    const { root } = await render([IN_EUROS, OTHER]);
    expect(root.textContent).toContain('Aucune commande à facturer');
  });
});
