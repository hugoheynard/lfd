import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopCustomerReturnView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../__tests__/settled';
import { LOCATIONS } from '../../__tests__/stock-fixture';
import { StockLocationsService } from '../../data/stock-locations.service';
import { grantReceiving } from '../../receiving/__tests__/receipt-fixture';
import { VALUE_READ } from '../../value/__tests__/value-fixture';
import { RETURN } from '../__tests__/customer-return-fixture';
import { CustomerReturnValuesService } from '../data/customer-return-values.service';
import { CustomerReturnsService } from '../data/customer-returns.service';
import { CustomerReturnPage } from './customer-return-page';

async function render(
  one: () => Promise<FolieShopCustomerReturnView>,
  granted: readonly StaffPermission[] = ['folie_shop_stock:read'],
) {
  const value = vi.fn(async () => ({
    ...{ id: RETURN.id, reference: RETURN.reference, valueMillicents: '0', lines: [] },
  }));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grantReceiving(granted),
      { provide: CustomerReturnsService, useValue: { one } },
      { provide: CustomerReturnValuesService, useValue: { one: value } },
      { provide: StockLocationsService, useValue: { list: async () => LOCATIONS } },
    ],
  });
  const fixture = TestBed.createComponent(CustomerReturnPage);
  fixture.componentRef.setInput('id', 'crt_1');
  await settled(fixture);
  return { root: fixture.nativeElement as HTMLElement, value };
}

describe('CustomerReturnPage', () => {
  it('dit chaque verdict et où la pièce est rentrée, sans appeler la valeur', async () => {
    const { root, value } = await render(async () => RETURN);
    const rows = [...root.querySelectorAll('tbody tr')].map((row) => row.textContent);
    expect(rows[0]).toMatch(/Abîmée.*Abîmés de Lyon/su);
    expect(rows[1]).toMatch(/Absente du colis.*Nulle part/su);
    expect(rows[2]).toMatch(/Remise en vente.*Site web/su);
    expect(value).not.toHaveBeenCalled();
    expect(root.querySelector('app-customer-return-value-card')).toBeNull();
  });

  it('avec le droit de la valeur, la lit', async () => {
    const { value } = await render(async () => RETURN, VALUE_READ);
    expect(value).toHaveBeenCalledWith('crt_1');
  });

  it('un échec de chargement se dit', async () => {
    const { root } = await render(() => Promise.reject(new Error('réseau')));
    expect(root.textContent).toContain('Impossible de charger le retour');
  });
});
