import { TestBed } from '@angular/core/testing';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { SuppliersService } from '../data/suppliers.service';
import { SupplierPackPanel } from './supplier-pack-panel';

async function render() {
  const declarePack = vi.fn(async () => ({ id: 'pack_new' }));
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: SuppliersService, useValue: { declarePack } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(SupplierPackPanel);
  fixture.componentRef.setInput('data', { supplierId: 'sup_1', supplierName: 'Atelier Ningbo' });
  await fixture.whenStable();
  return { panel: fixture.componentInstance, declarePack, close };
}

describe('SupplierPackPanel', () => {
  it('envoie un assortiment, références en majuscules', async () => {
    const { panel, declarePack, close } = await render();
    panel.reference.set(' TS-12 ');
    panel.edit(0, { sku: 'fs-a-s', pieces: 4 });
    panel.add();
    expect(panel.canSubmit()).toBe(false);
    panel.edit(1, { sku: 'FS-A-M', pieces: 8 });
    await panel.submit();
    expect(declarePack).toHaveBeenCalledWith(
      {
        supplierId: 'sup_1',
        reference: 'TS-12',
        barcode: null,
        lines: [
          { sku: 'FS-A-S', pieces: 4 },
          { sku: 'FS-A-M', pieces: 8 },
        ],
      },
      expect.any(String),
    );
    expect(close).toHaveBeenCalledWith('pack_new');
  });

  it('retirer une ligne garde la saisie des autres', async () => {
    const { panel } = await render();
    panel.add();
    panel.edit(0, { sku: 'A' });
    panel.edit(1, { sku: 'B' });
    panel.remove(0);
    panel.add();
    expect(panel.lines().map(({ sku }) => sku)).toEqual(['B', '']);
    expect(new Set(panel.lines().map(({ key }) => key)).size).toBe(2);
  });
});
