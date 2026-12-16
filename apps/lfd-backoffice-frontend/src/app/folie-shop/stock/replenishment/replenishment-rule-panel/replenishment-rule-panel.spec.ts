import { TestBed } from '@angular/core/testing';
import type { FolieShopReplenishmentRuleView } from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../__tests__/settled';
import { AT_WAREHOUSE } from '../../__tests__/stock-fixture';
import { StockArticlesService } from '../../data/stock-articles.service';
import { StockCatalogueService } from '../../data/stock-catalogue.service';
import { StockLevelsService } from '../../data/stock-levels.service';
import { httpRefusal } from '../../transfers/__tests__/http-refusal';
import { TEE } from '../../value/__tests__/value-fixture';
import { ReplenishmentService } from '../data/replenishment.service';
import { ReplenishmentRulePanel } from './replenishment-rule-panel';

const RULE: FolieShopReplenishmentRuleView = {
  locationId: 'loc_s',
  sku: 'FS-A-M',
  minimum: 5,
  target: 10,
  article: TEE,
};

async function render(rule: FolieShopReplenishmentRuleView | null = null) {
  const setRules = vi.fn(async () => undefined);
  const setForProduct = vi.fn(async () => undefined);
  const at = vi.fn(async () => [AT_WAREHOUSE]);
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: ReplenishmentService, useValue: { setRules, setForProduct } },
      { provide: StockLevelsService, useValue: { at } },
      { provide: StockCatalogueService, useValue: { withoutStock: async () => [] } },
      { provide: StockArticlesService, useValue: { byCode: vi.fn() } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(ReplenishmentRulePanel);
  fixture.componentRef.setInput('data', {
    location: { id: 'loc_s', name: 'Boutique d’Annecy' },
    sourceIds: ['loc_s', 'loc_w'],
    rule,
  });
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, panel: fixture.componentInstance, root, setRules, setForProduct, at, close };
}

describe('ReplenishmentRulePanel', () => {
  it('pose le même seuil à chaque article choisi', async () => {
    const { panel, setRules, at, close } = await render();
    expect(at.mock.calls).toEqual([['loc_s'], ['loc_w']]);
    panel.skus.set(['FS-A', 'FS-B']);
    panel.minimum.set(2);
    expect(panel.canSubmit()).toBe(false);
    panel.target.set(6);
    await panel.submit();
    expect(setRules).toHaveBeenCalledWith({
      locationId: 'loc_s',
      lines: [
        { sku: 'FS-A', minimum: 2, target: 6 },
        { sku: 'FS-B', minimum: 2, target: 6 },
      ],
    });
    expect(close).toHaveBeenCalledWith(true);
  });

  it('un produit entier passe par sa route à lui', async () => {
    const { panel, setRules, setForProduct } = await render();
    panel.chooseScope('product');
    panel.minimum.set(0);
    panel.target.set(4);
    expect(panel.canSubmit()).toBe(false);
    panel.productId.set('prd_tee');
    await panel.submit();
    expect(setForProduct).toHaveBeenCalledWith({
      locationId: 'loc_s',
      productId: 'prd_tee',
      minimum: 0,
      target: 4,
    });
    expect(setRules).not.toHaveBeenCalled();
  });

  it('corrige un seuil sans charger les articles, et pas s’il n’a pas changé', async () => {
    const { panel, root, setRules, at } = await render(RULE);
    expect(at).not.toHaveBeenCalled();
    expect(root.querySelector('[data-article]')?.textContent).toContain('FS-A-M, T-shirt Folie');
    expect(panel.canSubmit()).toBe(false);
    panel.target.set(12);
    await panel.submit();
    expect(setRules).toHaveBeenCalledWith({
      locationId: 'loc_s',
      lines: [{ sku: 'FS-A-M', minimum: 5, target: 12 }],
    });
  });

  it('un minimum au-dessus de la cible ne part pas ; un refus reste sous les yeux', async () => {
    const { fixture, panel, root, setRules, close } = await render(RULE);
    panel.minimum.set(11);
    await panel.submit();
    expect(setRules).not.toHaveBeenCalled();
    panel.minimum.set(3);
    setRules.mockRejectedValueOnce(httpRefusal('Le catalogue ne connaît pas « FS-A-M ».'));
    await panel.submit();
    await settled(fixture);
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('ne connaît pas');
    expect(close).not.toHaveBeenCalled();
  });
});
