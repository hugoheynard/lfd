import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { WAREHOUSES } from '../__tests__/purchasing-fixture';
import type { WarehousesRead } from '../data/purchasing-references.service';
import { WarehouseField } from './warehouse-field';

async function render(warehouses: WarehousesRead | null): Promise<HTMLElement> {
  TestBed.resetTestingModule();
  const fixture = TestBed.createComponent(WarehouseField);
  fixture.componentRef.setInput('warehouses', warehouses);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('WarehouseField', () => {
  it('distingue la panne de l’absence d’entrepôt', async () => {
    const failed = await render({ state: 'failed' });
    expect(failed.querySelector('[data-warehouses-failed]')).not.toBeNull();
    const none = await render({ state: 'ready', warehouses: [] });
    expect(none.querySelector('[data-no-warehouse]')).not.toBeNull();
    expect(none.querySelector('fold-listbox')).toBeNull();
  });

  it('propose les entrepôts lus', async () => {
    const root = await render(WAREHOUSES);
    expect(root.querySelector('fold-listbox')).not.toBeNull();
  });
});
