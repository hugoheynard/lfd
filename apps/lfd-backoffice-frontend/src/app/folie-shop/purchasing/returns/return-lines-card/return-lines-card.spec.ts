import { TestBed } from '@angular/core/testing';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { settled } from '../../../stock/__tests__/settled';
import { StockLevelsService } from '../../../stock/data/stock-levels.service';
import { StockLocationsService } from '../../../stock/data/stock-locations.service';
import { grant, WRITE } from '../../__tests__/purchasing-fixture';
import { RETURN, RETURN_WRITE } from '../__tests__/return-fixture';
import { SupplierReturnsService } from '../data/supplier-returns.service';
import { ReturnLinesCard } from './return-lines-card';

async function render(editable: boolean, granted: readonly StaffPermission[] = RETURN_WRITE) {
  const removeLine = vi.fn(async () => undefined);
  const list = vi.fn(async () => []);
  TestBed.configureTestingModule({
    providers: [
      grant(granted),
      { provide: NotifyService, useValue: { success: () => {}, refused: () => {} } },
      { provide: SupplierReturnsService, useValue: { removeLine } },
      { provide: StockLocationsService, useValue: { list } },
      { provide: StockLevelsService, useValue: { at: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(ReturnLinesCard);
  fixture.componentRef.setInput('supplierReturn', RETURN);
  fixture.componentRef.setInput('editable', editable);
  await settled(fixture);
  return { root: fixture.nativeElement as HTMLElement, removeLine, list };
}

describe('ReturnLinesCard', () => {
  it('dit d’où part chaque article, et pourquoi', async () => {
    const { root, list } = await render(false);
    const text = root.querySelector('tbody')?.textContent ?? '';
    for (const cell of ['T-shirt Folie, M, Noir', 'Abîmés de Lyon', 'QUARANTAINE', 'Défaut']) {
      expect(text).toContain(cell);
    }
    expect(root.querySelector('button, form')).toBeNull();
    expect(list).not.toHaveBeenCalled();
  });

  it('retire la ligne de cette adresse, pas une autre', async () => {
    const { root, removeLine } = await render(true);
    root.querySelector<HTMLButtonElement>('[data-remove-line]')?.click();
    expect(removeLine).toHaveBeenCalledWith('ret_1', {
      sku: 'FS-K7M3QT-M-03',
      locationId: 'loc_q',
      binId: 'bin_q',
    });
  });

  it('sans le droit du stock, n’appelle pas les emplacements et dit ce qui manque', async () => {
    const { root, list } = await render(true, WRITE);
    expect(list).not.toHaveBeenCalled();
    expect(root.querySelector('[data-stock-held]')).not.toBeNull();
  });
});
