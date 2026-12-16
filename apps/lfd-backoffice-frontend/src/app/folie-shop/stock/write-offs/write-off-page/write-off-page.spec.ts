import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopWriteOffView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { settled } from '../../__tests__/settled';
import { grantReceiving } from '../../receiving/__tests__/receipt-fixture';
import { WRITE_OFF } from '../__tests__/write-off-fixture';
import { WriteOffsService } from '../data/write-offs.service';
import { WriteOffPage } from './write-off-page';

async function render(
  one: () => Promise<FolieShopWriteOffView>,
  granted: readonly StaffPermission[] = ['folie_shop_stock:read'],
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grantReceiving(granted),
      { provide: WriteOffsService, useValue: { one } },
    ],
  });
  const fixture = TestBed.createComponent(WriteOffPage);
  fixture.componentRef.setInput('id', 'wof_1');
  await settled(fixture);
  return fixture.nativeElement as HTMLElement;
}

describe('WriteOffPage', () => {
  it('en attente, dit que rien n’est sorti ; le lien d’approbation suit le droit', async () => {
    const root = await render(async () => WRITE_OFF);
    expect(root.querySelector('[data-pending]')?.textContent).toContain('encore au stock');
    expect(root.textContent).toContain('Dégât des eaux.');
    expect(root.querySelector('[data-approval-link]')).toBeNull();
    TestBed.resetTestingModule();
    const approver = await render(
      async () => WRITE_OFF,
      ['folie_shop_stock:read', 'folie_shop_stock_value:read'],
    );
    expect(approver.querySelector('[data-approval-link]')?.getAttribute('href')).toBe(
      '/folie-shop/stock/approbations/pertes/wof_1',
    );
  });

  it('refusée, montre le motif', async () => {
    const root = await render(async () => ({
      ...WRITE_OFF,
      status: 'rejected',
      rejectedAt: WRITE_OFF.declaredAt,
      rejectionReason: 'Retrouvée en réserve.',
    }));
    expect(root.querySelector('[data-rejected]')?.textContent).toContain('Retrouvée en réserve.');
  });

  it('un échec de chargement se dit', async () => {
    const root = await render(() => Promise.reject(new Error('réseau')));
    expect(root.textContent).toContain('Impossible de charger la perte');
  });
});
