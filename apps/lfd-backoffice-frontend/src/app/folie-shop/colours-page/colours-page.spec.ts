import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { FolieShopColourView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { ColoursService } from '../data/colours.service';
import { ColoursPage } from './colours-page';

const BLACK: FolieShopColourView = {
  id: 'col_1',
  name: { fr: 'Noir' },
  hex: '#1A1A1A',
  status: 'active',
};

async function render(list: () => Promise<readonly FolieShopColourView[]>) {
  const declare = vi.fn(async () => ({ id: 'col_new' }));
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [ColoursPage],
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
      { provide: ColoursService, useValue: { list, declare } },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(ColoursPage);
  await fixture.whenStable();
  return {
    page: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    declare,
    navigate,
  };
}

describe('ColoursPage', () => {
  it('montre chaque couleur avec son code', async () => {
    const { root } = await render(async () => [BLACK]);
    expect(root.textContent).toContain('Noir');
    expect(root.textContent).toContain('#1A1A1A');
  });

  it('dit l’échec du chargement, jamais « aucune couleur »', async () => {
    const { root } = await render(async () => {
      throw new Error('hors ligne');
    });
    expect(root.textContent).toContain('Impossible de charger les couleurs');
    expect(root.textContent).not.toContain('Aucune couleur');
  });

  it('déclare une couleur, # ajouté s’il manque, puis l’ouvre', async () => {
    const { page, declare, navigate } = await render(async () => []);
    page.draftName.set('Sable');
    page.draftHex.set('d8c3a5');
    await page.declare();
    expect(declare).toHaveBeenCalledWith({ fr: 'Sable' }, '#d8c3a5');
    expect(navigate).toHaveBeenCalledWith(['/folie-shop/couleurs', 'col_new']);
  });
});
