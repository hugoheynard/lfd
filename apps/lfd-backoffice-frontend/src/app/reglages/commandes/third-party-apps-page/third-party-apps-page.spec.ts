import { HttpErrorResponse } from '@angular/common/http';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import type { StaffPermission, ThirdPartyAppView } from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { ThirdPartyAppsService } from '../third-party-apps.service';
import { ThirdPartyAppsPage } from './third-party-apps-page';

const UBER: ThirdPartyAppView = { id: 'a1', name: 'Uber Eats', archivedAt: null };
const OLD: ThirdPartyAppView = {
  id: 'a2',
  name: 'Vieille appli',
  archivedAt: '2026-12-01T10:00:00Z',
};

function mount(
  granted: readonly StaffPermission[] = ['lfc_order_settings:read', 'lfc_order_settings:write'],
  api: Partial<
    Record<'create' | 'rename' | 'archive' | 'unarchive', ReturnType<typeof vi.fn>>
  > = {},
) {
  const full = {
    list: vi.fn(() => Promise.resolve([UBER, OLD])),
    create: api.create ?? vi.fn(() => Promise.resolve('a3')),
    rename: api.rename ?? vi.fn(() => Promise.resolve()),
    archive: api.archive ?? vi.fn(() => Promise.resolve()),
    unarchive: api.unarchive ?? vi.fn(() => Promise.resolve()),
  };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: ThirdPartyAppsService, useValue: full },
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => granted.includes(p) } },
    ],
  });
  const fixture: ComponentFixture<ThirdPartyAppsPage> = TestBed.createComponent(ThirdPartyAppsPage);
  return { fixture, api: full };
}

async function settle(fixture: ComponentFixture<ThirdPartyAppsPage>): Promise<HTMLElement> {
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('ThirdPartyAppsPage — Réglages › Applications tierces', () => {
  it('range les proposées et les archivées', async () => {
    const { fixture, api } = mount();
    const el = await settle(fixture);
    expect(api.list).toHaveBeenCalledWith(true);
    expect(el.querySelectorAll('[data-active-app]').length).toBe(1);
    expect(el.querySelectorAll('[data-archived-app]').length).toBe(1);
  });

  it('en lecture seule, aucun geste', async () => {
    const { fixture } = mount(['lfc_order_settings:read']);
    const el = await settle(fixture);
    expect(el.querySelector('[data-new-name]')).toBeNull();
    expect(el.querySelector('[data-archive]')).toBeNull();
    expect(el.querySelector('[data-unarchive]')).toBeNull();
  });

  it('ajoute sous une clé d’intention, puis relit', async () => {
    const { fixture, api } = mount();
    await settle(fixture);
    fixture.componentInstance['newName'].set('  Deliveroo ');
    await fixture.componentInstance.create();
    expect(api.create).toHaveBeenCalledWith('Deliveroo', expect.any(String));
    expect(api.list).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance['newName']()).toBe('');
  });

  it('un nom déjà pris : le refus s’affiche, la saisie reste', async () => {
    const refusal = new HttpErrorResponse({
      status: 409,
      error: { message: 'Uber Eats est déjà dans la liste.' },
    });
    const { fixture } = mount(undefined, { create: vi.fn(() => Promise.reject(refusal)) });
    await settle(fixture);
    fixture.componentInstance['newName'].set('uber eats');
    await fixture.componentInstance.create();
    const el = await settle(fixture);
    expect(el.querySelector('[data-refusal]')?.textContent).toContain('déjà dans la liste');
    expect(fixture.componentInstance['newName']()).toBe('uber eats');
  });

  it('renomme, archive et désarchive', async () => {
    const { fixture, api } = mount();
    await settle(fixture);
    const page = fixture.componentInstance;
    page['startRename'](UBER);
    page['renameValue'].set('Uber Eats FR');
    await page.rename(UBER);
    expect(api.rename).toHaveBeenCalledWith('a1', 'Uber Eats FR', expect.any(String));
    await page.archive(UBER);
    expect(api.archive).toHaveBeenCalledWith('a1', expect.any(String));
    await page.unarchive(OLD);
    expect(api.unarchive).toHaveBeenCalledWith('a2', expect.any(String));
  });
});
