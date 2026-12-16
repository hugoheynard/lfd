import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../__tests__/settled';
import { httpRefusal } from '../../transfers/__tests__/http-refusal';
import { RETURN } from '../__tests__/customer-return-fixture';
import { CustomerReturnValuesService } from '../data/customer-return-values.service';
import { CustomerReturnValueCard } from './customer-return-value-card';

const VALUE = {
  id: RETURN.id,
  reference: RETURN.reference,
  valueMillicents: '3000000',
  lines: [
    { sku: 'FS-A-M', locationId: 'loc_o', quantity: 2, valueMillicents: '2000000' },
    { sku: 'FS-A-M', locationId: 'loc_q', quantity: 1, valueMillicents: '1000000' },
  ],
};

describe('CustomerReturnValueCard', () => {
  it('dit le refus du serveur, puis la valeur de chaque verdict une fois relue', async () => {
    const one = vi
      .fn()
      .mockRejectedValueOnce(httpRefusal('Lecture refusée.'))
      .mockResolvedValue(VALUE);
    TestBed.configureTestingModule({
      providers: [{ provide: CustomerReturnValuesService, useValue: { one } }],
    });
    const fixture = TestBed.createComponent(CustomerReturnValueCard);
    fixture.componentRef.setInput('customerReturn', RETURN);
    await settled(fixture);
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('Lecture refusée.');
    await fixture.componentInstance.load();
    await settled(fixture);
    expect(root.querySelector('[data-total]')?.textContent).toContain('30,00');
    const rows = [...root.querySelectorAll('tbody tr')].map((row) => row.textContent);
    expect(rows[0]).toMatch(/T-shirt Folie.*Remise en vente.*20,00/su);
    expect(rows[1]).toMatch(/Abîmée.*10,00/su);
  });
});
