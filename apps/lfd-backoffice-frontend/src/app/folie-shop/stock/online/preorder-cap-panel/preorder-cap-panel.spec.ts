import { TestBed } from '@angular/core/testing';
import type { FolieShopItemStockView, FolieShopPreorderQuotaView } from '@lfd/backoffice-contracts';
import { FoldPanelRef } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { settled } from '../../__tests__/settled';
import { AT_WAREHOUSE } from '../../__tests__/stock-fixture';
import { StockCatalogueService } from '../../data/stock-catalogue.service';
import { StockLevelsService } from '../../data/stock-levels.service';
import { httpRefusal } from '../../transfers/__tests__/http-refusal';
import { TEE } from '../../value/__tests__/value-fixture';
import { QUOTA } from '../__tests__/online-fixture';
import { PreorderQuotasService } from '../data/preorder-quotas.service';
import { type OnlinePlace, PreorderCapPanel } from './preorder-cap-panel';

const SITE: OnlinePlace = { id: 'loc_o', name: 'Site web', warehouse: QUOTA.warehouse };

const ITEM: FolieShopItemStockView = {
  sku: 'FS-A-M',
  article: TEE,
  locations: [],
  incoming: [
    {
      ...{ sku: 'FS-A-M', locationId: 'loc_w', pieces: 80, expectedOn: '2020-03-01' },
      source: { kind: 'shipment', id: 'shp_1', reference: 'CT-1' },
    },
  ],
};

async function render(
  quota: FolieShopPreorderQuotaView | null = null,
  options: {
    readonly quotas?: readonly FolieShopPreorderQuotaView[];
    readonly item?: () => Promise<FolieShopItemStockView>;
  } = {},
) {
  const setCap = vi.fn(async () => undefined);
  const closeQuota = vi.fn(async () => undefined);
  const at = vi.fn(async () => [{ ...AT_WAREHOUSE, sku: 'FS-A-M', article: TEE }]);
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: PreorderQuotasService, useValue: { setCap, close: closeQuota } },
      { provide: StockLevelsService, useValue: { at, item: options.item ?? (async () => ITEM) } },
      { provide: StockCatalogueService, useValue: { withoutStock: async () => [] } },
      { provide: FoldPanelRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(PreorderCapPanel);
  fixture.componentRef.setInput('data', {
    quota,
    quotas: options.quotas ?? (quota === null ? [] : [quota]),
    places: [SITE],
    sourceIds: ['loc_w'],
  });
  await settled(fixture);
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, panel: fixture.componentInstance, root, setCap, closeQuota, at, close };
}

describe('PreorderCapPanel', () => {
  it('ouvre un article dans la limite de ce qui arrive', async () => {
    const { fixture, panel, root, setCap, close } = await render();
    panel.sku.set('FS-A-M');
    await settled(fixture);
    expect(root.querySelector('[data-arrivals]')?.textContent).toContain(
      '80 pièces le 1er mars 2020 (Conteneur CT-1)',
    );
    panel.cap.set(81);
    expect(panel.canSubmit()).toBe(false);
    panel.cap.set(80);
    await panel.submit();
    expect(setCap).toHaveBeenCalledWith('loc_o', 'FS-A-M', 80);
    expect(close).toHaveBeenCalledWith(true);
  });

  it('un autre site qui vend le même arrivage baisse la limite', async () => {
    const other = { ...QUOTA, locationId: 'loc_o2', cap: 50 };
    const { fixture, panel, root } = await render(null, { quotas: [other] });
    panel.sku.set('FS-A-M');
    await settled(fixture);
    expect(root.textContent).toContain('30 pièces au plus. Un autre site en vend déjà 50');
    panel.cap.set(31);
    await settled(fixture);
    expect(root.textContent).toContain('plus que ce qui arrive (30 pièces)');
    expect(panel.canSubmit()).toBe(false);
  });

  it('rien n’arrive : dit quoi faire, et ne s’ouvre pas', async () => {
    const { fixture, panel, root } = await render(null, {
      item: async () => ({ ...ITEM, incoming: [] }),
    });
    panel.sku.set('FS-A-M');
    panel.cap.set(1);
    await settled(fixture);
    expect(root.querySelector('[data-nothing-coming]')?.textContent).toContain('fournisseur');
    expect(panel.canSubmit()).toBe(false);
  });

  it('baisse un contingent qui dépasse, jamais sous ce qui est promis', async () => {
    const { panel, setCap, at } = await render({ ...QUOTA, cap: 200, overpromised: true });
    expect(at).not.toHaveBeenCalled();
    panel.cap.set(11);
    expect(panel.canSubmit()).toBe(false);
    // Encore au-dessus de ce qui arrive : c'est déjà mieux, et le serveur l'accepte.
    panel.cap.set(100);
    await panel.submit();
    expect(setCap).toHaveBeenCalledWith('loc_o', 'FS-A-M', 100);
  });

  it('ferme ce qui se vend encore, et rien d’autre', async () => {
    const { panel, root, closeQuota, close } = await render(QUOTA);
    expect(root.querySelector('[data-close]')).not.toBeNull();
    await panel.close();
    expect(closeQuota).toHaveBeenCalledWith('loc_o', 'FS-A-M');
    expect(close).toHaveBeenCalledWith(true);
    TestBed.resetTestingModule();
    const full = await render({ ...QUOTA, cap: 12 });
    expect(full.root.querySelector('[data-close]')).toBeNull();
  });

  it('sans l’arrivage, laisse le serveur juger ; son refus reste sous les yeux', async () => {
    const { fixture, panel, root, setCap, close } = await render(null, {
      item: () => Promise.reject(new Error('réseau')),
    });
    setCap.mockRejectedValueOnce(httpRefusal('80 sont à venir.'));
    panel.sku.set('FS-A-M');
    panel.cap.set(500);
    await settled(fixture);
    expect(root.querySelector('[data-arrivals-error]')).not.toBeNull();
    await panel.submit();
    await settled(fixture);
    expect(root.querySelector('[data-refusal]')?.textContent).toContain('80 sont à venir');
    expect(close).not.toHaveBeenCalled();
  });
});
