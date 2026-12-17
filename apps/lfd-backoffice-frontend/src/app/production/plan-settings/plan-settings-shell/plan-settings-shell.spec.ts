import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { afterEach, describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { firstPlanSettingsTab } from '../plan-settings-tabs';
import { PlanSettingsShell } from './plan-settings-shell';

const original = window.matchMedia;

function configure(granted: readonly StaffPermission[], narrow = false): void {
  window.matchMedia = (media: string): MediaQueryList =>
    Object.assign(new EventTarget(), {
      matches: narrow,
      media,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
    });
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [PlanSettingsShell],
    providers: [
      provideRouter([]),
      {
        provide: PermissionsStore,
        useValue: { can: (permission: StaffPermission) => granted.includes(permission) },
      },
    ],
  });
}

function links(): (string | null)[] {
  const fixture = TestBed.createComponent(PlanSettingsShell);
  fixture.detectChanges();
  return [...(fixture.nativeElement as HTMLElement).querySelectorAll('a')].map((link) =>
    link.getAttribute('href'),
  );
}

describe('Plan de production — les onglets', () => {
  afterEach(() => {
    window.matchMedia = original;
  });

  it('montre les cinq onglets à qui tient les deux droits', () => {
    configure(['production_settings:read', 'production_workstations:read']);
    expect(links()).toEqual([
      '/reglages/production/plan/arret',
      '/reglages/production/plan/dossier',
      '/reglages/production/plan/envoi',
      '/reglages/production/plan/postes',
      '/reglages/production/plan/simulation',
    ]);
  });

  it('qui ne tient que les postes n’a que leurs onglets, et y atterrit', () => {
    configure(['production_workstations:read']);
    expect(links()).toEqual([
      '/reglages/production/plan/postes',
      '/reglages/production/plan/simulation',
    ]);
    expect(TestBed.runInInjectionContext(firstPlanSettingsTab)).toBe(
      '/reglages/production/plan/postes',
    );
  });

  it('se réduit aux icônes sur écran étroit', () => {
    configure(['production_settings:read'], true);
    const fixture = TestBed.createComponent(PlanSettingsShell);
    fixture.detectChanges();
    const closed = (fixture.nativeElement as HTMLElement).querySelector(
      'a[href="/reglages/production/plan/envoi"]',
    );
    expect(closed?.getAttribute('aria-label')).toBe('Envoi');
  });
});
