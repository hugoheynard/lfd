import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { OrderLateFeePayload, OrderLateFeeView } from '@lfd/contracts';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import type { VatRate } from '../../../pim/data/models';
import { VatRateHttpApi } from '../../../pim/catalogue/vat-rates/vat-http-api';
import { OrderLateFeePage } from '../order-late-fee-page';
import { OrderLateFeeService } from '../order-late-fee.service';

/** Un taux du référentiel, réduit à ce que l'écran en lit. */
function rate(name: string, percent: number): VatRate {
  return { id: name, name, description: '', percent, usage: {}, archived: false };
}

interface Harness {
  readonly page: OrderLateFeePage;
  readonly save: ReturnType<typeof vi.fn>;
  readonly clear: ReturnType<typeof vi.fn>;
}

const WRITE: readonly StaffPermission[] = ['b2b_late_fee:read', 'b2b_late_fee:write'];

async function mount(
  setting: OrderLateFeeView,
  rates: VatRate[] | Error = [],
  permissions: readonly StaffPermission[] = WRITE,
): Promise<Harness> {
  const save = vi.fn(async () => undefined);
  const clear = vi.fn(async () => undefined);
  TestBed.configureTestingModule({
    providers: [
      {
        provide: OrderLateFeeService,
        useValue: { read: async () => setting, save, clear },
      },
      {
        provide: VatRateHttpApi,
        useValue: {
          list: async () => {
            if (rates instanceof Error) {
              throw rates;
            }
            return rates;
          },
        },
      },
      { provide: NotifyService, useValue: { success: () => undefined, error: () => undefined } },
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission): boolean => permissions.includes(p) },
      },
    ],
  });
  const page = TestBed.runInInjectionContext(() => new OrderLateFeePage());
  // Le constructeur a déjà lancé le chargement ; on le rejoue pour attendre
  // dessus plutôt que d'espérer une microtâche.
  await TestBed.runInInjectionContext(() => page['load']());
  return { page, save, clear };
}

describe("l'écran de surtaxe de retard", () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  it('se lit seulement sans `b2b_late_fee:write` : ni bouton, ni envoi', async () => {
    // Le droit est détaché de `b2b_settings` (2026-09-29) : qui le lit sans
    // l'écrire voit le réglage, et le serveur refuserait de toute façon.
    const { page, save, clear } = await mount(
      { fee: { mode: 'amount', cents: 1500 }, vatRatePercent: 20 },
      [rate('Normal', 20)],
      ['b2b_late_fee:read'],
    );

    expect(page['canWrite']()).toBe(false);
    page['setFee'](null);
    await page['submit']();
    expect(clear).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it("n'envoie jamais un montant sans taux", async () => {
    // Le serveur LÈVE quand une surtaxe arrive sans taux, au lieu d'en inventer
    // un. L'écran ne doit pas laisser découvrir cette règle en production.
    const { page, save } = await mount(null, [rate('Normal', 20)]);
    page['setFee']({ direction: 'increase', mode: 'amount', cents: 1500 });

    expect(page['missingRate']()).toBe(true);
    await page['submit']();
    expect(save).not.toHaveBeenCalled();
  });

  it('retire le réglage au lieu d’enregistrer un montant nul', async () => {
    // « 0 € de surtaxe » et « pas de surtaxe » se relisent différemment six mois
    // plus tard, et le serveur ne stocke pas le premier.
    const { page, save, clear } = await mount(
      { fee: { mode: 'amount', cents: 1500 }, vatRatePercent: 20 },
      [rate('Normal', 20)],
    );
    page['setFee'](null);

    await page['submit']();
    expect(clear).toHaveBeenCalledTimes(1);
    expect(save).not.toHaveBeenCalled();
  });

  it('enregistre le pourcentage choisi, jamais un identifiant de taux', async () => {
    // Ce qui voyage est un nombre : le serveur B2B ne dépend d'aucun taux du
    // référentiel, et cet écran est la seule jonction entre les deux.
    const { page, save } = await mount(null, [rate('Réduit', 5.5), rate('Normal', 20)]);
    page['setFee']({ direction: 'increase', mode: 'percent', bp: 1000 });
    page['onRate']('5.5');

    await page['submit']();
    const payload: OrderLateFeePayload = {
      fee: { mode: 'percent', bp: 1000 },
      vatRatePercent: 5.5,
    };
    expect(save).toHaveBeenCalledWith(payload);
  });

  it('garde proposé un taux qui a disparu du référentiel', async () => {
    // Sans ça, ouvrir l'écran effacerait silencieusement le taux réglé : le
    // sélecteur n'aurait aucune option correspondante, donc plus de valeur.
    const { page } = await mount({ fee: { mode: 'amount', cents: 1500 }, vatRatePercent: 13 }, [
      rate('Normal', 20),
    ]);

    expect(page['orphanRate']()).toBe(true);
    expect(page['rateChoices']().map((choice) => choice.value)).toContain('13');
    expect(page['rateValue']()).toBe('13');
  });

  it('ne propose qu’un choix par pourcentage', async () => {
    // C'est le POURCENTAGE qu'on enregistre : deux taux à 20 % sont le même
    // choix, et deux lignes identiques feraient douter de la différence.
    const { page } = await mount(null, [rate('Normal', 20), rate('Normal bis', 20)]);

    expect(page['rateChoices']()).toHaveLength(1);
  });

  it('reste lisible quand les taux du référentiel ne répondent pas', async () => {
    // Les taux ne sont qu'une liste de choix ; le réglage, lui, est chargé.
    const { page } = await mount(
      { fee: { mode: 'amount', cents: 1500 }, vatRatePercent: 20 },
      new Error('403'),
    );

    expect(page['state']()).toBe('ready');
    expect(page['ratesUnavailable']()).toBe(true);
    // Et surtout : on n'accuse pas le taux d'être orphelin faute d'avoir la liste.
    expect(page['orphanRate']()).toBe(false);
  });

  /** Le renvoi pointait le référentiel ; l'heure et son rattrapage vivent aux Réglages (2026-10-21). */
  it('renvoie à la page de l’heure limite', async () => {
    TestBed.configureTestingModule({
      imports: [OrderLateFeePage],
      providers: [
        provideRouter([]),
        { provide: OrderLateFeeService, useValue: { read: async () => null } },
        { provide: VatRateHttpApi, useValue: { list: async () => [] } },
        { provide: NotifyService, useValue: { success: () => undefined, error: () => undefined } },
        { provide: PermissionsStore, useValue: { can: () => true } },
      ],
    });
    const fixture = TestBed.createComponent(OrderLateFeePage);
    // Le renvoi n'apparaît qu'une fois le réglage lu : on attend le chargement.
    await fixture.componentInstance['load']();
    fixture.detectChanges();

    const link = (fixture.nativeElement as HTMLElement).querySelector('[data-cutoff-link] a');
    expect(link?.getAttribute('href')).toBe('/reglages/commandes/heure-limite');
  });
});
