import { HttpErrorResponse } from '@angular/common/http';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import {
  DEFAULT_DELIVERY_AVAILABILITY,
  NO_PICKUP_DISCOUNTS,
  ORDER_TOTAL_CHANGED,
  type AdminOrderEstimatePayload,
  type AdminPlacedOrderResponse,
  type AdminPlaceOrderPayload,
  type CatalogItemView,
  type DeliveryZoneView,
  type OrderDraftView,
  type PickupAddressView,
} from '@lfd/contracts';
import type { AdminOrderEstimateView, StaffPermission } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { of, throwError, type Observable } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { DeliveryZonesService } from '../../../b2b/reglages/delivery-zones.service';
import { PickupAddressesService } from '../../../b2b/reglages/pickup-addresses.service';
import { AdminCompaniesService } from '../../../comptes-clients/admin-companies.service';
import { CounterDeliveryNoteService } from '../../../comptoir/counter-delivery-note.service';
import { ResupplyReceiptsService } from '../../../comptoir/reassort-boutique-page/resupply-receipts.service';
import { HandoverQueueService } from '../../../handover-shop/handover-queue.service';
import { NotifyService } from '../../../notify.service';
import { AdminCatalogService } from '../../catalog.service';
import { OrderCutoffWaiversService } from '../../order-cutoff-waivers.service';
import { OrderDraftsService } from '../../order-drafts.service';
import { CommercialOrderEntrySource, CounterOrderEntrySource } from '../../order-entry-sources';
import { AdminOrdersService } from '../../orders.service';
import { tomorrowIso } from '../draft.store';
import { isoDayOf } from '../immediate-pickup';
import { LateOrder } from '../late-order/late-order';
import { NouvelleCommandePage } from '../nouvelle-commande-page';
import type { OrderEntryCustomer } from '../order-entry-customer';

/**
 * **Ce que la saisie d'un pro envoie**, au devis puis à la passation, saisie par
 * saisie : le corps entier, comparé à l'identique. C'est le garde-fou de la
 * réunion des deux saisies (`une-seule-saisie.md`) : un corps
 * qui change ici change ce que le client paie.
 */

const COMPANY = 'cmp_1';
const POINT = 'pt_1';

const PICKUP: PickupAddressView = {
  id: POINT,
  label: 'Labo',
  ligne1: '1 rue',
  ligne2: '',
  codePostal: '73150',
  ville: 'Val',
  pays: 'France',
  discounts: NO_PICKUP_DISCOUNTS,
  pickupAudiences: { b2b: true, b2c: true },
  opening: { publicOpening: { start: '08:00', end: '18:00' }, proPickup: null },
};

const BISTROT: OrderEntryCustomer = {
  displayName: 'Le Bistrot',
  status: 'active',
  settlesOnAccount: true,
  payerIsPublic: false,
  payerIsInHouse: false,
  addresses: [],
  buyers: [
    {
      userId: 'u_1',
      firstName: 'Léa',
      lastName: 'Martin',
      email: 'lea@exemple.fr',
      role: 'owner',
    },
  ],
  preferredPickupId: null,
};

const CROISSANT: CatalogItemView = {
  sku: 'VIE-001',
  name: 'Croissant',
  unitPriceMillicents: 100_000,
  vatRate: 5.5,
  family: null,
  category: null,
};

function estimateOf(totalCents: number): AdminOrderEstimateView {
  return {
    amounts: {
      vatMethod: 'line_ht',
      lines: [],
      subtotalCents: totalCents,
      discountCents: 0,
      discountTtcCents: null,
      discounts: [],
      deliveryFeeCents: 0,
      deliveryFeeTtcCents: null,
      lateFeeCents: 0,
      lateFeeVatRatePercent: null,
      vatCents: 0,
      vatShares: [],
      pretaxCents: totalCents,
      totalCents,
    },
    cutoff: null,
    refusal: null,
    warnings: [],
  };
}

const GRACE: AdminOrderEstimateView = {
  amounts: null,
  cutoff: null,
  refusal: { code: 'orders.cutoff.grace', message: 'Heure limite passée.' },
  warnings: [],
};

/** Ce que toute commande programmée au point porte, avant ses écarts. */
const SCHEDULED = {
  companyId: COMPANY,
  buyerUserId: 'u_1',
  settlement: 'account',
  fulfillmentMethod: 'pickup',
  deliveryAddress: null,
  deliveryAddressId: null,
  pickupAddressId: POINT,
  requestedWindow: { start: '08:00', end: '09:00' },
  note: '',
  lines: [{ sku: 'VIE-001', quantity: 2 }],
};

interface Scene {
  readonly customer?: Partial<OrderEntryCustomer>;
  readonly granted?: readonly StaffPermission[];
  readonly point?: string;
  readonly draft?: OrderDraftView | null;
  readonly zones?: readonly DeliveryZoneView[];
}

const RIGHTS: readonly StaffPermission[] = [
  'b2b_order_waivers:write',
  'b2b_companies:read',
  'b2b_counter:read',
  'b2b_place_order:write',
];

function mount(scene: Scene = {}) {
  const granted = scene.granted ?? RIGHTS;
  const estimate = vi.fn<(body: AdminOrderEstimatePayload) => Observable<AdminOrderEstimateView>>(
    () => of(estimateOf(200)),
  );
  const place = vi.fn<
    (body: AdminPlaceOrderPayload, key: string) => Promise<AdminPlacedOrderResponse>
  >((body) =>
    Promise.resolve({
      id: 'o1',
      orderNumber: 'ORD-1',
      settlement: body.settlement,
      totalCents: body.expectedTotalCents,
    }),
  );
  const discard = vi.fn(() => Promise.resolve());
  const confirmManually = vi.fn(() => Promise.resolve());
  const grant = vi.fn(() => Promise.resolve());
  const source = {
    customer: () => Promise.resolve({ ...BISTROT, ...scene.customer }),
    deliveryAvailability: () => Promise.resolve(DEFAULT_DELIVERY_AVAILABILITY),
    externalOrderNumberAccepted: () => Promise.resolve(false),
    keepsAddresses: false,
  };
  const shelf = {
    stock: [{ sku: 'VIE-001', remaining: 10 }],
    immediateWithoutStock: true,
  };
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => granted.includes(p) } },
      { provide: CommercialOrderEntrySource, useValue: source },
      { provide: CounterOrderEntrySource, useValue: source },
      {
        provide: AdminOrdersService,
        useValue: {
          list: () => Promise.resolve({ rows: [], nextCursor: null }),
          estimate,
          place,
          shelfStock: () => Promise.resolve({ ...shelf, stock: [] }),
          shelfDeliverySource: () => Promise.resolve({ point: null }),
          budgetCommitmentRequirements: () =>
            Promise.resolve({
              payerCompanyId: COMPANY,
              publicPayer: true,
              commitmentRequired: false,
              serviceCodeRequired: false,
              timing: 'at_order',
              defaultServiceCode: 'SRV-1',
              currentCommitment: null,
            }),
        },
      },
      {
        provide: AdminCatalogService,
        useValue: {
          list: () => Promise.resolve([CROISSANT]),
          habitsOf: () => Promise.resolve([]),
          shelfPricesOf: () => Promise.resolve({ audience: 'pro', items: [] }),
        },
      },
      { provide: PickupAddressesService, useValue: { listFor: () => Promise.resolve([PICKUP]) } },
      {
        provide: DeliveryZonesService,
        useValue: { listFor: () => Promise.resolve(scene.zones ?? []) },
      },
      {
        provide: OrderDraftsService,
        useValue: { find: () => Promise.resolve(scene.draft ?? null), discard },
      },
      {
        provide: ResupplyReceiptsService,
        useValue: { read: () => Promise.resolve({ ...shelf, stock: [] }) },
      },
      { provide: AdminCompaniesService, useValue: {} },
      { provide: OrderCutoffWaiversService, useValue: { grant } },
      {
        provide: NotifyService,
        useValue: { success: vi.fn(), info: vi.fn(), error: vi.fn(), refused: vi.fn() },
      },
      { provide: FoldPanelHostService, useValue: {} },
      { provide: HandoverQueueService, useValue: { confirmManually } },
      {
        provide: CounterDeliveryNoteService,
        useValue: { openCarrier: () => Promise.resolve() },
      },
    ],
  });
  vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(NouvelleCommandePage);
  fixture.componentRef.setInput('id', COMPANY);
  if (scene.point !== undefined) {
    fixture.componentRef.setInput('point', scene.point);
  }
  return { fixture, estimate, place, discard, confirmManually, grant };
}

/** Laisse la page se charger, puis le devis répondre (400 ms d'accalmie, en vrai temps). */
async function quoted(fixture: ComponentFixture<NouvelleCommandePage>): Promise<void> {
  await fixture.whenStable();
  fixture.detectChanges();
  TestBed.tick();
  await new Promise((resolve) => setTimeout(resolve, 500));
  await fixture.whenStable();
  fixture.detectChanges();
}

async function filled(scene: Scene = {}) {
  const mounted = mount(scene);
  await mounted.fixture.whenStable();
  mounted.fixture.detectChanges();
  const page = mounted.fixture.componentInstance;
  page['cart'].add({ sku: 'VIE-001', name: 'Croissant', unitPriceMillicents: 100_000 }, 2);
  return { ...mounted, page };
}

/** Valide la saisie à l'écran, comme le panier la rend. */
async function submit(page: NouvelleCommandePage): Promise<void> {
  if (page['order'].composed() === null) {
    throw new Error('la saisie ne compose pas de commande');
  }
  await page['onPlace']();
}

function totalChanged(): HttpErrorResponse {
  return new HttpErrorResponse({
    status: 409,
    error: { code: ORDER_TOTAL_CHANGED, message: 'Le total a changé.' },
  });
}

beforeEach(() => {
  // Dix heures : le point est ouvert, et un retrait immédiat a son créneau.
  vi.useFakeTimers({ toFake: ['Date'] });
  const now = new Date();
  now.setHours(10, 15, 0, 0);
  vi.setSystemTime(now);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('NouvelleCommandePage — le corps du devis et de la passation', () => {
  const cases: readonly {
    readonly name: string;
    readonly scene?: Scene;
    readonly enter?: (page: NouvelleCommandePage) => void;
    readonly body: () => Readonly<Record<string, unknown>>;
    /** Ce qui ne part qu'avec la passation. */
    readonly placedOnly?: Readonly<Record<string, unknown>>;
  }[] = [
    { name: 'au compte', body: () => SCHEDULED },
    {
      name: 'par lien, sans crédit',
      scene: { customer: { settlesOnAccount: false } },
      body: () => ({ ...SCHEDULED, settlement: 'link' }),
    },
    {
      name: 'offerte',
      scene: { granted: [...RIGHTS, 'b2b_offer_order:write'] },
      enter: (page) => {
        page['draft'].chooseSettlement('offered');
        page['draft'].offerNature.set('tasting');
        page['draft'].offerNote.set(' Salon ');
      },
      body: () => ({
        ...SCHEDULED,
        settlement: 'offered',
        offer: { nature: 'tasting', note: 'Salon', notifyCustomer: false },
      }),
    },
    {
      name: 'livrée, livraison offerte',
      scene: {
        granted: [...RIGHTS, 'b2b_offer_order:write'],
        zones: [
          { id: 'z', label: 'Val', postalPrefixes: ['73'], fee: { mode: 'amount', cents: 2000 } },
        ],
      },
      enter: (page) => {
        page['draft'].method.set('delivery');
        page['draft'].patchAddress({ ligne1: '1 rue', codePostal: '73150', ville: 'Val' });
        page['draft'].window.set({ start: null, end: '10:00' });
        page['draft'].offerDelivery.set(true);
      },
      body: () => ({
        ...SCHEDULED,
        fulfillmentMethod: 'delivery',
        pickupAddressId: null,
        deliveryAddress: {
          label: '',
          ligne1: '1 rue',
          ligne2: '',
          codePostal: '73150',
          ville: 'Val',
          pays: 'France',
        },
        requestedWindow: { start: null, end: '10:00' },
        offerDelivery: true,
      }),
    },
    {
      name: 'au comptoir',
      scene: { point: POINT },
      body: () => ({ ...SCHEDULED, entryOrigin: 'counter' }),
    },
    {
      name: 'un organisme public',
      scene: { customer: { payerIsPublic: true, settlesOnAccount: false } },
      body: () => SCHEDULED,
      placedOnly: { budgetCommitment: { number: '', serviceCode: 'SRV-1' } },
    },
    {
      name: 'un de nos restaurants',
      scene: { customer: { payerIsInHouse: true, settlesOnAccount: false } },
      body: () => SCHEDULED,
    },
    {
      name: 'sur stock, par le commercial',
      enter: (page) => {
        page['draft'].entry.set('shelf');
        page['draft'].requestedDate.set(isoDayOf(new Date()));
        page['draft'].window.set({ start: '11:00', end: '12:00' });
      },
      body: () => ({
        ...SCHEDULED,
        requestedWindow: { start: '11:00', end: '12:00' },
        requestedDeliveryDate: isoDayOf(new Date()),
        supply: 'shelf',
      }),
    },
    {
      name: 'facturée à part',
      enter: (page) => page['draft'].separateInvoice.set(true),
      body: () => SCHEDULED,
      placedOnly: { separateInvoice: true },
    },
  ];

  for (const { name, scene, enter, body, placedOnly } of cases) {
    it(name, async () => {
      const { fixture, page, estimate, place } = await filled(scene);
      enter?.(page);
      await quoted(fixture);
      const expected = { requestedDeliveryDate: tomorrowIso(), ...body() };
      expect(estimate).toHaveBeenLastCalledWith(expected);

      await submit(page);
      expect(place).toHaveBeenCalledExactlyOnceWith(
        { ...expected, ...placedOnly, expectedTotalCents: 200 },
        expect.any(String),
      );
    });
  }

  it('retrait immédiat : sur stock, au comptoir, puis remise', async () => {
    const { fixture, page, place, confirmManually } = await filled({
      point: POINT,
      granted: [...RIGHTS, 'handover_counter:write'],
    });
    page['draft'].entry.set('immediate');
    page['draft'].pickupId.set(POINT);
    page['draft'].requestedDate.set(isoDayOf(new Date()));
    page['draft'].window.set({ start: '10:00', end: '11:00' });
    await quoted(fixture);

    await submit(page);

    expect(place).toHaveBeenCalledExactlyOnceWith(
      {
        ...SCHEDULED,
        requestedDeliveryDate: isoDayOf(new Date()),
        requestedWindow: { start: '10:00', end: '11:00' },
        supply: 'shelf',
        entryShortcut: 'immediate_pickup',
        entryOrigin: 'counter',
        expectedTotalCents: 200,
      },
      expect.any(String),
    );
    expect(confirmManually).toHaveBeenCalledExactlyOnceWith('ORD-1');
  });
});

describe('NouvelleCommandePage — le total vu', () => {
  it('total changé : dit l’écart, puis repasse au nouveau total sous la même clé', async () => {
    const { fixture, page, estimate, place } = await filled();
    await quoted(fixture);
    place.mockRejectedValueOnce(totalChanged());
    estimate.mockReturnValue(of(estimateOf(250)));

    await submit(page);
    fixture.detectChanges();

    const change = page['placing'].totalChange();
    expect(change).toContain('2,00');
    expect(change).toContain('2,50');
    await page['onPlace']();

    expect(place.mock.calls.map(([body]) => body.expectedTotalCents)).toEqual([200, 250]);
    expect(place.mock.calls[1]?.[1]).toBe(place.mock.calls[0]?.[1]);
  });

  /** Régression : le nouveau devis illisible, l'ancien total restait et se faisait refuser encore. */
  it('total changé, nouveau devis illisible : l’échec se dit, l’ancien total ne repart pas', async () => {
    const { fixture, page, estimate, place } = await filled();
    await quoted(fixture);
    place.mockRejectedValueOnce(totalChanged());
    estimate.mockReturnValue(throwError(() => new Error('réseau')));
    await submit(page);
    fixture.detectChanges();

    expect(page['placing'].totalChange()).toBeNull();
    const el = fixture.nativeElement as HTMLElement;
    await submit(page);
    expect(place).toHaveBeenCalledTimes(1);

    estimate.mockReturnValue(of(estimateOf(250)));
    el.querySelector<HTMLButtonElement>('[data-retry-estimate]')?.click();
    await fixture.whenStable();
    expect(page['estimate']()?.amounts?.totalCents).toBe(250);
    expect(page['estimateReady']()).toBe(true);
  });

  it('sans devis à jour, rien ne part', async () => {
    const { fixture, page, place } = await filled();
    await quoted(fixture);
    page['cart'].setQuantity('VIE-001', 3);

    await submit(page);

    expect(place).not.toHaveBeenCalled();
  });
});

describe('NouvelleCommandePage — les refus de la passation', () => {
  const refusal = (code: string) =>
    new HttpErrorResponse({ status: 409, error: { code, message: 'Refus du serveur.' } });

  it('l’heure limite passée entre-temps ouvre la dérogation, sans autre message', async () => {
    const { fixture, page, place } = await filled();
    await quoted(fixture);
    place.mockRejectedValueOnce(refusal('orders.cutoff.grace'));

    await submit(page);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-late-order]')).not.toBeNull();
    expect(host.querySelector('[data-place-error]')).toBeNull();
  });

  it('tout autre refus se dit à l’écran, dans les mots du serveur, et la saisie reste', async () => {
    const { fixture, page, place } = await filled();
    await quoted(fixture);
    place.mockRejectedValueOnce(refusal('orders.line.below_minimum'));

    await submit(page);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-place-error]')?.textContent).toContain('Refus du serveur.');
    expect(page['cart'].isEmpty()).toBe(false);
  });
});

describe('NouvelleCommandePage — la dérogation', () => {
  it('heure limite rattrapable : la dérogation ne passe pas la commande, elle remontre le total', async () => {
    const mounted = mount();
    mounted.estimate.mockReturnValue(of(GRACE));
    await mounted.fixture.whenStable();
    const page = mounted.fixture.componentInstance;
    page['cart'].add({ sku: 'VIE-001', name: 'Croissant', unitPriceMillicents: 100_000 }, 2);
    await quoted(mounted.fixture);

    await submit(page);
    mounted.fixture.detectChanges();
    const host = mounted.fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-late-order]')).not.toBeNull();
    expect(mounted.place).not.toHaveBeenCalled();

    mounted.estimate.mockReturnValue(of(estimateOf(230)));
    const late: LateOrder = mounted.fixture.debugElement.query(
      By.directive(LateOrder),
    ).componentInstance;
    late['reason'].set('Client bloqué en tournée');
    await late['grant']();
    await mounted.fixture.whenStable();

    expect(mounted.grant).toHaveBeenCalledExactlyOnceWith({
      companyId: COMPANY,
      fulfillmentDate: tomorrowIso(),
      reason: 'Client bloqué en tournée',
    });
    expect(mounted.place).not.toHaveBeenCalled();
    expect(page['estimate']()?.amounts?.totalCents).toBe(230);
  });
});

describe('NouvelleCommandePage — le brouillon', () => {
  const SAVED: OrderDraftView = {
    companyId: COMPANY,
    buyerUserId: 'u_1',
    fulfillmentMethod: 'pickup',
    pickupAddressId: POINT,
    deliveryAddress: null,
    requestedDeliveryDate: tomorrowIso(),
    requestedWindow: { start: '09:00', end: '10:00' },
    note: 'Sonner',
    settlement: 'link',
    offerNature: null,
    offerNote: '',
    offerNotifiesCustomer: false,
    offerDelivery: false,
    itemLimitOverrideReason: '',
    lines: [
      { sku: 'VIE-001', quantity: 4 },
      { sku: 'DISPARU', quantity: 1 },
    ],
    estimatedPretaxCents: null,
    savedAt: new Date().toISOString(),
    savedByStaffId: null,
  };

  it('se reprend au catalogue du jour, garde son règlement, et s’efface une fois passé', async () => {
    const { fixture, place, discard } = mount({ draft: SAVED });
    await quoted(fixture);
    const page = fixture.componentInstance;

    await submit(page);

    expect(place).toHaveBeenCalledExactlyOnceWith(
      {
        ...SCHEDULED,
        settlement: 'link',
        note: 'Sonner',
        requestedDeliveryDate: tomorrowIso(),
        requestedWindow: { start: '09:00', end: '10:00' },
        lines: [{ sku: 'VIE-001', quantity: 4 }],
        expectedTotalCents: 200,
      },
      expect.any(String),
    );
    expect(discard).toHaveBeenCalledExactlyOnceWith(COMPANY);
  });
});
