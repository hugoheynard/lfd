import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../__tests__/settled';
import { httpRefusal } from '../../transfers/__tests__/http-refusal';
import { ORDER } from '../__tests__/kit-fixture';
import { KitValuesService } from '../data/kit-values.service';
import { KitOrderValueCard } from './kit-order-value-card';

describe('KitOrderValueCard', () => {
  it('dit le refus du serveur, puis la valeur une fois relue', async () => {
    const one = vi
      .fn()
      .mockRejectedValueOnce(httpRefusal('Lecture refusée.'))
      .mockResolvedValue({
        ...ORDER,
        valueMillicents: '3000000',
        lines: ORDER.lines.map((line) => ({ ...line, valueMillicents: '1500000' })),
      });
    TestBed.configureTestingModule({
      providers: [{ provide: KitValuesService, useValue: { one } }],
    });
    const fixture = TestBed.createComponent(KitOrderValueCard);
    fixture.componentRef.setInput('orderId', 'kor_1');
    await settled(fixture);
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('Lecture refusée.');
    await fixture.componentInstance.load();
    await settled(fixture);
    expect(root.querySelector('[data-total]')?.textContent).toContain('30,00');
    expect(root.textContent).toContain('15,00');
  });
});
