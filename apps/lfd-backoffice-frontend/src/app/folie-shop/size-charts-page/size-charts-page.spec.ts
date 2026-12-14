import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type {
  DeclareFolieShopSizeChartPayload,
  FolieShopListedStatus,
  FolieShopSizeChartView,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { SizeChartsService } from '../data/size-charts.service';
import { parseSizeCodes, SizeChartsPage } from './size-charts-page';

const ADULT: FolieShopSizeChartView = {
  id: 'sc_1',
  name: { fr: 'T-shirt adulte' },
  status: 'active',
  sizes: [
    { id: 's1', code: 'S', label: null, retired: false, measurements: [] },
    {
      id: 's2',
      code: 'M',
      label: null,
      retired: false,
      measurements: [{ name: { fr: 'Poitrine' }, minMm: 960, maxMm: 1010 }],
    },
  ],
};

async function render(
  declare: (payload: DeclareFolieShopSizeChartPayload, key: string) => Promise<{ id: string }>,
  granted: readonly StaffPermission[] = ['folie_shop_catalogue:read', 'folie_shop_catalogue:write'],
) {
  const listed: FolieShopListedStatus[] = [];
  const refused = vi.fn();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [SizeChartsPage],
    providers: [
      provideRouter([]),
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => granted.includes(p) } },
      { provide: NotifyService, useValue: { success: () => {}, error: () => {}, refused } },
      {
        provide: SizeChartsService,
        useValue: {
          list: async (status: FolieShopListedStatus) => {
            listed.push(status);
            return status === 'active' ? [ADULT] : [];
          },
          declare,
        } satisfies Pick<SizeChartsService, 'list' | 'declare'>,
      },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(SizeChartsPage);
  await fixture.whenStable();
  return {
    fixture,
    page: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    listed,
    refused,
    navigate,
  };
}

describe('SizeChartsPage', () => {
  it('lit les codes séparés par des virgules ou des espaces', () => {
    expect(parseSizeCodes(' XS, S ,M  L,,')).toEqual(['XS', 'S', 'M', 'L']);
  });

  it('montre les grilles en service en un appel, puis les archivées à la demande', async () => {
    const { fixture, page, root, listed } = await render(async () => ({ id: 'x' }));
    expect(root.textContent).toContain('T-shirt adulte');
    expect(root.textContent).toContain('S · M');
    expect(listed).toEqual(['active']);

    await page.showTab('archived');
    await fixture.whenStable();
    expect(listed).toEqual(['active', 'archived']);
    expect(root.textContent).toContain('Aucune grille archivée');
  });

  it('déclare une grille sous la clé de son intention, puis ouvre la grille', async () => {
    const sent: { payload: DeclareFolieShopSizeChartPayload; key: string }[] = [];
    const { page, navigate } = await render(async (payload, key) => {
      sent.push({ payload, key });
      return { id: 'sc_new' };
    });
    page.draftName.set(' Body bébé ');
    page.draftCodes.set('3M, 6M, 12M');
    await page.declare();

    expect(sent[0]?.payload).toEqual({
      name: { fr: 'Body bébé' },
      sizes: [{ code: '3M' }, { code: '6M' }, { code: '12M' }],
    });
    expect(sent[0]?.key).toMatch(/^[0-9a-f-]{36}$/u);
    expect(navigate).toHaveBeenCalledWith(['/folie-shop/tailles', 'sc_new']);
  });

  it('montre le refus de l’API et garde la même clé pour le réessai', async () => {
    const keys: string[] = [];
    const { page, refused } = await render(async (_payload, key) => {
      keys.push(key);
      throw new Error('refusé');
    });
    page.draftName.set('Vide');
    await page.declare();
    await page.declare();
    expect(refused).toHaveBeenCalledTimes(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it('ne propose pas de déclarer sans le droit d’écrire', async () => {
    const { root } = await render(async () => ({ id: 'x' }), ['folie_shop_catalogue:read']);
    expect(root.querySelector('[data-declare-open]')).toBeNull();
  });
});
