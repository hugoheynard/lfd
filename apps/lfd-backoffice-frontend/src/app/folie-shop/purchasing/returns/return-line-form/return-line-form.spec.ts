import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { settled } from '../../../stock/__tests__/settled';
import { AT_WAREHOUSE, LOCATIONS } from '../../../stock/__tests__/stock-fixture';
import { StockLevelsService } from '../../../stock/data/stock-levels.service';
import { StockLocationsService } from '../../../stock/data/stock-locations.service';
import { SupplierReturnsService } from '../data/supplier-returns.service';
import { ReturnLineForm } from './return-line-form';

async function render() {
  const setLine = vi.fn(async () => undefined);
  TestBed.configureTestingModule({
    providers: [
      { provide: NotifyService, useValue: { success: () => {}, refused: () => {} } },
      { provide: SupplierReturnsService, useValue: { setLine } },
      { provide: StockLocationsService, useValue: { list: async () => LOCATIONS } },
      { provide: StockLevelsService, useValue: { at: async () => [AT_WAREHOUSE] } },
    ],
  });
  const fixture = TestBed.createComponent(ReturnLineForm);
  fixture.componentRef.setInput('returnId', 'ret_1');
  await settled(fixture);
  return { fixture, form: fixture.componentInstance, setLine };
}

describe('ReturnLineForm', () => {
  it('ne propose que ce que l’adresse tient, et envoie d’où partent les pièces', async () => {
    const { fixture, form, setLine } = await render();
    form.locationId.set('loc_w');
    form.binId.set('bin_g');
    await settled(fixture);
    expect(form.skuOptions()).toEqual([
      { value: AT_WAREHOUSE.sku, label: `${AT_WAREHOUSE.sku} — 3 pièces` },
    ]);
    form.sku.set(AT_WAREHOUSE.sku);
    form.pieces.set(2);
    expect(form.canSubmit()).toBe(false);
    form.reason.set('defect');
    await Promise.all([form.submit(), form.submit()]);
    expect(setLine).toHaveBeenCalledExactlyOnceWith('ret_1', {
      sku: AT_WAREHOUSE.sku,
      locationId: 'loc_w',
      binId: 'bin_g',
      pieces: 2,
      reason: 'defect',
    });
  });

  it('changer d’adresse oublie l’article', async () => {
    const { fixture, form } = await render();
    form.locationId.set('loc_w');
    form.binId.set('bin_g');
    await settled(fixture);
    form.sku.set(AT_WAREHOUSE.sku);
    form.binId.set('bin_a');
    await settled(fixture);
    expect(form.sku()).toBeNull();
  });
});
