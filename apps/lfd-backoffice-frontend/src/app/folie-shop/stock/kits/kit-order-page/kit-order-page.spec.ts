import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopKitOrderView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../__tests__/settled';
import { grantReceiving, STOCK_WRITE } from '../../receiving/__tests__/receipt-fixture';
import { ORDER } from '../__tests__/kit-fixture';
import { KitValuesService } from '../data/kit-values.service';
import { KitsService } from '../data/kits.service';
import { KitOrderPage } from './kit-order-page';

async function render(
  order: () => Promise<FolieShopKitOrderView>,
  granted: readonly StaffPermission[],
) {
  const value = vi.fn(async (_id: string) => ({
    ...ORDER,
    valueMillicents: '4500000',
    lines: ORDER.lines.map((line) => ({ ...line, valueMillicents: '2250000' })),
  }));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grantReceiving(granted),
      { provide: KitsService, useValue: { order } },
      { provide: KitValuesService, useValue: { one: value } },
    ],
  });
  const fixture = TestBed.createComponent(KitOrderPage);
  fixture.componentRef.setInput('id', 'kor_1');
  await settled(fixture);
  return { root: fixture.nativeElement as HTMLElement, value };
}

describe('KitOrderPage', () => {
  it('montre les pièces, et mène au geste inverse ; sans le droit, aucun appel de valeur', async () => {
    const { root, value } = await render(async () => ORDER, STOCK_WRITE);
    expect(root.textContent).toContain('Assemblage KIT-2020-0001');
    expect(root.textContent).toContain('3 kits, entrés au stock');
    expect(root.querySelector('[data-inverse] a')?.getAttribute('href')).toContain(
      'recette=kit_1&geste=disassemble',
    );
    expect(value).not.toHaveBeenCalled();
    expect(root.textContent).not.toContain('€');
  });

  it('avec le droit de la valeur, la montre', async () => {
    const { root, value } = await render(
      async () => ORDER,
      ['folie_shop_stock:read', 'folie_shop_stock_value:read'],
    );
    expect(value).toHaveBeenCalledExactlyOnceWith('kor_1');
    expect(root.querySelector('[data-total]')?.textContent).toContain('45,00');
    expect(root.querySelector('[data-inverse] a')).toBeNull();
  });

  it('un échec de chargement se dit', async () => {
    const { root } = await render(() => Promise.reject(new Error('réseau')), STOCK_WRITE);
    expect(root.textContent).toContain('Impossible de charger l’assemblage');
  });
});
