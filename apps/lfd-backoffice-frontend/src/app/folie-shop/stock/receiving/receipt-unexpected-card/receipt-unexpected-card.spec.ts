import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { deskDouble, panelsDouble, RECEIPT } from '../__tests__/receipt-fixture';
import { ReceiptsService } from '../data/receipts.service';
import { ReceiptUnexpectedCard } from './receipt-unexpected-card';

async function render(panelResult: unknown) {
  const { desk, provider } = deskDouble();
  const panels = panelsDouble(panelResult);
  const declareOffOrder = vi.fn(async () => undefined);
  TestBed.configureTestingModule({
    providers: [
      provider,
      panels.provider,
      { provide: ReceiptsService, useValue: { declareOffOrder } },
    ],
  });
  const fixture = TestBed.createComponent(ReceiptUnexpectedCard);
  const [first] = RECEIPT.lines;
  fixture.componentRef.setInput('receipt', {
    ...RECEIPT,
    lines: first === undefined ? [] : [{ ...first, sku: 'FS-Y-S', attached: true }],
  });
  fixture.componentRef.setInput('editable', true);
  await fixture.whenStable();
  return {
    card: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    desk,
    declareOffOrder,
  };
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));

describe('ReceiptUnexpectedCard', () => {
  it('montre ce qui reste à décider et ce qui est rattaché', async () => {
    const { card, root } = await render(undefined);
    expect(card.rows().map((row) => [row.sku, row.decided])).toEqual([
      ['FS-X-L', false],
      ['FS-Y-S', true],
    ]);
    expect(root.textContent).toContain('À décider');
    expect(root.textContent).toContain('Commande PO-1');
  });

  it('déclare hors commande, puis relit', async () => {
    const { root, desk, declareOffOrder } = await render(undefined);
    root.querySelector<HTMLButtonElement>('[data-off-order]')?.click();
    await settle();
    expect(declareOffOrder).toHaveBeenCalledWith('rcp_1', 'FS-X-L');
    expect(desk.refresh).toHaveBeenCalledOnce();
  });

  it('un rattachement abandonné ne relit rien', async () => {
    const { root, desk } = await render(undefined);
    root.querySelector<HTMLButtonElement>('[data-attach]')?.click();
    await settle();
    expect(desk.refresh).not.toHaveBeenCalled();
  });
});
