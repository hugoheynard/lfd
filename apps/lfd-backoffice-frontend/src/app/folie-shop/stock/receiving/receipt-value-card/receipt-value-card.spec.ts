import { TestBed } from '@angular/core/testing';
import type { FolieShopReceiptValueView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../__tests__/settled';
import { deskDouble, grantReceiving, RECEIPT } from '../__tests__/receipt-fixture';
import { ReceiptValuesService } from '../data/receipt-values.service';
import { ReceiptValueCard } from './receipt-value-card';

const VALUE: FolieShopReceiptValueView = {
  id: 'rcp_1',
  shipmentReference: 'MSKU-1',
  status: 'counting',
  currencies: [{ code: 'USD', rate: null }],
  entered: null,
};

async function render(
  value: FolieShopReceiptValueView,
  granted: readonly StaffPermission[],
  status: 'counting' | 'validated' = 'counting',
) {
  const one = vi.fn(async () => value);
  TestBed.configureTestingModule({
    providers: [
      deskDouble().provider,
      grantReceiving(granted),
      { provide: ReceiptValuesService, useValue: { one } },
    ],
  });
  const fixture = TestBed.createComponent(ReceiptValueCard);
  fixture.componentRef.setInput('receipt', { ...RECEIPT, status });
  await settled(fixture);
  return { fixture, root: fixture.nativeElement as HTMLElement, one };
}

describe('ReceiptValueCard', () => {
  it('qui ne fait que lire voit le taux manquant, sans formulaire', async () => {
    const { root } = await render(VALUE, ['folie_shop_stock_value:read']);
    expect(root.textContent).toContain('Taux pas encore saisi');
    expect(root.querySelector('form')).toBeNull();
  });

  it('un compté de plus ne redemande pas la valeur', async () => {
    const { fixture, root, one } = await render(VALUE, ['folie_shop_stock_value:write']);
    expect(root.querySelector('form')).not.toBeNull();
    fixture.componentRef.setInput('receipt', { ...RECEIPT, setAside: [] });
    await settled(fixture);
    expect(one).toHaveBeenCalledOnce();
  });

  it('validée, montre ce qui est entré en euros et les frais non portés', async () => {
    const { root } = await render(
      {
        ...VALUE,
        status: 'validated',
        currencies: [],
        entered: {
          lines: [
            {
              lineId: 'l1',
              orderReference: 'PO-1',
              sku: 'FS-A-M',
              pieces: 10,
              unitPriceMinor: 500,
              currencyCode: 'USD',
              goodsMillicents: '4615800',
              landedMillicents: '100000',
              article: null,
            },
          ],
          offOrder: [],
          unallocatedMillicents: '250000',
          totalMillicents: '4715800',
        },
      },
      ['folie_shop_stock_value:write'],
      'validated',
    );
    expect(root.querySelector('[data-total]')?.textContent).toContain('47,16');
    expect(root.textContent).toContain('2,50');
    expect(root.querySelector('form')).toBeNull();
  });
});
