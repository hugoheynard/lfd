import { TestBed } from '@angular/core/testing';
import type { AddFolieShopLandedCostPayload } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { LandedCostForm } from './landed-cost-form';

function render() {
  const form = TestBed.createComponent(LandedCostForm).componentInstance;
  const sent: AddFolieShopLandedCostPayload[] = [];
  form.submitted.subscribe((payload) => sent.push(payload));
  return { form, sent };
}

describe('LandedCostForm', () => {
  it('donne des centimes entiers', () => {
    const { form, sent } = render();
    form.amount.set('1 250,15');
    form.kind.set('customs_duty');
    form.submit();
    expect(sent).toEqual([
      { kind: 'customs_duty', amountCents: 125_015, invoiceReference: null, allocation: 'value' },
    ]);
  });

  it('n’envoie ni zéro, ni un montant plus fin que le centime', () => {
    const { form, sent } = render();
    for (const raw of ['0', '12,345', '']) {
      form.amount.set(raw);
      form.submit();
    }
    expect(sent).toEqual([]);
  });
});
