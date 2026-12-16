import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { deskDouble, RECEIPT } from '../__tests__/receipt-fixture';
import { ReceiptsService } from '../data/receipts.service';
import { ReceiptSetAsideCard } from './receipt-set-aside-card';

describe('ReceiptSetAsideCard', () => {
  it('nomme le code et la raison, et écarte la lecture', async () => {
    const { desk, provider } = deskDouble();
    const dismissScan = vi.fn(async () => undefined);
    TestBed.configureTestingModule({
      providers: [provider, { provide: ReceiptsService, useValue: { dismissScan } }],
    });
    const fixture = TestBed.createComponent(ReceiptSetAsideCard);
    fixture.componentRef.setInput('receipt', RECEIPT);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('999');
    expect(root.textContent).toContain('Aucun article n’a ce code');
    const [scan] = RECEIPT.setAside;
    if (scan !== undefined) {
      await fixture.componentInstance.dismiss(scan);
    }
    expect(dismissScan).toHaveBeenCalledWith('rcp_1', 's9');
    expect(desk.refresh).toHaveBeenCalled();
  });
});
