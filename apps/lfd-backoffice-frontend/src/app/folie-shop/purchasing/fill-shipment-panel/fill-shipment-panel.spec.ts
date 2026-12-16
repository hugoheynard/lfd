import { TestBed } from '@angular/core/testing';
import type { FolieShopItemToShipView } from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../stock/__tests__/settled';
import { SHIPMENT, SUPPLIER } from '../__tests__/purchasing-fixture';
import { PurchaseOrdersService } from '../data/purchase-orders.service';
import { ShipmentsService } from '../data/shipments.service';
import { SuppliersService } from '../data/suppliers.service';
import { FillShipmentPanel } from './fill-shipment-panel';

function toShip(orderItemId: string, remaining: number): FolieShopItemToShipView {
  return {
    orderItemId,
    article: null,
    orderId: 'po_1',
    orderReference: 'PO-TEST-0001',
    sku: orderItemId,
    ordered: 80,
    remaining,
  };
}

async function render() {
  const setLine = vi.fn(async (_id: string, _item: string, _pieces: number) => undefined);
  const close = vi.fn();
  const read = vi.fn(async () => [toShip('item_m', 50), toShip('item_c', 20)]);
  TestBed.configureTestingModule({
    providers: [
      { provide: SuppliersService, useValue: { list: async () => [SUPPLIER] } },
      { provide: PurchaseOrdersService, useValue: { toShip: read } },
      { provide: ShipmentsService, useValue: { setLine } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(FillShipmentPanel);
  fixture.componentRef.setInput('data', {
    shipmentId: 'shp_1',
    reference: 'MSCU-1',
    lines: SHIPMENT.lines,
  });
  await settled(fixture);
  const panel = fixture.componentInstance;
  await panel.chooseSupplier('sup_1');
  return { fixture, panel, setLine, close, read };
}

describe('FillShipmentPanel', () => {
  it('ajoute à ce que le conteneur emporte déjà : l’API prend un total', async () => {
    const { panel, setLine, close } = await render();
    panel.choose('item_m', 10);
    await panel.submit();
    // Le conteneur en a déjà 30.
    expect(setLine).toHaveBeenCalledExactlyOnceWith('shp_1', 'item_m', 40);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('prend tout le reste en un geste', async () => {
    const { panel, setLine } = await render();
    panel.takeAll();
    await panel.submit();
    expect(setLine.mock.calls).toEqual([
      ['shp_1', 'item_m', 80],
      ['shp_1', 'item_c', 20],
    ]);
  });

  it('refusé au milieu : reste ouvert, relit, et ne rajoute pas ce qui est passé', async () => {
    const { panel, setLine, close, read } = await render();
    panel.takeAll();
    setLine.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('dépasse'));
    await panel.submit();
    expect(close).not.toHaveBeenCalled();
    expect(read).toHaveBeenCalledTimes(2);
    await panel.submit();
    expect(setLine.mock.calls.map(([, item]) => item)).toEqual(['item_m', 'item_c', 'item_c']);
  });
});
