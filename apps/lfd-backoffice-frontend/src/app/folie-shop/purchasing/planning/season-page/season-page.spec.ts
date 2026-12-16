import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { FolieShopSeasonView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { NotifyService } from '../../../../notify.service';
import { settled } from '../../../stock/__tests__/settled';
import { grant, READ, WRITE } from '../../__tests__/purchasing-fixture';
import { PLANNED, READ_VALUE, SEASON } from '../__tests__/planning-fixture';
import { SeasonsService } from '../data/seasons.service';
import { SeasonPage } from './season-page';

async function render(season: FolieShopSeasonView = SEASON, granted = WRITE) {
  TestBed.resetTestingModule();
  const api = {
    one: vi.fn(async () => season),
    salesPlan: vi.fn(async () => ({ seasonId: season.id, code: season.code, products: [PLANNED] })),
    archive: vi.fn(async () => undefined),
    restore: vi.fn(async () => undefined),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      grant(granted),
      { provide: SeasonsService, useValue: api },
      { provide: NotifyService, useValue: { success: vi.fn(), refused: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(SeasonPage);
  fixture.componentRef.setInput('id', season.id);
  await settled(fixture);
  return {
    fixture,
    page: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    api,
  };
}

describe('SeasonPage', () => {
  it('ne calcule le plan qu’à l’ouverture de son onglet', async () => {
    const { fixture, page, root, api } = await render();
    expect(root.querySelector('app-season-products-card')).not.toBeNull();
    expect(api.salesPlan).not.toHaveBeenCalled();
    page.tab.set('plan');
    await settled(fixture);
    expect(api.salesPlan).toHaveBeenCalledExactlyOnceWith('sea_1');
  });

  it('archivée, ne propose que de la rouvrir', async () => {
    const { page, root, api } = await render({ ...SEASON, status: 'archived' });
    expect(
      root.querySelector('[data-correct], [data-archive], [data-add-product], [data-proposals]'),
    ).toBeNull();
    expect(root.querySelector('[data-restore]')).not.toBeNull();
    await page.restore();
    expect(api.restore).toHaveBeenCalledWith('sea_1');
    expect(api.one).toHaveBeenCalledTimes(2);
  });

  it('ne mène au budget que sous le droit de la valeur', async () => {
    const reader = await render(SEASON, READ);
    expect(reader.root.querySelector('[data-budget], [data-correct]')).toBeNull();
    const { root } = await render(SEASON, READ_VALUE);
    expect(root.querySelector('[data-budget]')?.getAttribute('href')).toBe(
      '/folie-shop/achats/budget?saison=sea_1',
    );
  });
});
