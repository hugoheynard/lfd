import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { LOCATIONS, QUARANTINE } from '../../stock/__tests__/stock-fixture';
import type { WarehousesRead } from '../data/purchasing-warehouses.service';
import { WarehouseField } from './warehouse-field';

async function render(warehouses: WarehousesRead | null): Promise<HTMLElement> {
  TestBed.resetTestingModule();
  const fixture = TestBed.createComponent(WarehouseField);
  fixture.componentRef.setInput('warehouses', warehouses);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('WarehouseField', () => {
  it('dit le droit qui manque, sans champ vide', async () => {
    const root = await render({ state: 'forbidden' });
    expect(root.querySelector('[data-warehouses-forbidden]')).not.toBeNull();
    expect(root.querySelector('fold-listbox')).toBeNull();
  });

  it('distingue la panne de l’absence d’entrepôt', async () => {
    const failed = await render({ state: 'failed' });
    expect(failed.querySelector('[data-warehouses-failed]')).not.toBeNull();
    const none = await render({ state: 'ready', locations: [QUARANTINE] });
    expect(none.querySelector('[data-no-warehouse]')).not.toBeNull();
  });

  it('propose les entrepôts lus', async () => {
    const root = await render({ state: 'ready', locations: LOCATIONS });
    expect(root.querySelector('fold-listbox')).not.toBeNull();
  });
});
