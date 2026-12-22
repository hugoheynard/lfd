import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { LegalEntityView, PayerBillingModeView } from '@lfd/contracts';
import type {
  CardGroupingName,
  PayerCardInvoicingView,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { FoldInlineConfirmComponent, FoldViewToggleComponent } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { LegalEntitiesService } from '../../comptabilite/legal-entities.service';
import { NotifyService } from '../../notify.service';
import { PayerBillingModeService } from '../facturation/payer-billing-mode.service';
import { PayerCardInvoicingService } from '../facturation/payer-card-invoicing.service';
import { CardInvoicingChoice } from './card-invoicing-choice';

/** Des instants seulement affichés : aucun n'est comparé à l'horloge. */
const DEC_1 = '2026-11-30T23:00:00.000Z';

const ENTITY = { id: 'le1', name: 'La Folie Douce', archivedAt: null } as const;

function cardView(over: Partial<PayerCardInvoicingView> = {}): PayerCardInvoicingView {
  return {
    legalEntityId: 'le1',
    companyId: 'c1',
    payerCompanyId: 'c1',
    followsPayer: null,
    grouping: 'per_order',
    since: null,
    scheduled: null,
    ...over,
  };
}

const MODE: PayerBillingModeView = {
  legalEntityId: 'le1',
  payerCompanyId: 'c1',
  mode: 'monthly',
  since: null,
  scheduled: null,
  changeLockedUntil: null,
  upcomingClosures: [
    {
      closesAt: DEC_1,
      periodLabel: 'du 1er au 30 novembre 2026',
      invoicedOn: '2026-11-30',
      periodDays: 30,
    },
  ],
};

interface Wire {
  view: PayerCardInvoicingView;
  refuse: unknown;
  after: PayerCardInvoicingView | null;
  readonly said: string[];
  readonly set: { company: string; grouping: CardGroupingName; reason: string }[];
  readonly cancelled: string[];
  gets: number;
}

let wire: Wire;

async function boot(
  view: PayerCardInvoicingView,
  granted: readonly StaffPermission[] = ['b2b_accounting:read', 'b2b_accounting:write'],
): Promise<ComponentFixture<CardInvoicingChoice>> {
  wire = { view, refuse: null, after: null, said: [], set: [], cancelled: [], gets: 0 };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [CardInvoicingChoice],
    providers: [
      {
        provide: LegalEntitiesService,
        useValue: {
          list: (): Promise<readonly Pick<LegalEntityView, 'id' | 'name' | 'archivedAt'>[]> =>
            Promise.resolve([ENTITY]),
        },
      },
      {
        provide: PayerCardInvoicingService,
        useValue: {
          get: () => {
            wire.gets += 1;
            return Promise.resolve(wire.view);
          },
          set: (
            _entity: string,
            company: string,
            payload: { grouping: CardGroupingName; reason: string },
          ) => {
            if (wire.refuse !== null) {
              return Promise.reject(wire.refuse);
            }
            wire.set.push({ company, ...payload });
            if (wire.after !== null) {
              wire.view = wire.after;
            }
            return Promise.resolve();
          },
          cancelScheduled: (entity: string) => {
            wire.cancelled.push(entity);
            return Promise.resolve();
          },
        },
      },
      { provide: PayerBillingModeService, useValue: { get: () => Promise.resolve(MODE) } },
      {
        provide: NotifyService,
        useValue: { success: (message: string) => wire.said.push(message), error: () => undefined },
      },
      {
        provide: PermissionsStore,
        useValue: { can: (permission: StaffPermission): boolean => granted.includes(permission) },
      },
    ],
  });
  const fixture = TestBed.createComponent(CardInvoicingChoice);
  fixture.componentRef.setInput('companyId', 'c1');
  fixture.detectChanges();
  await settle(fixture);
  return fixture;
}

async function settle(fixture: ComponentFixture<CardInvoicingChoice>): Promise<void> {
  for (let turn = 0; turn < 4; turn += 1) {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    fixture.detectChanges();
  }
}

const text = (fixture: ComponentFixture<CardInvoicingChoice>): string =>
  ((fixture.nativeElement as HTMLElement).textContent ?? '').replace(/\s+/gu, ' ');

const find = (fixture: ComponentFixture<CardInvoicingChoice>, selector: string) =>
  (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector);

const confirms = (fixture: ComponentFixture<CardInvoicingChoice>) =>
  fixture.debugElement.queryAll(By.directive(FoldInlineConfirmComponent));

async function choose(
  fixture: ComponentFixture<CardInvoicingChoice>,
  grouping: CardGroupingName,
): Promise<void> {
  fixture.debugElement
    .query(By.directive(FoldViewToggleComponent))
    .triggerEventHandler('valueChange', grouping);
  await settle(fixture);
}

async function typeReason(
  fixture: ComponentFixture<CardInvoicingChoice>,
  reason: string,
): Promise<void> {
  const area = find(fixture, '[data-card-invoicing-reason] textarea') as HTMLTextAreaElement;
  area.value = reason;
  area.dispatchEvent(new Event('input'));
  await settle(fixture);
}

describe('CardInvoicingChoice — facture carte à chaque commande ou regroupée', () => {
  it('un payeur jamais changé : « à chaque commande, par défaut », rien à enregistrer', async () => {
    const fixture = await boot(cardView());

    expect(text(fixture)).toContain('À chaque commande, par défaut.');
    expect(find(fixture, '[data-card-invoicing-change]')).toBeNull();
  });

  it('basculer annonce la date d’effet et demande un motif avant d’enregistrer', async () => {
    const fixture = await boot(cardView());
    await choose(fixture, 'per_period');

    expect(wire.set).toEqual([]);
    expect(find(fixture, '[data-card-invoicing-effective]')?.textContent).toContain(
      'à la clôture du 1er décembre 2026',
    );
    expect((find(fixture, '[data-card-invoicing-save]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('avec un motif, enregistrer envoie le réglage et le motif nettoyé, puis dit la date relue', async () => {
    const fixture = await boot(cardView());
    wire.after = cardView({
      scheduled: { grouping: 'per_period', effectiveAt: DEC_1, reason: 'demande du client' },
    });
    await choose(fixture, 'per_period');
    await typeReason(fixture, '  demande du client  ');
    confirms(fixture).at(-1)?.triggerEventHandler('confirmed', '');
    await settle(fixture);

    expect(wire.set).toEqual([
      { company: 'c1', grouping: 'per_period', reason: 'demande du client' },
    ]);
    expect(wire.said).toEqual([
      'Regroupée (suit le mode de facturation) à partir de la clôture du 1er décembre 2026.',
    ]);
    expect(find(fixture, '[data-card-invoicing-scheduled]')?.textContent).toContain(
      'demande du client',
    );
  });

  it('le refus 409 d’un client public reste à l’écran, avec les mots du serveur', async () => {
    const fixture = await boot(cardView());
    wire.refuse = new HttpErrorResponse({
      status: 409,
      error: { message: 'Un client public reçoit ses factures par Chorus Pro, à chaque commande.' },
    });
    await choose(fixture, 'per_period');
    await typeReason(fixture, 'demande du client');
    confirms(fixture).at(-1)?.triggerEventHandler('confirmed', '');
    await settle(fixture);

    expect(text(fixture)).toContain('Un client public reçoit ses factures par Chorus Pro');
    expect(wire.said).toEqual([]);
  });

  it('un changement programmé ferme le geste et s’annule', async () => {
    const fixture = await boot(
      cardView({
        scheduled: { grouping: 'per_period', effectiveAt: DEC_1, reason: 'demande du client' },
      }),
    );
    await choose(fixture, 'per_order');
    expect(find(fixture, '[data-card-invoicing-save]')).toBeNull();

    confirms(fixture)[0]?.triggerEventHandler('confirmed', '');
    await settle(fixture);
    expect(wire.cancelled).toEqual(['le1']);
  });

  it('un site facturé chez son principal lit le réglage sans pouvoir le changer', async () => {
    const fixture = await boot(
      cardView({ payerCompanyId: 'p1', followsPayer: { id: 'p1', name: 'Groupe Lac' } }),
    );

    expect(find(fixture, '[data-card-invoicing-follows]')?.textContent).toContain('Groupe Lac');
    await choose(fixture, 'per_period');
    expect(find(fixture, '[data-card-invoicing-change]')).toBeNull();
  });

  it('sans le droit d’écrire, aucun bouton', async () => {
    const fixture = await boot(cardView(), ['b2b_accounting:read']);
    await choose(fixture, 'per_period');

    expect(find(fixture, '[data-card-invoicing-no-write]')).not.toBeNull();
    expect(find(fixture, '[data-card-invoicing-save]')).toBeNull();
  });

  it('sans le droit de lire, rien n’est demandé ni montré', async () => {
    const fixture = await boot(cardView(), []);

    expect(wire.gets).toBe(0);
    expect(text(fixture).trim()).toBe('');
  });
});
