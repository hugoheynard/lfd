import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type {
  FolieShopReplenishmentRuleView,
  FolieShopStockLocationView,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { settled } from '../../__tests__/settled';
import { LOCATIONS, WAREHOUSE } from '../../__tests__/stock-fixture';
import { StockLocationsService } from '../../data/stock-locations.service';
import {
  grantReceiving,
  panelsDouble,
  STOCK_WRITE,
} from '../../receiving/__tests__/receipt-fixture';
import { TEE } from '../../value/__tests__/value-fixture';
import { ReplenishmentService } from '../data/replenishment.service';
import { ReplenishmentRulesPage } from './replenishment-rules-page';

function rule(sku: string): FolieShopReplenishmentRuleView {
  return { locationId: 'loc_o', sku, minimum: 5, target: 10, article: TEE };
}

async function render(
  options: {
    readonly granted?: readonly StaffPermission[];
    readonly locations?: readonly FolieShopStockLocationView[];
    readonly rules?: readonly FolieShopReplenishmentRuleView[];
  } = {},
) {
  const rules = vi.fn(async () => options.rules ?? [rule('FS-A'), rule('FS-B')]);
  const withdraw = vi.fn(async () => undefined);
  const panels = panelsDouble(true);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grantReceiving(options.granted ?? STOCK_WRITE),
      panels.provider,
      { provide: ReplenishmentService, useValue: { rules, withdraw } },
      {
        provide: StockLocationsService,
        useValue: { list: async () => options.locations ?? LOCATIONS },
      },
      { provide: NotifyService, useValue: { success: vi.fn(), refused: vi.fn() } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(ReplenishmentRulesPage);
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return {
    page: fixture.componentInstance,
    root,
    rules,
    withdraw,
    open: panels.open,
    navigate,
  };
}

describe('ReplenishmentRulesPage', () => {
  it('ouvre le premier point de vente, jamais un entrepôt', async () => {
    const { root, rules } = await render();
    expect(rules.mock.calls).toEqual([['loc_o']]);
    expect(root.textContent).toContain('FS-B');
  });

  it('retire les seuls seuils cochés, puis relit', async () => {
    const { page, rules, withdraw } = await render();
    await page.withdraw();
    expect(withdraw).not.toHaveBeenCalled();
    page.picked.set(new Set(['FS-B']));
    await page.withdraw();
    expect(withdraw).toHaveBeenCalledWith({ locationId: 'loc_o', skus: ['FS-B'] });
    expect(rules).toHaveBeenCalledTimes(2);
    expect(page.picked().size).toBe(0);
  });

  it('pose un seuil en cherchant ici et aux entrepôts, puis relit', async () => {
    const { page, open, rules } = await render();
    await page.edit(null);
    expect(open.mock.calls[0]?.[1].data).toMatchObject({
      sourceIds: ['loc_o', 'loc_w'],
      rule: null,
    });
    expect(rules).toHaveBeenCalledTimes(2);
  });

  it('le point de vente choisi va dans l’adresse', async () => {
    const { page, navigate } = await render();
    await page.choose('loc_s');
    expect(navigate).toHaveBeenCalledWith(['/folie-shop/stock/seuils'], {
      queryParams: { emplacement: 'loc_s' },
    });
  });

  it('en lecture seule, les seuils sans aucun geste', async () => {
    const { root } = await render({ granted: ['folie_shop_stock:read'] });
    expect(root.textContent).toContain('FS-A');
    expect(root.querySelector('[data-add], [data-edit], [data-withdraw]')).toBeNull();
    expect(root.querySelector('input[type="checkbox"]')).toBeNull();
  });

  it('sans point de vente, mène aux emplacements', async () => {
    const { root, rules } = await render({ locations: [WAREHOUSE] });
    expect(root.textContent).toContain('Aucun point de vente en service');
    expect(rules).not.toHaveBeenCalled();
  });
});
