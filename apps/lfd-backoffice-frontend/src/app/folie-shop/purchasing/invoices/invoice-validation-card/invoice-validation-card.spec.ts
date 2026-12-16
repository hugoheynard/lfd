import { TestBed } from '@angular/core/testing';
import type { FolieShopSupplierInvoiceView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { INVOICE, LINE, SETTLED_INVOICE } from '../__tests__/invoice-fixture';
import { InvoiceValidationCard } from './invoice-validation-card';

async function render(invoice: FolieShopSupplierInvoiceView): Promise<HTMLElement> {
  const fixture = TestBed.createComponent(InvoiceValidationCard);
  fixture.componentRef.setInput('invoice', invoice);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('InvoiceValidationCard', () => {
  it('tant qu’un écart attend, dit lequel au lieu d’offrir le geste', async () => {
    const root = await render(INVOICE);
    expect(root.querySelector('[data-validate]')).toBeNull();
    expect(root.querySelector('[data-blockers]')?.textContent).toContain('Un écart reste');
  });

  it('explique ce que le geste fait à la valeur du stock', async () => {
    const root = await render(SETTLED_INVOICE);
    expect(root.querySelector('[data-validate]')).not.toBeNull();
    expect(root.querySelector('[data-changes-stock]')).not.toBeNull();
  });

  it('aux prix de la commande, dit que la valeur ne change pas', async () => {
    const root = await render({ ...INVOICE, lines: [{ ...LINE, gaps: [] }] });
    expect(root.querySelector('[data-same-prices]')).not.toBeNull();
    expect(root.querySelector('[data-changes-stock]')).toBeNull();
  });
});
