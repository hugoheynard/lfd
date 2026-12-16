import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { settled } from '../../__tests__/settled';
import { COUNT } from '../../counts/__tests__/count-fixture';
import { StockCountsService } from '../../counts/data/stock-counts.service';
import { grantReceiving } from '../../receiving/__tests__/receipt-fixture';
import { httpRefusal } from '../../transfers/__tests__/http-refusal';
import { COUNT_VALUE, WRITE_OFF_VALUE } from '../__tests__/approval-fixture';
import { StockApprovalsService } from '../data/stock-approvals.service';
import { ApprovalPage } from './approval-page';

const VALUE: readonly StaffPermission[] = [
  'folie_shop_stock_value:read',
  'folie_shop_stock_value:write',
];

async function render(
  kind: 'inventaires' | 'pertes',
  granted: readonly StaffPermission[],
  participant = 'u2',
) {
  const api = {
    count: vi.fn(async () => COUNT_VALUE),
    approveCount: vi.fn(async (): Promise<void> => undefined),
    sendBackCount: vi.fn(async () => undefined),
    writeOff: vi.fn(async () => ({ ...WRITE_OFF_VALUE, declaredBy: participant })),
    approveWriteOff: vi.fn(async () => undefined),
    rejectWriteOff: vi.fn(async () => undefined),
  };
  const one = vi.fn(async () => ({
    ...COUNT,
    participants: [{ staffUserId: participant, role: 'counted' as const }],
  }));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grantReceiving(granted),
      { provide: StockApprovalsService, useValue: api },
      { provide: StockCountsService, useValue: { one } },
      { provide: NotifyService, useValue: { success: vi.fn(), refused: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(ApprovalPage);
  fixture.componentRef.setInput('kind', kind);
  fixture.componentRef.setInput('id', kind === 'pertes' ? 'wof_1' : 'cnt_1');
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, page: fixture.componentInstance, root, api, one };
}

describe('ApprovalPage', () => {
  it('une personne qui a compté ne se voit pas proposer d’approuver', async () => {
    const { root } = await render('inventaires', [...VALUE, 'folie_shop_stock:read'], 'u1');
    expect(root.querySelector('[data-own]')).not.toBeNull();
    expect(root.querySelector('[data-approve]')).toBeNull();
  });

  it('sans le droit du stock, ne demande pas la fiche, et dit qu’elle ne sait pas', async () => {
    const { root, one } = await render('inventaires', VALUE);
    expect(one).not.toHaveBeenCalled();
    expect(root.querySelector('[data-unknown]')).not.toBeNull();
  });

  it('approuve ce qui a été relu, pas ce qui a changé depuis', async () => {
    const { fixture, page, root, api } = await render('inventaires', VALUE);
    api.count.mockResolvedValueOnce({ ...COUNT_VALUE, gaps: COUNT_VALUE.gaps.slice(1) });
    await page.approve();
    await settled(fixture);
    expect(api.approveCount).not.toHaveBeenCalled();
    expect(root.querySelector('[data-changed]')).not.toBeNull();
    await page.approve();
    expect(api.approveCount).not.toHaveBeenCalled();
    await page.approve();
    expect(api.approveCount).toHaveBeenCalledWith('cnt_1');
  });

  it('montre le refus du serveur avec ses mots', async () => {
    const { fixture, page, root, api } = await render('inventaires', VALUE);
    api.approveCount.mockRejectedValueOnce(httpRefusal('Renvoyez-le au comptage.'));
    await page.approve();
    await settled(fixture);
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('Renvoyez-le');
  });

  it('une perte se refuse avec son motif ; qui l’a déclarée ne l’approuve pas', async () => {
    const { page, root, api } = await render('pertes', VALUE, 'u1');
    expect(root.querySelector('[data-own]')?.textContent).toContain('déclaré');
    await page.refuse('Retrouvée.');
    expect(api.rejectWriteOff).toHaveBeenCalledWith('wof_1', 'Retrouvée.');
  });

  it('sans le droit d’écrire, ou une fois décidé, aucune décision', async () => {
    const reader = await render('inventaires', ['folie_shop_stock_value:read']);
    expect(reader.root.querySelector('app-approval-decision-card')).toBeNull();
    TestBed.resetTestingModule();
    const { fixture, page, root, api } = await render('inventaires', VALUE);
    api.count.mockResolvedValue({ ...COUNT_VALUE, status: 'validated' });
    await page.load();
    await settled(fixture);
    expect(root.querySelector('[data-decided]')).not.toBeNull();
    expect(root.querySelector('app-approval-decision-card')).toBeNull();
  });
});
