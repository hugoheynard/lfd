import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { OrderDetail, type OrderAudience } from '@lfd/b2b-ui/order';
import type { AdminOrderAdjustments, AdminOrderBillable, CustomerOrderView } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { adminOrder } from './admin-order-fixture';

/**
 * **Le livré corrigé et le facturé sur le détail partagé** : réservés au
 * back-office. La boutique monte le même composant ; rien de ce qui suit ne
 * doit lui parvenir, même si un hôte le lui passait.
 */
@Component({
  imports: [OrderDetail],
  template: `<lfd-order-detail
    [audience]="audience()"
    [order]="order"
    [framed]="true"
    [adjustments]="adjustments"
    [billable]="billable"
  />`,
})
class Host {
  readonly audience = input<OrderAudience>('staff');
  protected readonly order: CustomerOrderView = {
    ...adminOrder(),
    settlement: 'paid',
    subtotalCents: 8_000,
    vatCents: 440,
    totalCents: 8_440,
    lines: [
      {
        sku: 'BUR',
        productName: 'Pain burger',
        unitPriceMillicents: 100_000,
        vatRate: 5.5,
        quantity: 80,
        saleUnit: 'piece',
        lineTotalCents: 8_000,
        pricing: null,
        allergens: null,
      },
    ],
  };
  protected readonly adjustments: AdminOrderAdjustments = {
    role: 'origin',
    supplements: [],
    corrections: [
      {
        recordedAt: '2026-11-30T12:00:00.000Z',
        reason: 'Autre — réalité',
        current: true,
        supplementOrderId: null,
        approval: null,
        articles: [
          { sku: 'BUR', productName: 'Pain burger', saleUnit: 'piece', ordered: 80, delivered: 50 },
        ],
      },
    ],
  };
  protected readonly billable: AdminOrderBillable = {
    subtotalCents: 5_000,
    discountCents: 0,
    voucherDiscountCents: 0,
    deliveryFeeCents: 0,
    lateFeeCents: 0,
    vatCents: 275,
    totalCents: 5_275,
    settledOn: '2026-12-01',
  };
}

function mount(audience: OrderAudience): HTMLElement {
  TestBed.resetTestingModule();
  const fixture = TestBed.createComponent(Host);
  fixture.componentRef.setInput('audience', audience);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

const squash = (text: string | null | undefined): string =>
  (text ?? '').replace(/\s+/gu, ' ').trim();

describe('OrderDetail — le livré corrigé et le facturé', () => {
  it('au back-office, la ligne corrigée dit commandé et livré', () => {
    const el = mount('staff');
    expect(squash(el.querySelector('[data-line-corrected="BUR"]')?.textContent)).toBe(
      '80 commandés · 50 livrés',
    );
  });

  it('au back-office, les montants disent le facturé quand il diffère', () => {
    const el = mount('staff');
    expect(squash(el.querySelector('.od-totals')?.textContent)).toMatch(/Facturé TTC 52,75\s€/u);
  });

  it('au client, ni livré corrigé ni facturé', () => {
    const el = mount('client');
    expect(el.querySelector('[data-line-corrected]')).toBeNull();
    expect(squash(el.querySelector('.od-totals')?.textContent)).not.toContain('Facturé');
  });
});
