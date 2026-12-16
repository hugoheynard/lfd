import { TestBed } from '@angular/core/testing';
import type { FolieShopPackingListRowView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { packingRow } from '../__tests__/packing-fixture';
import { PackingRowsTable } from './packing-rows-table';

async function render(rows: readonly FolieShopPackingListRowView[]) {
  const fixture = TestBed.createComponent(PackingRowsTable);
  fixture.componentRef.setInput('rows', rows);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    table: fixture.componentInstance,
    root,
    shown: () => root.querySelectorAll('tbody tr').length,
  };
}

describe('PackingRowsTable', () => {
  it('montre d’abord ce qu’il faut corriger, avec le message du serveur', async () => {
    const { fixture, table, root, shown } = await render([
      packingRow({ line: 2 }),
      packingRow({
        line: 3,
        outcome: 'problem',
        sku: null,
        message: 'Aucun article ne porte ce code.',
      }),
    ]);
    expect(shown()).toBe(1);
    expect(root.textContent).toContain('Aucun article ne porte ce code.');
    table.showAll.set(true);
    await fixture.whenStable();
    expect(shown()).toBe(2);
  });

  it('une correction garde les autres champs de sa ligne', async () => {
    const row = packingRow({ line: 3, outcome: 'problem' });
    const { table } = await render([row]);
    table.edit(row, { sku: 'FS-A-M' });
    table.edit(row, { pieces: 12 });
    expect(table.drafts().get(3)).toEqual({
      discarded: false,
      sku: 'FS-A-M',
      pieces: 12,
      carton: '',
    });
  });

  it('ne dessine pas un fichier entier, et dit ce qu’il cache', async () => {
    const rows = Array.from({ length: 250 }, (_, index) =>
      packingRow({ line: index + 2, outcome: 'problem' }),
    );
    const { root, shown } = await render(rows);
    expect(shown()).toBe(200);
    expect(root.querySelector('[data-hidden-rows]')?.textContent).toContain('50 lignes');
  });
});
