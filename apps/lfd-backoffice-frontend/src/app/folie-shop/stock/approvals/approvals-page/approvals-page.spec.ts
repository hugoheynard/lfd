import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { FolieShopPendingApprovalsView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../__tests__/settled';
import { grantReceiving } from '../../receiving/__tests__/receipt-fixture';
import { StockApprovalsService } from '../data/stock-approvals.service';
import { ApprovalsPage } from './approvals-page';

const PENDING: FolieShopPendingApprovalsView = {
  counts: [
    {
      id: 'cnt_1',
      reference: 'INV-2020-7',
      locationName: 'Entrepôt de Lyon',
      lines: 2,
      valueMillicents: '2400000',
    },
  ],
  writeOffs: [
    {
      id: 'wof_1',
      reference: 'PER-2020-3',
      locationName: 'Boutique d’Annecy',
      lines: 1,
      valueMillicents: '0',
    },
  ],
};

async function render(pending: () => Promise<FolieShopPendingApprovalsView>) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grantReceiving(['folie_shop_stock_value:read']),
      {
        provide: StockApprovalsService,
        useValue: { pending, threshold: async () => ({ amountCents: null }) },
      },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(ApprovalsPage);
  await settled(fixture);
  return { root: fixture.nativeElement as HTMLElement, navigate };
}

describe('ApprovalsPage', () => {
  it('liste les inventaires et les pertes valorisés, et mène à chacun', async () => {
    const { root, navigate } = await render(async () => PENDING);
    expect(root.textContent).toContain('24,00');
    expect(root.textContent).toContain('Coût inconnu');
    const rows = root.querySelectorAll<HTMLElement>('tbody tr');
    expect(rows).toHaveLength(2);
    rows[1]?.click();
    expect(navigate).toHaveBeenCalledWith(['/folie-shop/stock/approbations', 'pertes', 'wof_1']);
  });

  it('rien n’attend, ou rien ne répond : deux phrases différentes', async () => {
    const empty = await render(async () => ({ counts: [], writeOffs: [] }));
    expect(empty.root.textContent).toContain('Rien n’attend');
    TestBed.resetTestingModule();
    const failed = await render(() => Promise.reject(new Error('réseau')));
    expect(failed.root.textContent).toContain('Impossible de charger ce qui attend');
  });
});
