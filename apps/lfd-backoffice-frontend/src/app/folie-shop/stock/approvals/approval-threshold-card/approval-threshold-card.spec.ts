import { TestBed } from '@angular/core/testing';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { settled } from '../../__tests__/settled';
import { grantReceiving } from '../../receiving/__tests__/receipt-fixture';
import { StockApprovalsService } from '../data/stock-approvals.service';
import { ApprovalThresholdCard } from './approval-threshold-card';

const VALUE_WRITE: readonly StaffPermission[] = [
  'folie_shop_stock_value:read',
  'folie_shop_stock_value:write',
];

async function render(amountCents: number | null, granted = VALUE_WRITE) {
  const setThreshold = vi.fn(async () => undefined);
  TestBed.configureTestingModule({
    providers: [
      grantReceiving(granted),
      {
        provide: StockApprovalsService,
        useValue: { threshold: async () => ({ amountCents }), setThreshold },
      },
      { provide: NotifyService, useValue: { success: vi.fn(), refused: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(ApprovalThresholdCard);
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, card: fixture.componentInstance, root, setThreshold };
}

describe('ApprovalThresholdCard', () => {
  it('pas réglé, explique que tout attend, et n’invente aucun montant', async () => {
    const { fixture, card, root, setThreshold } = await render(null);
    expect(root.querySelector('[data-unset]')?.textContent).toContain('deuxième');
    expect(card.amount()).toBe('');
    card.amount.set('150,50');
    await card.save();
    await settled(fixture);
    expect(setThreshold).toHaveBeenCalledWith(15_050);
    expect(root.querySelector('[data-threshold]')?.textContent).toContain('150,50');
  });

  it('zéro est un seuil ; un montant illisible ou inchangé ne part pas', async () => {
    const { card, root, setThreshold } = await render(0);
    expect(root.querySelector('[data-unset]')).toBeNull();
    expect(card.canSave()).toBe(false);
    card.amount.set('12,345');
    expect(card.canSave()).toBe(false);
    await card.save();
    expect(setThreshold).not.toHaveBeenCalled();
  });

  it('sans le droit d’écrire, se lit seulement', async () => {
    const { root } = await render(5_000, ['folie_shop_stock_value:read']);
    expect(root.textContent).toContain('50,00');
    expect(root.querySelector('form')).toBeNull();
  });
});
