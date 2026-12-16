import { TestBed } from '@angular/core/testing';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../../stock/__tests__/settled';
import { CURRENCIES, SUPPLIER } from '../../__tests__/purchasing-fixture';
import { PurchasingReferencesService } from '../../data/purchasing-references.service';
import { SuppliersService } from '../../data/suppliers.service';
import { SHIPPED_RETURN } from '../__tests__/return-fixture';
import { SupplierReturnsService } from '../data/supplier-returns.service';
import { CreditReturnPanel } from './credit-return-panel';

async function render() {
  const credit = vi.fn(async (_id: string, _payload: unknown): Promise<void> => undefined);
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: SupplierReturnsService, useValue: { credit } },
      { provide: SuppliersService, useValue: { one: async () => SUPPLIER } },
      { provide: PurchasingReferencesService, useValue: { currencies: async () => CURRENCIES } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(CreditReturnPanel);
  fixture.componentRef.setInput('data', { supplierReturn: SHIPPED_RETURN });
  await settled(fixture);
  const panel = fixture.componentInstance;
  panel.number.set(' AV-9 ');
  panel.issuedOn.set('2020-03-10');
  return { panel, credit, close };
}

describe('CreditReturnPanel', () => {
  it('propose la devise du fournisseur, et demande alors le taux', async () => {
    const { panel, credit, close } = await render();
    expect(panel.currencyCode()).toBe('USD');
    panel.amount.set('27,08');
    expect(panel.canSubmit()).toBe(false);
    panel.perEuro.set('1,0832');
    await Promise.all([panel.submit(), panel.submit()]);
    expect(credit).toHaveBeenCalledExactlyOnceWith('ret_1', {
      number: 'AV-9',
      issuedOn: '2020-03-10',
      currencyCode: 'USD',
      amountMinor: 2_708,
      perEuro: '1.0832',
    });
    expect(close).toHaveBeenCalledWith(true);
  });

  it('en euros, part sans taux, même si on en avait saisi un', async () => {
    const { panel, credit } = await render();
    panel.perEuro.set('1,0832');
    panel.currencyCode.set('EUR');
    panel.amount.set('25');
    await panel.submit();
    expect(credit.mock.calls[0]?.[1]).toMatchObject({ amountMinor: 2_500, perEuro: null });
  });

  it('suit les décimales de la devise, et refuse zéro', async () => {
    const { panel } = await render();
    panel.currencyCode.set('JPY');
    panel.perEuro.set('160');
    panel.amount.set('25,5');
    expect(panel.canSubmit()).toBe(false);
    panel.amount.set('0');
    expect(panel.canSubmit()).toBe(false);
    panel.amount.set('2500');
    expect(panel.canSubmit()).toBe(true);
  });
});
