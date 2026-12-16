import { TestBed } from '@angular/core/testing';
import type { FolieShopPackingListReductionView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { packingReduction } from '../__tests__/packing-fixture';
import { PackingReductions } from './packing-reductions';

async function render(reductions: readonly FolieShopPackingListReductionView[]) {
  const fixture = TestBed.createComponent(PackingReductions);
  fixture.componentRef.setInput('reductions', reductions);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('PackingReductions', () => {
  it('dit ce qui part et ce qui baisse, la commande soldée en premier', async () => {
    const root = await render([
      packingReduction({ orderItemId: 'a', sku: 'FS-BAISSE', after: 4 }),
      packingReduction({ orderItemId: 'b', sku: 'FS-PART', orderClosed: true }),
    ]);
    const rows = [...root.querySelectorAll('tbody tr')].map((row) => row.textContent);
    expect(rows[0]).toContain('FS-PART');
    expect(rows[0]).toContain('Retiré');
    expect(rows[0]).toContain('ne pourront pas y être remises');
    expect(rows[1]).toContain('FS-BAISSE');
    expect(rows[1]).not.toContain('Retiré');
    expect(root.querySelectorAll('[data-closed]')).toHaveLength(1);
  });

  it('une commande en cours ne porte pas l’avertissement', async () => {
    const root = await render([packingReduction()]);
    expect(root.textContent).toContain('Retiré');
    expect(root.querySelector('[data-closed]')).toBeNull();
  });
});
