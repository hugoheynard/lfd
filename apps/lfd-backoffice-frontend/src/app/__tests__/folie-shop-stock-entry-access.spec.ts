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
import { PushNotificationsService } from '../shared/push/push-notifications.service';

/**
 * **L'entrée « Stock » de la Folie Shop** (`folie-shop/plan-stock.md`, S11) :
 * au rail ET aux tuiles, ouverte par le SEUL droit `folie_shop_stock:read` —
 * qui tient l'entrepôt n'a pas à tenir le catalogue.
 */
@Component({ template: '' })
class Blank {}

const LINK = '/folie-shop/stock';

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
async function tileLabels(granted: readonly StaffPermission[]): Promise<(string | null)[]> {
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
      .filter((tile) => tile.getAttribute('href') === LINK)
      .map((tile) => tile.getAttribute('label'));
  } finally {
    window.matchMedia = original;
  }
}

describe("App — l'entrée Stock de la Folie Shop", () => {
  it('paraît au rail pour qui ne tient que le stock, sans le catalogue', async () => {
    const labels = await railLabels(['folie_shop_stock:read']);
    expect(labels).toContain('Stock');
    expect(labels).not.toContain('Produits');
  });

  it('reste fermée à qui ne tient que le catalogue', async () => {
    expect(await railLabels(['folie_shop_catalogue:read'])).not.toContain('Stock');
  });

  it('paraît aussi aux tuiles du menu mobile, sous le même droit', async () => {
    expect(await tileLabels(['folie_shop_stock:read'])).toEqual(['Stock']);
    expect(await tileLabels(['folie_shop_catalogue:read'])).toEqual([]);
  });

  it('qui ne tient que la valeur du stock entre par la page Valeur', async () => {
    configureApp(['folie_shop_stock_value:read']);
    const fixture = TestBed.createComponent(App);
    await TestBed.inject(Router).navigateByUrl(LINK);
    fixture.detectChanges();
    const entry = (fixture.nativeElement as HTMLElement).querySelector(
      'a[fold-menu-item][label="Stock"]',
    );
    expect(entry?.getAttribute('href')).toBe('/folie-shop/stock/valeur');
  });
});
