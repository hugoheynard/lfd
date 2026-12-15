import { TestBed } from '@angular/core/testing';
import type { FolieShopTransferView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { deskDouble, SHIPPED } from '../__tests__/transfer-fixture';
import { TransfersService } from '../data/transfers.service';
import { TransferSummaryCard } from './transfer-summary-card';

async function render(transfer: FolieShopTransferView) {
  const { desk, provider } = deskDouble(transfer);
  const changeArrival = vi.fn(async () => undefined);
  TestBed.configureTestingModule({
    providers: [
      provider,
      { provide: TransfersService, useValue: { changeArrival } },
      { provide: NotifyService, useValue: { success: vi.fn(), refused: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(TransferSummaryCard);
  fixture.componentRef.setInput('transfer', transfer);
  fixture.componentRef.setInput('editable', true);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { card: fixture.componentInstance, root, desk, changeArrival };
}

describe('TransferSummaryCard', () => {
  it('dit le trajet, l’état et le retard, et corrige le jour prévu', async () => {
    const { card, root, desk, changeArrival } = await render({ ...SHIPPED, late: true });
    expect(root.textContent).toContain('Entrepôt de Lyon');
    expect(root.textContent).toContain('Boutique d’Annecy');
    expect(root.querySelector('[data-late]')).not.toBeNull();
    await card.changeDay('2020-04-01');
    expect(changeArrival).toHaveBeenCalledWith('trf_1', '2020-04-01');
    expect(desk.refresh).toHaveBeenCalled();
  });

  it('réceptionné, le jour prévu ne se change plus', async () => {
    const { root } = await render({ ...SHIPPED, status: 'received' });
    expect(root.querySelector('app-day-form')).toBeNull();
  });
});
