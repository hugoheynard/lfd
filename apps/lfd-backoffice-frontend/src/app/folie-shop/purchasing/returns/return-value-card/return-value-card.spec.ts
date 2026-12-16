import { TestBed } from '@angular/core/testing';
import type { FolieShopSupplierReturnValueView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../../stock/__tests__/settled';
import { RETURN_VALUE, SHIPPED_RETURN } from '../__tests__/return-fixture';
import { SupplierReturnsService } from '../data/supplier-returns.service';
import { ReturnValueCard } from './return-value-card';

async function render(value: FolieShopSupplierReturnValueView) {
  const valueOf = vi.fn(async () => value);
  TestBed.configureTestingModule({
    providers: [{ provide: SupplierReturnsService, useValue: { valueOf } }],
  });
  const fixture = TestBed.createComponent(ReturnValueCard);
  fixture.componentRef.setInput('supplierReturn', SHIPPED_RETURN);
  await settled(fixture);
  return { fixture, root: fixture.nativeElement as HTMLElement, valueOf };
}

describe('ReturnValueCard', () => {
  it('compare l’avoir converti à la valeur sortie', async () => {
    const { root } = await render(RETURN_VALUE);
    expect(root.textContent).toContain('27,00');
    expect(root.textContent).toContain('1 € = 1,0832 USD');
    expect(root.querySelector('[data-outcome]')?.textContent).toMatch(/2,00.*de perte/u);
  });

  it('un avoir plus grand que la valeur n’est pas une perte', async () => {
    const { root } = await render({ ...RETURN_VALUE, varianceMillicents: '-100000' });
    expect(root.querySelector('[data-outcome]')?.textContent).toMatch(/^1,00.*de plus/u);
  });

  it('pas encore soldé, ne dit aucun résultat ; soldé, se relit', async () => {
    const { fixture, root, valueOf } = await render({
      ...RETURN_VALUE,
      status: 'shipped',
      credit: null,
      varianceMillicents: null,
    });
    expect(root.querySelector('[data-outcome]')).toBeNull();
    fixture.componentRef.setInput('supplierReturn', { ...SHIPPED_RETURN, status: 'settled' });
    await settled(fixture);
    expect(valueOf).toHaveBeenCalledTimes(2);
  });
});
