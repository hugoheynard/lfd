import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { type OrderCutoffView } from '@lfd/contracts';
import {
  DEFAULT_ORDER_CUTOFF_SETTINGS,
  type ProductionSettingsView,
  type StaffPermission,
} from '@lfd/backoffice-contracts';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { OrderCutoffWaiversService } from '../../../commandes/order-cutoff-waivers.service';
import { OrderLateFeeService } from '../../../comptabilite/order-late-fee/order-late-fee.service';
import { ProductionSettingsService } from '../../../production/production-settings.service';
import { NotifyService } from '../../../notify.service';
import { OrderCutoffSettingsService } from '../order-cutoff-settings.service';
import { OrderCutoffsService } from '../order-cutoffs.service';
import { OrderCutoffsPage } from './order-cutoffs-page';

/**
 * **Heure limite de commande** (plan-reglages-commandes.md §3.2) : la limite
 * générale (pour tout le monde, 2026-10-21), les dérogations sous leur propre
 * droit, et le renvoi au référentiel sous `pim_catalog:read`.
 */
const GENERAL: OrderCutoffView = {
  id: 'cutoff-1',
  pickupAddressId: null,
  pickupLabel: null,
  weekday: null,
  daysBefore: 1,
  time: '23:00',
  graceMinutes: 60,
};

async function mount(
  permissions: readonly StaffPermission[],
  general: OrderCutoffView | null = null,
  readSettings: () => Promise<Partial<ProductionSettingsView>> = () => Promise.resolve({}),
): Promise<ComponentFixture<OrderCutoffsPage>> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [OrderCutoffsPage],
    providers: [
      provideRouter([]),
      { provide: OrderCutoffsService, useValue: { general: () => Promise.resolve(general) } },
      { provide: ProductionSettingsService, useValue: { settings: readSettings } },
      { provide: OrderLateFeeService, useValue: { read: () => Promise.resolve(null) } },
      {
        provide: OrderCutoffSettingsService,
        useValue: { read: () => Promise.resolve(DEFAULT_ORDER_CUTOFF_SETTINGS) },
      },
      { provide: OrderCutoffWaiversService, useValue: { listOpen: () => Promise.resolve([]) } },
      { provide: NotifyService, useValue: { success: () => undefined, error: () => undefined } },
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission): boolean => permissions.includes(p) },
      },
    ],
  });
  const fixture = TestBed.createComponent(OrderCutoffsPage);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

const root = (fixture: ComponentFixture<OrderCutoffsPage>): HTMLElement =>
  fixture.nativeElement as HTMLElement;

const consequence = (fixture: ComponentFixture<OrderCutoffsPage>): string =>
  root(fixture)
    .querySelector('[data-cutoff-consequence]')
    ?.textContent?.replace(/\s+/gu, ' ')
    .trim() ?? '';

async function openCatchUp(fixture: ComponentFixture<OrderCutoffsPage>): Promise<void> {
  const tab = [...root(fixture).querySelectorAll<HTMLElement>('[role="tab"]')].find((entry) =>
    entry.textContent?.includes('Rattrapage'),
  );
  tab?.click();
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

describe('OrderCutoffsPage', () => {
  it('monte la limite générale, sans carte par clientèle (modèle du 2026-10-21)', async () => {
    const fixture = await mount(['lfc_order_settings:read']);

    expect(root(fixture).querySelector('app-cutoffs-section')).not.toBeNull();
    expect(root(fixture).querySelector('[data-b2c-card]')).toBeNull();
  });

  it('porte la limite du réassort boutique, opposée au réassort « Pour demain » (R1, 2026-10-21)', async () => {
    const fixture = await mount(['lfc_order_settings:read']);

    expect(root(fixture).querySelector('app-resupply-cutoff-card')?.textContent).toContain(
      '« Pour demain »',
    );
  });

  it('ne montre ni dérogations ni renvoi sans leurs droits', async () => {
    const fixture = await mount(['lfc_order_settings:read']);

    await openCatchUp(fixture);

    expect(root(fixture).querySelector('app-cutoff-waivers-card')).toBeNull();
    expect(root(fixture).querySelector('[data-pim-link]')).toBeNull();
  });

  it('réunit la durée, les dérogations et la surtaxe dans l’onglet « Rattrapage », sous `b2b_order_waivers:read`', async () => {
    const fixture = await mount(['lfc_order_settings:read', 'b2b_order_waivers:read'], GENERAL);
    expect(root(fixture).querySelector('app-cutoff-waivers-card')).toBeNull();

    await openCatchUp(fixture);

    const panel = root(fixture).querySelector('[data-catch-up-tab]');
    expect(panel?.querySelector('[data-grace-duration]')?.textContent).toContain('1 heure');
    expect(panel?.querySelector('app-cutoff-waivers-card')).not.toBeNull();
    expect(panel?.querySelector('app-late-fee-summary-card')).not.toBeNull();
    expect(root(fixture).querySelector<HTMLElement>('[data-limits-tab]')?.hidden).toBe(true);
    expect(root(fixture).querySelector('[data-waivers-blocked]')).toBeNull();
  });

  it('avertit qu’aucune dérogation ne peut servir quand le rattrapage est à « Aucun »', async () => {
    const fixture = await mount(['lfc_order_settings:read', 'b2b_order_waivers:read'], {
      ...GENERAL,
      graceMinutes: 0,
    });
    await openCatchUp(fixture);

    expect(root(fixture).querySelector('[data-waivers-blocked]')?.textContent).toContain(
      'aucune dérogation ne peut servir',
    );
  });

  it('avertit aussi quand l’heure générale n’est pas posée', async () => {
    const fixture = await mount(['lfc_order_settings:read', 'b2b_order_waivers:read']);
    await openCatchUp(fixture);

    expect(root(fixture).querySelector('[data-waivers-blocked]')?.textContent).toContain(
      'pas posée',
    );
  });

  it('dit l’arrêt du plan à la plus tardive des deux heures', async () => {
    const fixture = await mount(['lfc_order_settings:read'], { ...GENERAL, time: '22:30' });

    expect(root(fixture).querySelector('[data-cutoff-consequence]')?.textContent).toContain(
      'la veille à 23:30',
    );
    expect(root(fixture).querySelector('app-cutoffs-section [data-cutoff-consequence]')).toBeNull();
  });

  it('en automatique, dit que le plan s’arrête tout seul', async () => {
    const fixture = await mount(
      ['lfc_order_settings:read', 'production_settings:read'],
      GENERAL,
      () => Promise.resolve({}),
    );

    expect(consequence(fixture)).toContain("le plan du fournil s'arrête tout seul");
  });

  it('en manuel, dit qu’il peut être arrêté à la main et que l’équipe saisit encore', async () => {
    const fixture = await mount(
      ['lfc_order_settings:read', 'production_settings:read'],
      GENERAL,
      () =>
        Promise.resolve({
          planArrest: { mode: 'manual', fallback: { daysBefore: 0, time: '04:00' } },
        }),
    );

    expect(consequence(fixture)).toContain('peut être arrêté à la main');
    expect(consequence(fixture)).toContain("l'équipe peut encore saisir");
    expect(consequence(fixture)).not.toContain('tout seul');
  });

  it('🔴 sans `production_settings:read`, n’appelle rien et dit une phrase vraie dans les deux modes', async () => {
    const read = vi.fn(() => Promise.resolve({}));
    const fixture = await mount(['lfc_order_settings:read'], GENERAL, read);

    expect(read).not.toHaveBeenCalled();
    expect(consequence(fixture)).toContain("ne s'arrête pas avant");
    expect(consequence(fixture)).not.toMatch(/tout seul|à la main/u);
  });

  it('une lecture ratée du mode garde la même phrase', async () => {
    const fixture = await mount(
      ['lfc_order_settings:read', 'production_settings:read'],
      GENERAL,
      () => Promise.reject(new Error('réseau')),
    );

    expect(consequence(fixture)).toContain("ne s'arrête pas avant");
  });

  it('renvoie au référentiel sous `pim_catalog:read`, par un simple lien', async () => {
    const fixture = await mount(['lfc_order_settings:read', 'pim_catalog:read']);

    const link = root(fixture).querySelector('[data-pim-link] a');
    expect(link?.getAttribute('href')).toBe('/pim/limites-de-commande');
  });

  /** L'interrupteur est retiré, et le jour même a sa page (2026-10-21). */
  it('ne monte plus ni l’interrupteur ni le jour même', async () => {
    const fixture = await mount(['lfc_order_settings:read']);

    expect(root(fixture).querySelector('app-cutoff-switch-card')).toBeNull();
    expect(root(fixture).querySelector('[data-same-day]')).toBeNull();
  });

  it('s’ouvre sur le rattrapage par `?onglet=rattrapage`', async () => {
    const fixture = await mount(['lfc_order_settings:read'], GENERAL);
    fixture.componentRef.setInput('onglet', 'rattrapage');
    fixture.detectChanges();

    expect(root(fixture).querySelector('[data-catch-up-tab]')).not.toBeNull();
  });

  it('🔴 avec le seul droit de la surtaxe, montre la surtaxe et rien des heures', async () => {
    const fixture = await mount(['b2b_late_fee:read']);

    expect(root(fixture).querySelector('app-late-fee-summary-card')).not.toBeNull();
    expect(root(fixture).querySelector('[data-cutoff-tabs]')).toBeNull();
    expect(root(fixture).querySelector('app-cutoffs-section')).toBeNull();
    expect(root(fixture).querySelector('app-grace-card')).toBeNull();
    expect(root(fixture).querySelector('app-cutoff-waivers-card')).toBeNull();
  });
});
