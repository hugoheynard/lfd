import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopKitOrderView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { settled } from '../../__tests__/settled';
import { grantReceiving, STOCK_WRITE } from '../../receiving/__tests__/receipt-fixture';
import { ORDER } from '../__tests__/kit-fixture';
import { KitsService } from '../data/kits.service';
import { KitOrdersPage } from './kit-orders-page';

async function render(
  orders: () => Promise<readonly FolieShopKitOrderView[]>,
  granted: readonly StaffPermission[] = STOCK_WRITE,
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grantReceiving(granted),
      { provide: KitsService, useValue: { orders } },
    ],
  });
  const fixture = TestBed.createComponent(KitOrdersPage);
  await settled(fixture);
  return fixture.nativeElement as HTMLElement;
}

describe('KitOrdersPage', () => {
  it('montre le geste, le kit et l’adresse, sans montant', async () => {
    const root = await render(async () => [
      ORDER,
      { ...ORDER, id: 'k2', operation: 'disassemble' },
    ]);
    expect(root.textContent).toContain('KIT-2020-0001');
    expect(root.textContent).toContain('Désassemblage');
    expect(root.textContent).toContain('Entrepôt de Lyon, A-03-2');
    expect(root.textContent).not.toContain('€');
  });

  it('les gestes suivent le droit d’écrire ; un échec n’est pas un vide', async () => {
    const root = await render(async () => [], ['folie_shop_stock:read']);
    expect(root.querySelector('[data-assemble], [data-disassemble]')).toBeNull();
    expect(root.textContent).toContain('Aucun kit assemblé');
    TestBed.resetTestingModule();
    const failed = await render(() => Promise.reject(new Error('réseau')));
    expect(failed.querySelector('[data-disassemble]')?.getAttribute('href')).toContain(
      'geste=disassemble',
    );
    expect(failed.textContent).toContain('Impossible de charger les assemblages');
  });
});
