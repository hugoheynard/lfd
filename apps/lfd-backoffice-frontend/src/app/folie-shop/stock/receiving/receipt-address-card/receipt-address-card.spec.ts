import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { LOCATIONS } from '../../__tests__/stock-fixture';
import { deskDouble, RECEIPT } from '../__tests__/receipt-fixture';
import { ReceiptsService } from '../data/receipts.service';
import { ReceiptAddressCard } from './receipt-address-card';

async function render(locations: typeof LOCATIONS) {
  const { desk, provider } = deskDouble();
  const changeBin = vi.fn(async () => undefined);
  TestBed.configureTestingModule({
    providers: [provider, { provide: ReceiptsService, useValue: { changeBin } }],
  });
  const fixture = TestBed.createComponent(ReceiptAddressCard);
  fixture.componentRef.setInput('receipt', RECEIPT);
  fixture.componentRef.setInput('locations', locations);
  fixture.componentRef.setInput('editable', true);
  await fixture.whenStable();
  return {
    card: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    desk,
    changeBin,
  };
}

describe('ReceiptAddressCard', () => {
  it('montre l’adresse, et n’envoie qu’une autre', async () => {
    const { card, root, desk, changeBin } = await render(LOCATIONS);
    expect(root.textContent).toContain('Entrepôt de Lyon, adresse GENERAL');
    expect(card.canSave()).toBe(false);
    card.binId.set('bin_a');
    await card.save();
    expect(changeBin).toHaveBeenCalledWith('rcp_1', 'bin_a');
    expect(desk.refresh).toHaveBeenCalled();
  });

  it('sans les emplacements, le dit et ne propose rien', async () => {
    const { root } = await render([]);
    expect(root.textContent).toContain('ne se charge pas');
    expect(root.querySelector('form')).toBeNull();
  });
});
