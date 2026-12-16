import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopPurchaseOrderView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../notify.service';
import { settled } from '../../stock/__tests__/settled';
import { httpRefusal } from '../../stock/transfers/__tests__/http-refusal';
import {
  CURRENCIES,
  DRAFT,
  grant,
  ORDER,
  READ,
  WAREHOUSES,
  WRITE,
} from '../__tests__/purchasing-fixture';
import { PurchaseOrdersService } from '../data/purchase-orders.service';
import { PurchasingReferencesService } from '../data/purchasing-references.service';
import { PurchasingValueService } from '../data/purchasing-value.service';
import { ORDER_BUDGET, SEASON_ROW } from '../planning/__tests__/planning-fixture';
import { SeasonBudgetsService } from '../planning/data/season-budgets.service';
import { SeasonsService } from '../planning/data/seasons.service';
import { PurchaseOrderPage } from './purchase-order-page';

const SEASONAL: FolieShopPurchaseOrderView = { ...DRAFT, seasonId: 'sea_1', seasonCode: 'PE27' };

async function render(
  order: FolieShopPurchaseOrderView,
  granted: readonly StaffPermission[] = WRITE,
) {
  const api = {
    one: vi.fn(async () => order),
    place: vi.fn(async () => undefined),
    close: vi.fn(async () => undefined),
    cancel: vi.fn(async () => undefined),
  };
  const pricingOf = vi.fn(() => new Promise(() => undefined));
  const ofOrder = vi.fn(async () => ORDER_BUDGET);
  const refused = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grant(granted),
      { provide: NotifyService, useValue: { success: () => {}, error: () => {}, refused } },
      { provide: PurchaseOrdersService, useValue: api },
      { provide: PurchasingValueService, useValue: { pricingOf } },
      { provide: SeasonBudgetsService, useValue: { ofOrder } },
      { provide: SeasonsService, useValue: { list: async () => [SEASON_ROW] } },
      {
        provide: PurchasingReferencesService,
        useValue: { warehouses: async () => WAREHOUSES, currencies: async () => CURRENCIES },
      },
    ],
  });
  const fixture = TestBed.createComponent(PurchaseOrderPage);
  fixture.componentRef.setInput('id', order.id);
  await settled(fixture);
  return {
    fixture,
    page: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    api,
    pricingOf,
    ofOrder,
    refused,
  };
}

describe('PurchaseOrderPage', () => {
  it('sans le droit de la valeur, ni carte de prix ni appel', async () => {
    const { root, pricingOf } = await render(ORDER);
    expect(root.querySelector('app-order-prices-card')).toBeNull();
    expect(pricingOf).not.toHaveBeenCalled();
  });

  it('avec le droit de la valeur, lit les prix par leur route', async () => {
    const { root, pricingOf } = await render(ORDER, [...READ, 'folie_shop_stock_value:read']);
    expect(root.querySelector('app-order-prices-card')).not.toBeNull();
    expect(pricingOf).toHaveBeenCalledWith('po_1');
  });

  it('nomme l’entrepôt sous le seul droit des achats', async () => {
    const { root } = await render(ORDER, READ);
    expect(root.textContent).toContain('Entrepôt de Lyon');
  });

  it('une ligne sans prix retient la commande et dit à qui s’adresser', async () => {
    const [first, ...rest] = DRAFT.lines;
    const lines = first === undefined ? [] : [{ ...first, priced: false }, ...rest];
    const { root } = await render({ ...DRAFT, lines });
    expect(root.querySelector('[data-place]')).toBeNull();
    expect(root.querySelector('[data-blocker]')?.textContent).toContain('Valeur du stock');
  });

  it('un brouillon se passe puis se relit ; il ne se solde pas', async () => {
    const { page, root, api } = await render(DRAFT);
    expect(root.querySelector('[data-place]')).not.toBeNull();
    expect(root.querySelector('[data-close]')).toBeNull();
    await Promise.all([page.place(), page.place()]);
    expect(api.place).toHaveBeenCalledExactlyOnceWith('po_1');
    expect(api.one).toHaveBeenCalledTimes(2);
  });

  it('refusée faute d’accord, garde les mots du serveur, sans lire de montant', async () => {
    const { fixture, page, root, api, ofOrder } = await render(SEASONAL);
    expect(root.querySelector('[data-budget-ask]')).not.toBeNull();
    api.place.mockRejectedValueOnce(httpRefusal('Elle dépasse le budget de PE27.'));
    await page.place();
    await settled(fixture);
    expect(root.querySelector('[data-place-refused]')?.textContent).toContain('dépasse le budget');
    expect(ofOrder).not.toHaveBeenCalled();
    expect(root.querySelector('app-order-budget-card')).toBeNull();
  });

  it('compare au budget sous le droit de la valeur, et seulement avec une saison', async () => {
    const value: readonly StaffPermission[] = [...WRITE, 'folie_shop_stock_value:read'];
    expect((await render(DRAFT, value)).ofOrder).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    const { root, ofOrder } = await render(SEASONAL, value);
    expect(ofOrder).toHaveBeenCalledWith('po_1');
    expect(root.querySelector('app-order-budget-card')).not.toBeNull();
  });

  it('refusée à l’annulation, montre le refus du serveur', async () => {
    const { page, api, refused } = await render(ORDER);
    const error = new Error('MSCU-1 en emporte des pièces');
    api.cancel.mockRejectedValueOnce(error);
    await page.cancel();
    expect(refused).toHaveBeenCalledWith(error, 'La commande n’a pas pu être annulée.');
  });

  it('soldée ou lue sans droit d’écriture, ne montre aucun geste', async () => {
    const closed = await render({ ...ORDER, status: 'closed' });
    const reader = closed.root.querySelector('[data-close], [data-cancel], [data-place]');
    expect(reader).toBeNull();
    TestBed.resetTestingModule();
    const { root } = await render(ORDER, READ);
    expect(root.querySelector('[data-close], [data-cancel], [data-place]')).toBeNull();
  });
});
