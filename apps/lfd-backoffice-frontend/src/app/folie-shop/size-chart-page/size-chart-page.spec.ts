import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { FolieShopSizeChartView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { SizeChartsService } from '../data/size-charts.service';
import { movedCodes, SizeChartPage } from './size-chart-page';

function chart(status: 'active' | 'archived'): FolieShopSizeChartView {
  return {
    id: 'sc_1',
    name: { fr: 'T-shirt adulte' },
    status,
    sizes: ['S', 'M', 'L'].map((code) => ({
      id: code,
      code,
      label: null,
      retired: code === 'L',
      measurements: [],
    })),
  };
}

async function render(status: 'active' | 'archived' = 'active') {
  const calls: string[] = [];
  const api = {
    one: vi.fn(async () => chart(status)),
    rename: vi.fn(async () => {}),
    reorder: vi.fn(async (_id: string, codes: readonly string[]) => {
      calls.push(`reorder:${codes.join(',')}`);
    }),
    retireSize: vi.fn(async () => {}),
    restoreSize: vi.fn(async () => {}),
    addSize: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
  };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [SizeChartPage],
    providers: [
      provideRouter([]),
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission) => p.startsWith('folie_shop_catalogue') },
      },
      {
        provide: NotifyService,
        useValue: { success: () => {}, error: () => {}, refused: vi.fn() },
      },
      { provide: SizeChartsService, useValue: api },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(SizeChartPage);
  fixture.componentRef.setInput('id', 'sc_1');
  await fixture.whenStable();
  return {
    page: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    api,
    calls,
    navigate,
  };
}

describe('SizeChartPage', () => {
  it('déplace une taille d’un cran, sans sortir de la grille', () => {
    const sizes = chart('active').sizes;
    expect(movedCodes(sizes, 1, -1)).toEqual(['M', 'S', 'L']);
    expect(movedCodes(sizes, 2, 1)).toEqual(['S', 'M', 'L']);
  });

  it('s’ouvre en un appel et montre les tailles dans l’ordre', async () => {
    const { root, api } = await render();
    expect(api.one).toHaveBeenCalledTimes(1);
    expect(root.textContent).toContain('T-shirt adulte');
    expect(root.textContent).toContain('Retirée');
  });

  it('range TOUTES les tailles, retirées comprises, puis relit la grille', async () => {
    const { page, api, calls } = await render();
    await page.move(chart('active').sizes[2]!, -1);
    expect(calls).toEqual(['reorder:S,L,M']);
    expect(api.one).toHaveBeenCalledTimes(2);
  });

  it('retire une taille en service et restaure une taille retirée', async () => {
    const { page, api } = await render();
    await page.toggleRetired(chart('active').sizes[0]!);
    await page.toggleRetired(chart('active').sizes[2]!);
    expect(api.retireSize).toHaveBeenCalledWith('sc_1', 'S');
    expect(api.restoreSize).toHaveBeenCalledWith('sc_1', 'L');
  });

  it('ajoute une taille à la fin, libellé facultatif', async () => {
    const { page, api } = await render();
    page.newCode.set(' XL ');
    await page.addSize();
    expect(api.addSize).toHaveBeenCalledWith('sc_1', { code: 'XL' });
    expect(page.newCode()).toBe('');
  });

  it('archivée, ne se modifie plus et propose la suppression', async () => {
    const { root, page, navigate } = await render('archived');
    expect(root.querySelector('[data-archived]')).not.toBeNull();
    expect(root.querySelector('[data-rename]')).toBeNull();
    expect(root.querySelector('[data-remove]')).not.toBeNull();

    await page.remove();
    expect(navigate).toHaveBeenCalledWith(['/folie-shop/tailles']);
  });
});
