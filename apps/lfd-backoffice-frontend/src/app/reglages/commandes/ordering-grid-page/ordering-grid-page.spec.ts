import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { DeliveryAvailabilityView, OrderOpeningView } from '@lfd/contracts';
import type {
  ClientOrderingFactsView,
  CounterSettingsPayload,
  CounterSettingsView,
  DeliveryAvailabilityPatch,
  OrderCutoffSettingsView,
  SiteView,
  StaffPermission,
  StaffRoleView,
} from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { StaffRolesService } from '../../../admin/roles/staff-roles.service';
import { PermissionsStore } from '../../../auth/permissions.store';
import { DeliveryAvailabilityService } from '../../../b2b/reglages/delivery-availability.service';
import { CounterSettingsService } from '../../comptoir/counter-settings.service';
import { SitesService } from '../../sites/sites.service';
import { OrderCutoffSettingsService } from '../order-cutoff-settings.service';
import { OrderCutoffsService } from '../order-cutoffs.service';
import { OrderOpeningExemptionsService } from '../order-opening-exemptions.service';
import { OrderOpeningService } from '../order-opening.service';
import { OrderingClientCard } from '../ordering-client-card/ordering-client-card';
import { OrderingGridService } from '../ordering-grid.service';
import { AdminCompaniesService } from '../../../comptes-clients/admin-companies.service';
import { OrderingGridPage } from './ordering-grid-page';

/**
 * **« Qui commande »** (`qui-commande.md`, § 2 et § 3) : la page
 * lit les réglages permis, calcule la grille par `orderingGridOf`, dit « non
 * lu » d'un réglage manquant, et porte les interrupteurs — un geste appelle la
 * route existante, puis la grille se recalcule ; un refus ne change rien.
 */

const OPENING: OrderOpeningView = {
  ordersOpenToB2b: true,
  ordersOpenToB2c: true,
  firstServiceDayB2b: null,
  firstServiceDayB2c: null,
  updatedAt: null,
  updatedBy: null,
};

const DELIVERY: DeliveryAvailabilityView = {
  openToB2b: true,
  openToB2c: true,
  windowMode: 'slot',
  updatedAt: null,
  updatedBy: null,
};

/** Une vue de site réduite à ce que la page lit ; le reste n'entre pas dans la grille. */
function site(id: string, label: string, b2c: boolean, extra: Partial<SiteView> = {}): SiteView {
  return {
    id,
    label,
    pickup: true,
    pickupAudiences: { b2b: true, b2c },
    archivedAt: null,
    ...extra,
  } as SiteView;
}

const SITES: readonly SiteView[] = [
  site('centre', 'Centre', true),
  site('atelier', 'Atelier', false),
  site('depot', 'Dépôt', true, { pickup: false }),
  site('ancien', 'Ancien', true, { archivedAt: '2026-01-01T00:00:00.000Z' }),
];

const COUNTER: CounterSettingsView = {
  sites: [
    {
      siteId: 'centre',
      siteLabel: 'Centre',
      stockTracking: true,
      immediateWithoutStock: false,
      publicOnlineWithoutStock: false,
      updatedAt: null,
      updatedBy: null,
    },
    {
      siteId: 'atelier',
      siteLabel: 'Atelier',
      stockTracking: false,
      immediateWithoutStock: false,
      publicOnlineWithoutStock: false,
      updatedAt: null,
      updatedBy: null,
    },
  ],
};

/** Une lecture servie, ou en panne ; les écritures notées. */
class Fake<T> {
  readonly writes: unknown[] = [];
  refusal: unknown = null;

  constructor(public current: T | Error) {}

  read(): Promise<T> {
    return this.current instanceof Error
      ? Promise.reject(this.current)
      : Promise.resolve(this.current);
  }

  /** Un `204` qui applique `next` ; un refus n'applique rien. */
  write(payload: unknown, next: (current: T) => T): Promise<void> {
    this.writes.push(payload);
    if (this.refusal !== null) {
      return Promise.reject(this.refusal);
    }
    if (!(this.current instanceof Error)) {
      this.current = next(this.current);
    }
    return Promise.resolve();
  }
}

interface Fakes {
  readonly client: Fake<ClientOrderingFactsView>;
  readonly opening: Fake<OrderOpeningView>;
  readonly delivery: Fake<DeliveryAvailabilityView>;
  readonly sameDay: Fake<OrderCutoffSettingsView>;
  readonly sites: Fake<readonly SiteView[]>;
  readonly counter: Fake<CounterSettingsView>;
}

function fakes(): Fakes {
  return {
    client: new Fake(PARTICULAR_FACTS),
    opening: new Fake(OPENING),
    delivery: new Fake(DELIVERY),
    sameDay: new Fake({
      sameDayPublicAllowed: true,
      sameDayProAllowed: true,
      sameDayProOnline: true,
      sameDayProWithoutCredit: 'refuse',
      shelfHoldMinutes: 30,
    } as OrderCutoffSettingsView),
    sites: new Fake(SITES),
    counter: new Fake(COUNTER),
  };
}

/** Un particulier que la boutique, fermée aux particuliers, laisse commander par exemption. */
const PARTICULAR_FACTS: ClientOrderingFactsView = {
  client: {
    kind: 'particular',
    audience: 'b2c',
    ordersOpen: false,
    canOrder: true,
    firstServiceDay: null,
    publicPayer: false,
  },
  companyStatus: null,
  accountSettlement: null,
  inHouse: false,
  siteMenu: null,
};

const EVERYTHING: readonly StaffPermission[] = [
  'lfc_order_opening:read',
  'lfc_order_opening:write',
  'lfc_order_settings:read',
  'lfc_order_settings:write',
  'delivery_availability:read',
  'delivery_availability:write',
  'lfc_site_settings:read',
  'staff_access:read',
];

const ROLE: StaffRoleView = {
  key: 'commercial',
  label: 'Commercial',
  locked: false,
  grants: [],
  permissions: ['b2b_place_order:write', 'b2b_order_waivers:write'],
  memberCount: 1,
  archivedAt: null,
};

async function mount(
  f: Fakes,
  granted: readonly StaffPermission[] = EVERYTHING,
): Promise<ComponentFixture<OrderingGridPage>> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [OrderingGridPage],
    providers: [
      provideRouter([]),
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => granted.includes(p) } },
      {
        provide: OrderOpeningService,
        useValue: {
          read: () => f.opening.read(),
          update: (patch: Partial<OrderOpeningView>) =>
            f.opening.write(patch, (current) => ({ ...current, ...patch })),
        },
      },
      { provide: OrderOpeningExemptionsService, useValue: { list: () => Promise.resolve([]) } },
      {
        provide: DeliveryAvailabilityService,
        useValue: {
          read: () => f.delivery.read(),
          update: (patch: DeliveryAvailabilityPatch) =>
            f.delivery.write(patch, (current) => ({
              ...current,
              openToB2b: patch.openToB2b ?? current.openToB2b,
              openToB2c: patch.openToB2c ?? current.openToB2c,
            })),
        },
      },
      {
        provide: OrderCutoffSettingsService,
        useValue: {
          read: () => f.sameDay.read(),
          update: (patch: Partial<OrderCutoffSettingsView>) =>
            f.sameDay.write(patch, (current) => ({ ...current, ...patch })),
        },
      },
      { provide: SitesService, useValue: { list: () => f.sites.read() } },
      {
        provide: CounterSettingsService,
        useValue: {
          read: () => f.counter.read(),
          setSettings: (siteId: string, payload: CounterSettingsPayload) =>
            f.counter.write({ siteId, payload }, (current) => ({
              sites: current.sites.map((line) =>
                line.siteId === siteId
                  ? {
                      ...line,
                      ...payload,
                      publicOnlineWithoutStock:
                        payload.publicOnlineWithoutStock ?? line.publicOnlineWithoutStock,
                    }
                  : line,
              ),
            })),
        },
      },
      { provide: StaffRolesService, useValue: { list: () => Promise.resolve([ROLE]) } },
      { provide: OrderCutoffsService, useValue: { general: () => Promise.resolve(null) } },
      {
        provide: OrderingGridService,
        useValue: { company: () => f.client.read(), particular: () => f.client.read() },
      },
      { provide: AdminCompaniesService, useValue: { list: () => Promise.resolve([]) } },
    ],
  });
  const fixture = TestBed.createComponent(OrderingGridPage);
  await settle(fixture);
  return fixture;
}

async function settle(fixture: ComponentFixture<OrderingGridPage>): Promise<void> {
  for (let tick = 0; tick < 4; tick += 1) {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  fixture.detectChanges();
}

const host = (fixture: ComponentFixture<OrderingGridPage>): HTMLElement =>
  fixture.nativeElement as HTMLElement;

/** Le libellé d'état d'une case de la grille, tel qu'il s'affiche. */
const cellText = (fixture: ComponentFixture<OrderingGridPage>, key: string): string =>
  host(fixture).querySelector(`[data-cell="${key}"]`)?.textContent?.replace(/\s+/g, ' ').trim() ??
  '';

describe('OrderingGridPage — la grille', () => {
  it('montre les cinq colonnes nommées en entier, et les cinq formes', async () => {
    const fixture = await mount(fakes());
    const text = host(fixture).textContent ?? '';

    for (const label of [
      'Particulier en ligne',
      'Particulier par l’équipe',
      'Pro en ligne',
      'Pro par le commercial',
      'Pro au comptoir',
      'Programmée, retrait',
      'Programmée, livraison',
      'Aujourd’hui, sur stock',
      'Aujourd’hui, à produire',
      'Panier récurrent, chaque échéance',
    ]) {
      expect(text).toContain(label);
    }
    expect(cellText(fixture, 'scheduled_delivery:pro_online')).toBe('ouvert ① ④');
    expect(cellText(fixture, 'scheduled_delivery:particular_staff')).toContain('règle du code');
    expect(cellText(fixture, 'recurring:particular_online')).toBe('—');
  });

  it('ne lit que les sites qui remettent, et pas les archivés', async () => {
    const fixture = await mount(fakes());
    const choice = host(fixture).querySelector('[data-point-choice]')?.textContent ?? '';

    expect(choice).toContain('Tous les points');
    expect(choice).toContain('Centre');
    expect(choice).toContain('Atelier');
    expect(choice).not.toContain('Dépôt');
    expect(choice).not.toContain('Ancien');
  });

  it('dit pourquoi, au clic sur une case', async () => {
    const fixture = await mount(fakes());

    host(fixture)
      .querySelector<HTMLButtonElement>('[data-cell="scheduled_pickup:particular_online"]')
      ?.click();
    fixture.detectChanges();

    expect(host(fixture).querySelector('[data-why]')?.textContent).toContain(
      'Sous condition : 1 point sur 2 reçoit les particuliers — pas « Atelier » (⑤).',
    );
  });

  it('se recalcule pour le point choisi', async () => {
    const fixture = await mount(fakes());
    expect(cellText(fixture, 'scheduled_pickup:particular_online')).toContain('sous condition');

    fixture.componentInstance['choosePoint']('atelier');
    fixture.detectChanges();
    expect(cellText(fixture, 'scheduled_pickup:particular_online')).toContain('fermé');

    fixture.componentInstance['choosePoint']('centre');
    fixture.detectChanges();
    expect(cellText(fixture, 'scheduled_pickup:particular_online')).toContain('ouvert');

    fixture.componentInstance['choosePoint']('all');
    fixture.detectChanges();
    expect(cellText(fixture, 'scheduled_pickup:particular_online')).toContain('sous condition');
  });
});

describe('OrderingGridPage — non lu, jamais fermé', () => {
  it('🔴 un échec de lecture dit « non lu » dans ses cases, et le nomme en tête', async () => {
    const f = fakes();
    f.delivery.current = new Error('panne');
    const fixture = await mount(f);

    expect(cellText(fixture, 'scheduled_delivery:pro_online')).toContain('non lu');
    expect(cellText(fixture, 'scheduled_delivery:pro_online')).not.toContain('fermé');
    expect(host(fixture).querySelector('[data-unread]')?.textContent).toContain('la livraison');
    expect(host(fixture).querySelector('app-delivery-audiences-card')).toBeNull();
  });

  it('un réglage hors de ses droits dit « non lu », sans le compter comme un échec', async () => {
    const fixture = await mount(fakes(), ['lfc_site_settings:read']);

    expect(cellText(fixture, 'scheduled_pickup:pro_online')).toContain('non lu');
    expect(cellText(fixture, 'scheduled_pickup:pro_commercial')).toContain('ouvert');
    expect(host(fixture).querySelector('[data-unread]')).toBeNull();
  });
});

describe('OrderingGridPage — chaque bloc sous son droit', () => {
  it('montre tous les blocs à qui a tous les droits', async () => {
    const fixture = await mount(fakes());
    const page = host(fixture);

    expect(page.querySelector('app-order-opening-audiences-card')).not.toBeNull();
    expect(page.querySelector('app-delivery-audiences-card')).not.toBeNull();
    expect(page.querySelector('app-same-day-circuit-card')).not.toBeNull();
    expect(page.querySelector('app-ordering-points-card')).not.toBeNull();
    expect(page.querySelector('app-ordering-team-card')).not.toBeNull();
    expect(page.querySelector('[data-ordering-team]')?.textContent).toContain('Commercial');
    expect(page.querySelector('app-ordering-code-rules-card')).not.toBeNull();
  });

  it.each<[StaffPermission, string]>([
    ['lfc_order_opening:read', 'app-order-opening-audiences-card'],
    ['delivery_availability:read', 'app-delivery-audiences-card'],
    ['lfc_order_settings:read', 'app-same-day-circuit-card'],
    ['staff_access:read', 'app-ordering-team-card'],
  ])('sans %s, pas de %s', async (missing, selector) => {
    const fixture = await mount(
      fakes(),
      EVERYTHING.filter((permission) => !permission.startsWith(missing.split(':')[0] ?? '')),
    );
    expect(host(fixture).querySelector(selector)).toBeNull();
  });

  it('sans le droit des sites, le tableau par point ne garde que ⑧, sans choix du point', async () => {
    const fixture = await mount(
      fakes(),
      EVERYTHING.filter((permission) => !permission.startsWith('lfc_site_settings')),
    );
    const points = host(fixture).querySelector('[data-ordering-points]');

    expect(host(fixture).querySelector('[data-point-choice]')).toBeNull();
    expect(points?.textContent).toContain('Équipe sans stock ⑧');
    expect(points?.textContent).toContain('Particuliers en ligne sans stock ⑧');
    expect(points?.textContent).not.toContain('Retrait pros ⑤');
  });

  it('sans le droit des réglages de commande, le tableau par point n’a pas de ⑧', async () => {
    const fixture = await mount(
      fakes(),
      EVERYTHING.filter((permission) => !permission.startsWith('lfc_order_settings')),
    );
    const points = host(fixture).querySelector('[data-ordering-points]');

    expect(points?.textContent).toContain('Retrait pros ⑤');
    expect(points?.textContent).not.toContain('Vente sans stock ⑧');
  });
});

describe('OrderingGridPage — les interrupteurs', () => {
  it('un geste appelle la route existante, puis la grille se recalcule', async () => {
    const f = fakes();
    const fixture = await mount(f);
    expect(cellText(fixture, 'scheduled_delivery:particular_online')).toContain('ouvert');

    host(fixture).querySelector<HTMLInputElement>('[data-delivery-b2c] input')?.click();
    fixture.detectChanges();
    host(fixture).querySelector<HTMLButtonElement>('[data-delivery-audiences-save]')?.click();
    await settle(fixture);

    expect(f.delivery.writes).toEqual([{ openToB2c: false }]);
    expect(cellText(fixture, 'scheduled_delivery:particular_online')).toContain('fermé');
  });

  it('🔴 un refus du serveur se dit, et la grille ne change pas', async () => {
    const f = fakes();
    f.delivery.refusal = { status: 409, error: { message: 'Refusé par le serveur.' } };
    const fixture = await mount(f);

    host(fixture).querySelector<HTMLInputElement>('[data-delivery-b2c] input')?.click();
    fixture.detectChanges();
    host(fixture).querySelector<HTMLButtonElement>('[data-delivery-audiences-save]')?.click();
    await settle(fixture);

    expect(f.delivery.writes).toEqual([{ openToB2c: false }]);
    expect(
      host(fixture).querySelector('[data-delivery-audiences] fold-callout[variant="alert"]')
        ?.textContent,
    ).toContain('Refusé par le serveur.');
    expect(cellText(fixture, 'scheduled_delivery:particular_online')).toContain('ouvert');
  });

  it('⑧ se pose par la route du comptoir, avec le suivi lu, puis la case du comptoir le dit', async () => {
    const f = fakes();
    const fixture = await mount(f);
    expect(cellText(fixture, 'today_shelf:pro_counter')).not.toContain('⑧');

    host(fixture)
      .querySelector<HTMLInputElement>('[data-immediate-without-stock="centre"] input')
      ?.click();
    await settle(fixture);

    expect(f.counter.writes).toEqual([
      { siteId: 'centre', payload: { stockTracking: true, immediateWithoutStock: true } },
    ]);
    expect(cellText(fixture, 'today_shelf:pro_counter')).toContain('⑧');
  });

  it('⑧ en ligne se pose seul, sans toucher à celui de l’équipe', async () => {
    const f = fakes();
    const fixture = await mount(f);

    host(fixture)
      .querySelector<HTMLInputElement>('[data-public-online-without-stock="centre"] input')
      ?.click();
    await settle(fixture);

    expect(f.counter.writes).toEqual([
      {
        siteId: 'centre',
        payload: {
          stockTracking: true,
          immediateWithoutStock: false,
          publicOnlineWithoutStock: true,
        },
      },
    ]);
    expect(cellText(fixture, 'today_shelf:pro_counter')).not.toContain('⑧');
  });

  it('⑤ reste en lecture, avec un lien vers la page du site', async () => {
    const fixture = await mount(fakes());
    const points = host(fixture).querySelector('[data-ordering-points]');

    expect(points?.querySelector('[data-pickup-b2c="atelier"]')?.textContent).toContain('fermé');
    expect(points?.querySelector('a[href="/reglages/sites/atelier"]')).not.toBeNull();
    expect(points?.querySelector('[data-pickup-b2c] input')).toBeNull();
  });

  it('le jour même relu après un enregistrement recalcule la grille', async () => {
    const f = fakes();
    const fixture = await mount(f);
    expect(cellText(fixture, 'today_made:particular_online')).toContain('sous condition');

    host(fixture).querySelector<HTMLInputElement>('[data-same-day-public] input')?.click();
    fixture.detectChanges();
    host(fixture).querySelector<HTMLButtonElement>('[data-same-day-circuit-save]')?.click();
    await settle(fixture);

    expect(f.sameDay.writes).toEqual([{ sameDayPublicAllowed: false }]);
    expect(cellText(fixture, 'today_made:particular_online')).toContain('fermé');
  });
});

describe('OrderingGridPage — voir pour un client', () => {
  const WITH_COMPANIES: readonly StaffPermission[] = [...EVERYTHING, 'b2b_companies:read'];

  const clientCard = (fixture: ComponentFixture<OrderingGridPage>): OrderingClientCard => {
    const found = fixture.debugElement.query((node) => node.name === 'app-ordering-client-card');
    if (found === null) {
      throw new Error('Pas de « Voir pour un client ».');
    }
    return found.componentInstance as OrderingClientCard;
  };

  const MARIE = {
    id: 'u_marie',
    firstName: 'Marie',
    lastName: 'D.',
    maskedEmail: '',
    maskedPhone: '',
    connectable: true,
    noShowCount: 0,
  };

  it('sans b2b_companies:read, pas de champ', async () => {
    const fixture = await mount(fakes());
    expect(host(fixture).querySelector('app-ordering-client-card')).toBeNull();
  });

  it('le choix applique les écarts : les colonnes de l’autre famille se vident', async () => {
    const f = fakes();
    // Boutique fermée aux particuliers : la grille de principe le dit fermé.
    f.opening.current = { ...OPENING, ordersOpenToB2c: false };
    const fixture = await mount(f, WITH_COMPANIES);
    expect(cellText(fixture, 'scheduled_pickup:particular_online')).toContain('fermé');
    expect(cellText(fixture, 'scheduled_pickup:pro_online')).toContain('ouvert');

    await clientCard(fixture)['pickParticular'](MARIE);
    await settle(fixture);

    expect(cellText(fixture, 'scheduled_pickup:pro_online')).toBe('—');
    expect(cellText(fixture, 'scheduled_pickup:particular_online')).toContain('③');
    expect(host(fixture).querySelector('[data-why]')?.textContent).toContain(
      'pour ce client : une exemption le couvre (③)',
    );
    expect(host(fixture).querySelector('[data-ordering-grid]')?.textContent).toContain(
      'pour Marie D.',
    );
  });

  it('l’effacer rend la grille de principe', async () => {
    const f = fakes();
    f.opening.current = { ...OPENING, ordersOpenToB2c: false };
    const fixture = await mount(f, WITH_COMPANIES);
    await clientCard(fixture)['pickParticular'](MARIE);
    await settle(fixture);

    host(fixture).querySelector<HTMLButtonElement>('[data-clear-client]')?.click();
    await settle(fixture);

    expect(cellText(fixture, 'scheduled_pickup:pro_online')).toContain('ouvert');
    expect(cellText(fixture, 'scheduled_pickup:particular_online')).toContain('fermé');
  });

  it('🔴 une lecture en échec dit « non lu » et garde la grille de principe', async () => {
    const f = fakes();
    f.client.current = new Error('réseau');
    const fixture = await mount(f, WITH_COMPANIES);

    await clientCard(fixture)['pickParticular'](MARIE);
    await settle(fixture);

    expect(host(fixture).querySelector('[data-client-unread]')).not.toBeNull();
    expect(cellText(fixture, 'scheduled_pickup:pro_online')).toContain('ouvert');
  });
});
