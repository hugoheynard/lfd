import { TestBed } from '@angular/core/testing';
import type { FolieShopReceiptView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { deskDouble, panelsDouble, READY, RECEIPT } from '../__tests__/receipt-fixture';
import { ReceiptValidationCard } from './receipt-validation-card';

async function render(receipt: FolieShopReceiptView) {
  const { desk, provider } = deskDouble(receipt);
  const panels = panelsDouble(true);
  TestBed.configureTestingModule({
    providers: [
      provider,
      panels.provider,
      { provide: NotifyService, useValue: { success: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(ReceiptValidationCard);
  fixture.componentRef.setInput('receipt', receipt);
  await fixture.whenStable();
  return {
    fixture,
    card: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    desk,
    open: panels.open,
  };
}

describe('ReceiptValidationCard', () => {
  it('dit ce qui manque, taux compris, et bloque le bouton', async () => {
    const { card, root, open } = await render(RECEIPT);
    expect(root.querySelector('[data-blockers]')?.textContent).toContain('Valeur du stock');
    expect(root.querySelector<HTMLButtonElement>('[data-validate]')?.disabled).toBe(true);
    await card.validate();
    expect(open).not.toHaveBeenCalled();
  });

  it('une lecture en attente retient la validation, avec sa raison', async () => {
    const { fixture, card, root, desk, open } = await render(READY);
    desk.holdsBack.set('2 lectures attendent.');
    await fixture.whenStable();
    expect(root.textContent).toContain('2 lectures attendent.');
    await card.validate();
    expect(open).not.toHaveBeenCalled();
  });

  it('relit avant d’ouvrir le récapitulatif : ce qui vient d’apparaître le retient', async () => {
    const { card, desk, open } = await render(READY);
    desk.refresh.mockImplementationOnce(async () => {
      desk.receipt.set(RECEIPT);
      return undefined;
    });
    await card.validate();
    expect(open).not.toHaveBeenCalled();
    desk.receipt.set(READY);
    await card.validate();
    expect(open.mock.calls[0]?.[1].data).toEqual({ receipt: READY });
  });
});
