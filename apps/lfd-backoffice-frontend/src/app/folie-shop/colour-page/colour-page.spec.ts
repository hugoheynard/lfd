import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { FolieShopColourView, StaffPermission } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { ColoursService } from '../data/colours.service';
import { ColourPage } from './colour-page';

function colour(status: 'active' | 'archived'): FolieShopColourView {
  return { id: 'col_1', name: { fr: 'Noir', en: 'Black' }, hex: '#1A1A1A', status };
}

async function render(status: 'active' | 'archived' = 'active') {
  const refused = vi.fn();
  const api = {
    one: vi.fn(async () => colour(status)),
    rename: vi.fn(async () => {}),
    changeHex: vi.fn(async () => {}),
    archive: vi.fn(async () => {}),
    restore: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
  };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [ColourPage],
    providers: [
      provideRouter([]),
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission) => p.startsWith('folie_shop_catalogue') },
      },
      { provide: NotifyService, useValue: { success: () => {}, error: () => {}, refused } },
      { provide: ColoursService, useValue: api },
    ],
  });
  vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(ColourPage);
  fixture.componentRef.setInput('id', 'col_1');
  await fixture.whenStable();
  return {
    page: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    api,
    refused,
  };
}

describe('ColourPage', () => {
  it('s’ouvre en un appel, nom et pastille pré-remplis', async () => {
    const { page, api } = await render();
    expect(api.one).toHaveBeenCalledTimes(1);
    expect(page.draftName()).toEqual({ fr: 'Noir', en: 'Black', it: '' });
    expect(page.draftHex()).toBe('#1A1A1A');
  });

  it('renomme avec les trois langues, traductions vides omises', async () => {
    const { page, api } = await render();
    page.draftName.set({ fr: 'Noir profond', en: '', it: 'Nero' });
    await page.rename();
    expect(api.rename).toHaveBeenCalledWith('col_1', { fr: 'Noir profond', it: 'Nero' });
  });

  it('montre le refus de l’API tel quel, sans rien relire', async () => {
    const { page, api, refused } = await render();
    const error = new Error('La couleur « Noir » existe déjà');
    api.changeHex.mockRejectedValueOnce(error);
    page.draftHex.set('000000');
    await page.changeHex();
    expect(api.changeHex).toHaveBeenCalledWith('col_1', '#000000');
    expect(refused).toHaveBeenCalledWith(error, 'La pastille n’a pas pu être enregistrée.');
    expect(api.one).toHaveBeenCalledTimes(1);
  });

  it('archivée, se lit sans se modifier', async () => {
    const { root } = await render('archived');
    expect(root.querySelector('[data-archived]')).not.toBeNull();
    expect(root.querySelector('[data-rename]')).toBeNull();
    expect(root.querySelector('[data-change-hex]')).toBeNull();
  });
});
