import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { FoldNavLauncherComponent } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { App } from '../app';
import { PermissionsStore } from '../auth/permissions.store';
import { StaffAuth } from '../auth/staff-auth';
import { NavCountsService } from '../nav-counts.service';
import { AppSpaceStore } from '../shared/app-spaces/app-space.store';
import { PushNotificationsService } from '../shared/push/push-notifications.service';

/**
 * **L'entrée « Journal des ventes » de Folie Events** (`folie-event/plan-e5.md`,
 * § 12.8) : au rail ET aux tuiles, ouverte par le SEUL droit
 * `folie_event_fiscal:read` — la comptabilité n'a pas à tenir le programme.
 */
@Component({ template: '' })
class Blank {}

const LINK = '/folie-event/journal';
const KEYS_LINK = '/folie-event/cles';

function configureApp(granted: readonly StaffPermission[]): void {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [App],
    providers: [
      provideRouter([{ path: '**', component: Blank }]),
      {
        provide: StaffAuth,
        useValue: {
          isLoading: signal(false),
          isAuthenticated: signal(true),
          email: signal('staff@lfc.test'),
          ownsSession: false,
          logout: () => undefined,
        },
      },
      {
        provide: PermissionsStore,
        useValue: {
          can: (permission: StaffPermission) => granted.includes(permission),
          loaded: signal(true),
          loading: signal(false),
          expired: signal(false),
          unavailable: signal(false),
          permissions: signal(granted),
          identity: signal(null),
          ensureLoaded: async () => undefined,
        },
      },
      {
        provide: NavCountsService,
        useValue: {
          companyWarnings: signal(0),
          accessPending: signal(0),
          refresh: async () => undefined,
        },
      },
      { provide: PushNotificationsService, useValue: { reconcile: async () => undefined } },
    ],
  });
}

async function railLabels(granted: readonly StaffPermission[]): Promise<(string | null)[]> {
  configureApp(granted);
  const fixture = TestBed.createComponent(App);
  await TestBed.inject(Router).navigateByUrl(LINK);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  return [...root.querySelectorAll('a[fold-menu-item]')].map((entry) =>
    entry.getAttribute('label'),
  );
}

/** Les tuiles du lanceur mobile, launcher ouvert sur un écran étroit. */
async function tileLabels(
  granted: readonly StaffPermission[],
  link = LINK,
): Promise<(string | null)[]> {
  const original = window.matchMedia;
  window.matchMedia = (media: string): MediaQueryList =>
    Object.assign(new EventTarget(), {
      matches: true,
      media,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
    });
  try {
    configureApp(granted);
    const fixture = TestBed.createComponent(App);
    await TestBed.inject(Router).navigateByUrl(LINK);
    fixture.detectChanges();
    const launcher = fixture.debugElement.query(By.directive(FoldNavLauncherComponent));
    (launcher.componentInstance as FoldNavLauncherComponent).open.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    return [...root.querySelectorAll('a[fold-nav-tile]')]
      .filter((tile) => tile.getAttribute('href') === link)
      .map((tile) => tile.getAttribute('label'));
  } finally {
    window.matchMedia = original;
  }
}

describe("App — l'entrée Journal des ventes de Folie Events", () => {
  it('paraît au rail pour qui ne tient que le droit fiscal, sans le programme', async () => {
    const labels = await railLabels(['folie_event_fiscal:read']);
    expect(labels).toContain('Journal des ventes');
    expect(labels).not.toContain('Événements');
  });

  it('reste fermée à qui ne tient que le programme', async () => {
    expect(await railLabels(['folie_event_programme:read'])).not.toContain('Journal des ventes');
  });

  it('paraît aussi aux tuiles du menu mobile, sous le même droit', async () => {
    expect(await tileLabels(['folie_event_fiscal:read'])).toEqual(['Journal des ventes']);
    expect(await tileLabels(['folie_event_programme:read'])).toEqual([]);
  });

  it('au téléphone, l’en-tête dit « FE » et ramène à l’entrée de la personne', async () => {
    configureApp(['folie_event_fiscal:read', 'b2b_orders:read']);
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    await router.navigateByUrl(LINK);
    fixture.detectChanges();
    const short = () =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLAnchorElement>('[data-brand-short]');
    expect(short()?.textContent?.trim()).toBe('FE');
    expect(short()?.getAttribute('href')).toBe(LINK);
    await router.navigateByUrl('/commandes');
    fixture.detectChanges();
    expect(short()).toBeNull();
  });

  it('ouvre l’espace Folie Events sur le journal à qui ne tient que ce droit', () => {
    configureApp(['folie_event_fiscal:read']);
    TestBed.createComponent(App);
    const spaces = TestBed.inject(AppSpaceStore).openSpaces();
    expect(spaces.map(({ entry }) => entry)).toEqual([LINK]);
  });
});

/** Un droit à part (`folie-event/plan-cles-des-billets.md`, § 5) : aucun autre ne l'ouvre. */
describe("App — l'entrée Clés des billets de Folie Events", () => {
  it('paraît au rail et aux tuiles sous son seul droit', async () => {
    expect(await railLabels(['folie_event_keys:read'])).toContain('Clés des billets');
    expect(await tileLabels(['folie_event_keys:read'], KEYS_LINK)).toEqual(['Clés des billets']);
  });

  it('reste fermée à qui ne tient que les autres droits de l’espace', async () => {
    const others: readonly StaffPermission[] = [
      'folie_event_programme:read',
      'folie_event_settings:write',
      'folie_event_legal:write',
    ];
    expect(await railLabels(others)).not.toContain('Clés des billets');
    expect(await tileLabels(others, KEYS_LINK)).toEqual([]);
  });

  it('ouvre l’espace sur les clés à qui ne tient que ce droit', () => {
    configureApp(['folie_event_keys:read']);
    TestBed.createComponent(App);
    const spaces = TestBed.inject(AppSpaceStore).openSpaces();
    expect(spaces.map(({ entry }) => entry)).toEqual([KEYS_LINK]);
  });
});
