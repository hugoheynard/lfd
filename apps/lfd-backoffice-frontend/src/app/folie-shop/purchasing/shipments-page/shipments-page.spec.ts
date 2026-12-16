import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../stock/__tests__/settled';
import { grant, READ, SHIPMENT, WAREHOUSES, WRITE } from '../__tests__/purchasing-fixture';
import {
  PurchasingReferencesService,
  type WarehousesRead,
} from '../data/purchasing-references.service';
import { ShipmentsService } from '../data/shipments.service';
import { ShipmentsPage } from './shipments-page';

const ON_TIME = { ...SHIPMENT, id: 'a', reference: 'A-TEMPS' };
const LATE = { ...SHIPMENT, id: 'b', reference: 'B-RETARD', late: true };

async function render(
  granted: readonly StaffPermission[] = READ,
  warehouses: WarehousesRead = WAREHOUSES,
) {
  TestBed.resetTestingModule();
  const list = vi.fn(async () => [ON_TIME, LATE]);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grant(granted),
      { provide: ShipmentsService, useValue: { list } },
      { provide: PurchasingReferencesService, useValue: { warehouses: async () => warehouses } },
    ],
  });
  const fixture = TestBed.createComponent(ShipmentsPage);
  await settled(fixture);
  return {
    fixture,
    page: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    list,
  };
}

describe('ShipmentsPage', () => {
  it('met les retards en tête et les marque', async () => {
    const { root } = await render();
    const rows = [...root.querySelectorAll('tbody tr')].map((row) => row.textContent);
    expect(rows[0]).toContain('B-RETARD');
    expect(rows[0]).toContain('En retard');
    expect(rows[1]).not.toContain('En retard');
  });

  it('dit vers quel entrepôt ; sans les noms, pas de colonne vide', async () => {
    expect((await render()).root.textContent).toContain('Entrepôt de Lyon');
    const { root } = await render(READ, { state: 'failed' });
    expect(root.textContent).not.toContain('Vers');
  });

  it('filtre par état, et ne propose d’en créer un qu’à qui peut écrire', async () => {
    const { fixture, page, root, list } = await render();
    expect(root.querySelector('[data-new-shipment]')).toBeNull();
    page.tab.set('lost');
    await settled(fixture);
    expect(list.mock.calls).toEqual([['open'], ['lost']]);
    expect((await render(WRITE)).root.querySelector('[data-new-shipment]')).not.toBeNull();
  });
});
