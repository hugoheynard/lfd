import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { LOCATIONS } from '../../stock/__tests__/stock-fixture';
import { settled } from '../../stock/__tests__/settled';
import { StockLocationsService } from '../../stock/data/stock-locations.service';
import { grant, READ, SHIPMENT, WRITE } from '../__tests__/purchasing-fixture';
import { ShipmentsService } from '../data/shipments.service';
import { ShipmentsPage } from './shipments-page';

const ON_TIME = { ...SHIPMENT, id: 'a', reference: 'A-TEMPS' };
const LATE = { ...SHIPMENT, id: 'b', reference: 'B-RETARD', late: true };

async function render(granted: readonly StaffPermission[] = READ) {
  TestBed.resetTestingModule();
  const list = vi.fn(async () => [ON_TIME, LATE]);
  const locations = vi.fn(async () => LOCATIONS);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grant(granted),
      { provide: ShipmentsService, useValue: { list } },
      { provide: StockLocationsService, useValue: { list: locations } },
    ],
  });
  const fixture = TestBed.createComponent(ShipmentsPage);
  await settled(fixture);
  return {
    fixture,
    page: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    list,
    locations,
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

  it('sans le droit du stock, ni appel ni colonne « Vers »', async () => {
    const { root, locations } = await render();
    expect(locations).not.toHaveBeenCalled();
    expect(root.textContent).not.toContain('Vers');
    const allowed = await render([...READ, 'folie_shop_stock:read']);
    expect(allowed.root.textContent).toContain('Entrepôt de Lyon');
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
