import { InMemoryOfferedOptionGroups } from "../../../../catalog/infrastructure/in-memory-offered-option-groups.js";
import { orderPretaxCents } from "@lfd/money";
import { FixedLineClassifications } from "../../../domain/ports/__tests__/line-classification-doubles.js";
import { OrderTotalChangedError } from "../../../domain/errors/order-total-changed.error.js";
import {
  addDays,
  DEFAULT_DELIVERY_AVAILABILITY,
  type DeliveryAvailabilityView,
  type DeliveryZoneView,
  type PickupAddressView,
  type PlaceShopOrderPayload,
  type PublicOrderOpeningView,
} from "@lfd/contracts";

import { ownPayers } from "./payer-doubles.js";
import { intakeAt } from "./intake-doubles.js";
import { OrdersClosedForAudienceError } from "../../../domain/errors/orders-closed-for-audience.error.js";
import { ServiceDayBeforeFirstOrderableDayError } from "../../../domain/errors/service-day-before-first-orderable-day.error.js";
import { SalesTermsOutdatedError } from "../../../domain/errors/sales-terms-outdated.error.js";
import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { InvalidEmailError } from "../../../../account/domain/errors/account-errors.js";
import { CanonicalPriceHistoryReader } from "../../../../catalog/domain/ports/canonical-price-history.reader.js";
import { UnknownSkuError } from "../../../../catalog/domain/errors/unknown-sku.error.js";
import { InMemoryProductCatalog } from "../../../../catalog/infrastructure/in-memory-product-catalog.js";
import { type UnsealedCatalogItem } from "../../../../catalog/domain/ports/product-catalog.reader.js";
import { DeliveryAvailabilityReader } from "../../../../delivery-availability/domain/ports/delivery-availability.reader.js";
import { zoneFees } from "../../../../delivery-zones/application/__tests__/delivery-zone-fee.doubles.js";
import type { DeliveryZoneFeeReader } from "../../../domain/ports/delivery-zone-fee.reader.js";
import {
  type AttachedCardPayment,
  type CardPaymentCancellation,
  type CardPaymentLabel,
  type CardPaymentPreparation,
  CardPayments,
  type CardProviderSettlement,
  type PreparedCardPayment,
  type RetrievedCardPayment,
} from "../../../../../payment/channels/requests/index.js";
import { PickupAddressRepository } from "../../../../pickup-addresses/domain/pickup-address.repository.js";
import { PreferredPickupReader } from "../../../domain/ports/preferred-pickup.reader.js";
import { Pricer } from "../../../../pricing/application/pricer.js";
import { PricingMaterialsLoader } from "../../../../pricing/application/pricing-materials.loader.js";
import { CompanyMercurialeReader } from "../../../../pricing/domain/ports/company-mercuriale.reader.js";
import { CustomerVolumeReader } from "../../../../pricing/domain/ports/customer-volume.reader.js";
import { PriceFloorReader } from "../../../../pricing/domain/ports/price-floor.reader.js";
import { PriceRuleReader } from "../../../../pricing/domain/ports/price-rule.reader.js";
import { SkuVolumeReader } from "../../../../pricing/domain/ports/sku-volume.reader.js";
import { VolumeCommitmentReader } from "../../../../pricing/domain/ports/volume-commitment.reader.js";
import { VolumeLadderReader } from "../../../../pricing/domain/ports/volume-ladder.reader.js";
import type { OrderToPlace } from "../../../domain/entities/order.js";
import {
  DeliveryClosedForAudienceError,
  IdempotencyKeyReusedError,
  OrderAlreadyInFlightError,
} from "../../../domain/errors/order-errors.js";
import { OrderPlacedEvent } from "../../../domain/events/order-placed.event.js";
import {
  CompanyStatusReader,
  type OrderCompanyStatus,
} from "../../../domain/ports/company-status.reader.js";
import {
  DeliveryDefaultsReader,
  NO_DELIVERY_DEFAULTS,
  type DeliveryDefaults,
} from "../../../domain/ports/delivery-defaults.reader.js";
import {
  GuestBuyerRegistrar,
  type GuestBuyer,
} from "../../../domain/ports/guest-buyer.registrar.js";
import { OrderCutoffsInForce } from "../../../../order-cutoffs/domain/order-cutoffs-in-force.js";
import { deadlineOf } from "../../services/__tests__/order-deadline-of.js";
import { FixedDeliveryVat } from "./fixed-delivery-vat.js";
import { FixedSalesTerms } from "./fixed-sales-terms.js";
import { OrderPlanGate } from "../../services/order-plan-gate.service.js";
import { ProductionPlanClosedError } from "../../../domain/errors/production-plan-closed.error.js";
import {
  FixedSiteDays,
  shelfCircuitOf,
  siteDay,
} from "../../services/__tests__/shelf-circuit-doubles.js";
import type { ShelfCircuit } from "../../services/shelf-circuit.service.js";
import { ShelfStockShortError } from "../../../domain/errors/shelf-circuit-errors.js";
import {
  FixedClosedPlans,
  FixedSameDay,
  gateOf,
  openPlanGate,
  RecordingAdmissionDesk,
} from "./plan-doubles.js";
import {
  LoyaltyEarningPreview,
  type LoyaltyEarningBasis,
} from "../../../domain/ports/loyalty-earning-preview.js";
import { WelcomeBonusPreview } from "../../../domain/ports/welcome-bonus-preview.js";
import { OrderReader } from "../../../domain/ports/order.reader.js";
import { OrderRepository } from "../../../domain/ports/order.repository.js";
import {
  ShopOrderIdempotencyStore,
  type IdempotencyClaim,
} from "../../../domain/ports/shop-order-idempotency.store.js";
import { CartAdjustments } from "../../services/cart-adjustments.service.js";
import { CustomerAudiences } from "../../services/customer-audiences.service.js";
import { OrderDrafting } from "../../services/order-drafting.service.js";
import { OrderOperations } from "../../services/order-operations.service.js";
import { noSaleOperations } from "../../../../catalog/application/__tests__/sale-operations-doubles.js";
import { OrderLinePricing } from "../../services/order-line-pricing.service.js";
import { PlaceShopOrderCommand } from "../place-shop-order.command.js";
import { SeeingPlaceShopOrderHandler, UNSEEN_TOTAL_CENTS } from "./seeing-total-handlers.js";
import { noOrderMarketing } from "../../services/__tests__/order-marketing-doubles.js";
import { PAINS } from "../../../../catalog/domain/__tests__/families.fixture.js";
import { ownPricingParties } from "../../../../pricing/application/__tests__/pricing-parties.doubles.js";
import { CommerceOrderPlacedFact } from "../../../../../delivery/channels/commerce/index.js";
import { RecordingDurable } from "./durable-doubles.js";
import { CustomerCancellationDeadline } from "../../../cancellation/application/services/customer-cancellation-deadline.js";
import { FixedCancellationSettings } from "../../../cancellation/application/commands/__tests__/customer-cancellation-doubles.js";
import type { CustomerCancellationSettingsView } from "@lfd/contracts";
import {
  FixedStopwatch,
  RecordingTimings,
} from "../../../../../platform/metrics/__tests__/metrics-doubles.js";
import { CatalogViewers } from "../../../../catalog/application/catalog-viewers.service.js";
import { InMemoryServedCompanies } from "../../../../catalog/infrastructure/in-memory-served-companies.js";
import { noLinePromotionSupply } from "../../../../promotions/application/__tests__/promotion-supply.doubles.js";
import {
  pointDiscountPromotions,
  deliveryFeePromotions,
} from "../../services/__tests__/basket-promotions.doubles.js";
import { UnboundedNegotiatedScope } from "../../services/__tests__/negotiated-scope.doubles.js";
import { FixedZoneWindows } from "../../services/__tests__/zone-windows.doubles.js";
import type { CatalogPricing } from "../../../../catalog/domain/catalog-pricing.js";

/**
 * **La commande sans compte**, éprouvée là où elle décide — plan
 * `documentation/commandes/passation/architecture-commande-sans-compte.md`, lot C.
 *
 * Ce que ces cas mesurent est ce qui DISTINGUE ce chemin de la passation
 * connectée : l'inscription du porteur, la carte sans alternative, la clientèle
 * figée, et surtout le rejeu qui ne rend aucun secret de paiement. La
 * composition du panier elle-même est celle de la caisse — elle a ses suites, et
 * les redoubler ici mesurerait deux fois la même chose.
 *
 * Le service de composition est le **vrai**, monté sur des doubles : c'est lui
 * qui ré-résout les prix et déduit la zone, et le doubler ferait éprouver le
 * handler contre une fiction.
 */

/** L'instant où les prix sont résolus — jamais le mur, jamais une fenêtre glissante. */
const PRICED_AT = new Date("2026-01-15T09:00:00.000Z");

const CATALOG: readonly UnsealedCatalogItem[] = [
  {
    family: PAINS,
    allergens: null,
    orderTimeLimit: null,
    sku: "VIE-001",
    name: "Croissant",
    unitPriceMillicents: 200_000,
    vatRate: 0,
  },
];

const catalog = new InMemoryProductCatalog(CATALOG);

/** Aucune question datée posée : la porte refuse plutôt que de servir un tarif d'aujourd'hui. */
const noPriceHistory = new (class extends CanonicalPriceHistoryReader {
  pricingAt(): Promise<ReadonlyMap<string, CatalogPricing>> {
    return Promise.resolve(new Map());
  }
  startsAt(): Promise<Date | null> {
    return Promise.resolve(null);
  }
})();

const noMercuriales: CompanyMercurialeReader = {
  liveFor: () => Promise.resolve(null),
  liveAsOf: () => Promise.resolve(null),
  listFor: () => Promise.resolve([]),
  liveEverywhere: () => Promise.resolve([]),
};

const noPriceRules: PriceRuleReader = {
  listArchived: () => Promise.resolve([]),
  inScopes: () => Promise.resolve([]),
  inScopesAt: () => Promise.resolve([]),
  candidatesFor: () => Promise.resolve([]),
  listAll: () => Promise.resolve([]),
};

const noPriceFloors: PriceFloorReader = {
  inScopes: () => Promise.resolve([]),
  inScopesAt: () => Promise.resolve([]),
  candidatesFor: () => Promise.resolve([]),
  listAll: () => Promise.resolve([]),
};

const noSkuVolumes: SkuVolumeReader = { volumesFor: () => Promise.resolve(new Map()) };

const noVolumeLadders: VolumeLadderReader = {
  inScopes: () => Promise.resolve([]),
  inScopesAt: () => Promise.resolve([]),
  candidatesFor: () => Promise.resolve([]),
  listAll: () => Promise.resolve([]),
};

const noCommitments: VolumeCommitmentReader = {
  liveFor: () => Promise.resolve([]),
  liveAsOf: () => Promise.resolve([]),
};

const noCustomerVolumes: CustomerVolumeReader = {
  volumesFor: () => Promise.resolve(new Map<string, number>()),
  committedVolumesFor: () => Promise.resolve(new Map<string, number>()),
};

const noDeliveryDefaults: DeliveryDefaultsReader = {
  of: (): Promise<DeliveryDefaults> => Promise.resolve(NO_DELIVERY_DEFAULTS),
};

const noOrderCutoffs: OrderCutoffsInForce = { list: () => Promise.resolve([]) };

const deliveryAvailability = (
  view: DeliveryAvailabilityView = DEFAULT_DELIVERY_AVAILABILITY,
): DeliveryAvailabilityReader => ({ current: () => Promise.resolve(view) });

/** Sans société, la clientèle tarifée est B2C — et ce lecteur n'est jamais appelé. */
const noCompanies: CompanyStatusReader = {
  companyStatusOf: (): Promise<OrderCompanyStatus | null> => Promise.resolve(null),
};

const LABO_POINT: PickupAddressView = {
  id: "pickup_1",
  label: "Labo",
  ligne1: "5 rue du Four",
  ligne2: "",
  codePostal: "75002",
  ville: "Paris",
  pays: "France",
  discounts: { b2b: null, b2c: null },
  opening: { publicOpening: null, proPickup: null },
};

/** Aucune société n'a de point préféré : un retrait sans choix prend le seul point. */
const noPreferredPickup: PreferredPickupReader = {
  preferredPickupOf: () => Promise.resolve(null),
};

function pickups(resolved: PickupAddressView | null = LABO_POINT): PickupAddressRepository {
  return {
    list: () => Promise.resolve(resolved === null ? [] : [resolved]),
    resolve: () => Promise.resolve(resolved),
  };
}

function zones(found: DeliveryZoneView | null = null): DeliveryZoneFeeReader {
  return zoneFees(found === null ? [] : [found]);
}

/** La composition réelle, montée sur les doubles ci-dessus. */
function drafting(
  delivery: DeliveryAvailabilityView = DEFAULT_DELIVERY_AVAILABILITY,
  plans: OrderPlanGate = openPlanGate(),
  salesTerms: FixedSalesTerms = new FixedSalesTerms(),
  shelf: ShelfCircuit = shelfCircuitOf(plans),
): OrderDrafting {
  return new OrderDrafting(
    new OrderLinePricing(
      catalog,
      new Pricer(
        new PricingMaterialsLoader(
          noPriceRules,
          noMercuriales,
          noPriceFloors,
          noSkuVolumes,
          noVolumeLadders,
          noCommitments,
          noCustomerVolumes,
          noLinePromotionSupply(),
        ),
        new FixedClock(PRICED_AT),
        noPriceHistory,
        ownPricingParties(),
        new RecordingTimings(),
        new FixedStopwatch(),
      ),
      new CatalogViewers(new InMemoryServedCompanies()),
      new UnboundedNegotiatedScope(),
      new InMemoryOfferedOptionGroups(),
    ),
    new CartAdjustments(
      pickups(),
      zones(),
      deliveryAvailability(delivery),
      noPreferredPickup,
      pointDiscountPromotions(pickups()),
      deliveryFeePromotions(),
    ),
    noDeliveryDefaults,
    deadlineOf({
      cutoffs: noOrderCutoffs,
      catalog: catalog,
    }),
    new FixedClock(PRICED_AT),
    new CustomerAudiences(noCompanies),
    new OrderOperations(noSaleOperations(PRICED_AT)),
    ownPayers(),
    new FixedDeliveryVat(),
    plans,
    salesTerms,
    new FixedLineClassifications(),
    shelf,
    new FixedZoneWindows(),
  );
}

/** Le registre doublé : il note ce qu'on lui demande, et rend ce qu'on lui dit. */
class FakeKeys extends ShopOrderIdempotencyStore {
  readonly claimed: { key: string; fingerprint: string }[] = [];
  readonly released: string[] = [];
  readonly resolved: { key: string; orderId: string }[] = [];

  constructor(private readonly verdict: IdempotencyClaim = { kind: "claimed" }) {
    super();
  }

  claim(key: string, fingerprint: string): Promise<IdempotencyClaim> {
    this.claimed.push({ key, fingerprint });
    return Promise.resolve(this.verdict);
  }

  release(key: string): Promise<void> {
    this.released.push(key);
    return Promise.resolve();
  }

  resolve(key: string, orderId: string): Promise<void> {
    this.resolved.push({ key, orderId });
    return Promise.resolve();
  }
}

/** L'annuaire doublé : il capture l'invité inscrit et rend son identifiant. */
class FakeRegistrar extends GuestBuyerRegistrar {
  readonly registered: GuestBuyer[] = [];

  register(buyer: GuestBuyer): Promise<string> {
    this.registered.push(buyer);
    return Promise.resolve("user_guest");
  }
}

/** Ce que la passation demande au bloc `card-payment` en préparant une carte. */
interface CardPreparationRequest {
  readonly subjectType: string;
  readonly amountCents: number;
  readonly tag: string;
}

/** Ce que les doubles de paiement ont vu passer. */
interface PaymentCalls {
  intent: CardPreparationRequest | null;
  /** Le libellé de la dernière intention préparée. */
  label?: CardPaymentLabel;
  retrieved: number;
  /** Les intentions rendues après coup (lot L4 : refus sous le verrou du stock). */
  cancelled?: string[];
}

/** Le bloc `card-payment` doublé, côté passation (lot P0.c2) : sans réseau. */
class PreparingCardPayments extends CardPayments {
  constructor(private readonly sink: PaymentCalls) {
    super();
  }

  prepare(
    subjectType: string,
    amountCents: number,
    tag: string,
    label: CardPaymentLabel,
  ): Promise<CardPaymentPreparation> {
    this.sink.intent = { subjectType, amountCents, tag };
    this.sink.label = label;
    return Promise.resolve({
      prepared: { account: "lfc-stripe", providerRef: "pi_public", amountCents },
      collection: {
        kind: "embedded",
        provider: "stripe",
        publishableKey: "pk_test_123",
        token: "pi_public_secret",
      },
    });
  }

  attach(_subject: unknown, prepared: PreparedCardPayment): Promise<AttachedCardPayment> {
    return Promise.resolve({ paymentId: "pay_public", providerRef: prepared.providerRef });
  }

  release(prepared: PreparedCardPayment): Promise<void> {
    this.sink.cancelled?.push(prepared.providerRef);
    return Promise.resolve();
  }

  retrieve(paymentId: string): Promise<RetrievedCardPayment> {
    this.sink.retrieved += 1;
    return Promise.resolve({
      paymentId,
      providerRef: "pi_public",
      collection: {
        kind: "embedded",
        provider: "stripe",
        publishableKey: "pk_test_123",
        token: "pi_public_secret",
      },
      state: "awaiting_payment",
    });
  }

  cancel(): Promise<CardPaymentCancellation> {
    return Promise.reject(new Error("non utilisé"));
  }

  adopt(): Promise<string> {
    return Promise.reject(new Error("non utilisé"));
  }

  settleFromProvider(): Promise<CardProviderSettlement> {
    return Promise.reject(new Error("non utilisé"));
  }
}

function payments(sink: PaymentCalls): CardPayments {
  return new PreparingCardPayments(sink);
}

function capturingRepo(sink: { placed: OrderToPlace | null }): OrderRepository {
  return {
    place: (order) => {
      sink.placed = order.toPersistence();
      return Promise.resolve({ id: "order_public_1", orderNumber: "ORD-PUBLIC" });
    },
    // `null` = aucune ligne n'a franchi — cf. `OrderRepository.markPaid`.
    markPaid: () => Promise.resolve(null),
    markPaymentFailed: () => Promise.resolve(null),
    markFulfilled: () => Promise.reject(new Error("non utilisé")),
    markReady: () => Promise.reject(new Error("non utilisé")),
    absorbIntoPlan: () => Promise.reject(new Error("non utilisé")),
    markAbandoned: () => Promise.reject(new Error("non utilisé")),
    failAtClosing: () => Promise.reject(new Error("non utilisé")),
  };
}

/**
 * Le lecteur de commandes, écrit en entier : un doublé partiel casté n'est pas
 * le port, et laisserait la suite jouer un contrat qui n'existe plus.
 *
 * Il ne rend **jamais** de commande : aucun de ces cas ne passe par le rejeu,
 * qui s'éprouve en e2e contre une vraie `OrderView`.
 */
const noReader: OrderReader = {
  listPersonal: () => Promise.resolve([]),
  findById: () => Promise.resolve(null),
  findManyById: () => Promise.reject(new Error("non utilisé")),
  findAuthorByReference: () => Promise.resolve(null),
  findForPacking: () => Promise.reject(new Error("non utilisé")),
  listForProduction: () => Promise.resolve([]),
};

/** La fidélité doublée : elle note l'assiette reçue et rend le nombre qu'on lui dit. */
class FakeEarning extends LoyaltyEarningPreview {
  readonly asked: LoyaltyEarningBasis[] = [];

  constructor(private readonly points: number | null) {
    super();
  }

  pointsToEarn(basis: LoyaltyEarningBasis): Promise<number | null> {
    this.asked.push(basis);
    return Promise.resolve(this.points);
  }
}

/** Le bonus doublé : il rend le nombre qu'on lui dit. */
class FakeWelcome extends WelcomeBonusPreview {
  constructor(private readonly points: number | null) {
    super();
  }

  pointsOnJoining(): Promise<number | null> {
    return Promise.resolve(this.points);
  }
}

const KEY = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";

/**
 * Le TTC du panier par défaut. Donné EXPLICITEMENT là où une suite compte les
 * lectures : un payload « pas vu » ferait deux passages (`seeing-total-handlers.ts`).
 */
const DEFAULT_TOTAL_CENTS = 400;

/** Le créneau que la commande a choisi — obligatoire depuis le 2026-10-14. */
const CHOSEN_WINDOW = { start: "07:00", end: "08:00" };

function payload(over: Partial<PlaceShopOrderPayload> = {}): PlaceShopOrderPayload {
  return {
    expectedTotalCents: UNSEEN_TOTAL_CENTS,
    idempotencyKey: KEY,
    salesTerms: null,
    buyer: { firstName: "Camille", email: "camille@exemple.fr", phone: "0600000000" },
    fulfillmentMethod: "pickup",
    deliveryAddress: null,
    deliveryAddressId: null,
    pickupAddressId: "pickup_1",
    requestedDeliveryDate: "2026-09-01",
    note: "",
    lines: [{ sku: "VIE-001", quantity: 2 }],
    // Le créneau est obligatoire à toute passation (Hugo, 2026-10-14). Les
    // points de ces suites n'ont pas d'heures déclarées : il n'y est pas jugé.
    requestedWindow: CHOSEN_WINDOW,
    ...over,
  };
}

/** Le handler et tout ce qu'il a touché, monté d'un coup. */
function scene(
  options: {
    readonly claim?: IdempotencyClaim;
    readonly delivery?: DeliveryAvailabilityView;
    readonly opening?: Partial<PublicOrderOpeningView>;
    readonly points?: number | null;
    readonly welcomeBonus?: number | null;
    readonly plans?: OrderPlanGate;
    readonly salesTerms?: FixedSalesTerms;
    readonly cancellation?: Partial<CustomerCancellationSettingsView>;
    readonly shelf?: ShelfCircuit;
  } = {},
) {
  const earning = new FakeEarning(options.points ?? null);
  const sink = { placed: null as OrderToPlace | null };
  const paid: PaymentCalls = { intent: null, retrieved: 0, cancelled: [] };
  const keys = new FakeKeys(options.claim ?? { kind: "claimed" });
  const buyers = new FakeRegistrar();
  const published = new RecordingPublisher();
  const durable = new RecordingDurable();
  const handler = new SeeingPlaceShopOrderHandler(
    buyers,
    drafting(
      options.delivery,
      options.plans,
      options.salesTerms,
      options.shelf ?? shelfCircuitOf(options.plans ?? openPlanGate()),
    ),
    capturingRepo(sink),
    payments(paid),
    published,
    new FixedClock(PRICED_AT),
    keys,
    noReader,
    new DirectUnitOfWork(),
    durable,
    intakeAt(options.opening, "active", [], {}, options.salesTerms, new FixedClock(PRICED_AT)),
    earning,
    new FakeWelcome(options.welcomeBonus ?? null),
    new CustomerCancellationDeadline(new FixedCancellationSettings(options.cancellation)),
    noOrderMarketing(),
  );
  return { handler, sink, paid, keys, buyers, published, durable, earning };
}

describe("PlaceShopOrderHandler — le porteur", () => {
  /** 2026-10-07 : la livraison l'apprenait par un appel en mémoire, perdu à un redémarrage. */
  it("écrit le fait durable « commande passée » pour la livraison", async () => {
    const { handler, durable } = scene();

    const placed = await handler.execute(new PlaceShopOrderCommand(payload()));

    expect(durable.facts).toEqual([new CommerceOrderPlacedFact(placed.id).durableFact()]);
  });

  it("INSCRIT un invité et porte la commande à son nom", async () => {
    // C'est la voie retenue par le plan (§2) : la commande reste un `Order`
    // ordinaire, et c'est le PORTEUR qui change de nature. Sans lui,
    // `placedByUserId` aurait dû devenir nullable — 29 fichiers, un contrat de
    // canal publié et trois événements de domaine (§3.1).
    const { handler, sink, buyers } = scene();

    await handler.execute(
      new PlaceShopOrderCommand(payload({ expectedTotalCents: DEFAULT_TOTAL_CENTS })),
    );

    expect(buyers.registered).toEqual([
      { firstName: "Camille", email: "camille@exemple.fr", phone: "0600000000" },
    ]);
    expect(sink.placed?.placedByUserId).toBe("user_guest");
    expect(sink.placed?.placedByStaffId).toBeNull();
  });

  it("fige la porte de passation « invité », posée par la route et non par le payload (L1)", async () => {
    const { handler, sink } = scene();

    await handler.execute(new PlaceShopOrderCommand(payload()));

    expect(sink.placed?.buyerKind).toBe("guest");
  });

  it("NORMALISE l'adresse avant de l'écrire", async () => {
    // Deux graphies d'une même boîte ne doivent pas donner deux façons d'écrire
    // à la même personne — même si D2 admet qu'elles donnent deux lignes.
    const { handler, buyers } = scene();

    await handler.execute(
      new PlaceShopOrderCommand(
        payload({
          buyer: {
            firstName: " Camille ",
            email: "  Camille@Exemple.FR ",
            // Le numéro passe par la même mise en forme : les blancs multiples
            // se réduisent, et c'est ce qui est écrit qui est comparé.
            phone: " 06  00 00 00 00 ",
          },
        }),
      ),
    );

    expect(buyers.registered[0]).toEqual({
      firstName: "Camille",
      email: "camille@exemple.fr",
      phone: "06 00 00 00 00",
    });
  });

  it("REFUSE une identité que le domaine ne reconnaît pas, et REND la clé", async () => {
    // Le contrôleur valide une forme ; l'invariant est au domaine, et il tient
    // sur tous les chemins d'entrée. La clé rendue est ce qui permet au client
    // de corriger et de renvoyer.
    const { handler, keys, buyers } = scene();

    await expect(
      handler.execute(
        new PlaceShopOrderCommand(
          // Le téléphone est VALABLE : sans ça, le refus pourrait venir de lui
          // (obligatoire depuis D9) et ce cas ne prouverait plus ce qu'il dit.
          payload({ buyer: { firstName: "Camille", email: "camille", phone: "0600000000" } }),
        ),
      ),
    ).rejects.toBeInstanceOf(InvalidEmailError);
    expect(buyers.registered).toEqual([]);
    expect(keys.released).toEqual([KEY]);
  });
});

describe("PlaceShopOrderHandler — la commande produite", () => {
  it("fige la langue de la boutique envoyée avec la commande (lot A3)", async () => {
    const { handler, sink } = scene();

    await handler.execute(new PlaceShopOrderCommand(payload({ locale: "en" })));

    expect(sink.placed?.locale).toBe("en");
  });

  it("laisse la langue à null quand la boutique ne l'a pas envoyée — jamais « fr » par défaut", async () => {
    const { handler, sink } = scene();

    await handler.execute(new PlaceShopOrderCommand(payload()));

    expect(sink.placed?.locale).toBeNull();
  });

  it("est PUBLIQUE et sans société", async () => {
    // D5 : `OrderClientele` vaut `pro | public`, et l'agrégat la déduit de
    // l'absence de société. Elle est figée à la passation — jamais relue depuis
    // une société qui peut changer ou disparaître.
    const { handler, sink } = scene();

    await handler.execute(new PlaceShopOrderCommand(payload()));

    expect(sink.placed?.clientele).toBe("public");
    expect(sink.placed?.companyId).toBeNull();
  });

  it("publie le fait de domaine avec le porteur inscrit — c'est lui qui déclenche le courriel", async () => {
    // Le gain décisif de cette voie (§5) : le porteur a une adresse, donc la
    // confirmation et le QR de retrait partent vraiment. Sans `User`, les deux
    // envois sortaient en silence, sans destinataire.
    const { handler, published, sink } = scene();

    await handler.execute(new PlaceShopOrderCommand(payload()));

    // Le montant est celui que l'agrégat a calculé — relu de ce qui a été écrit
    // plutôt que « n'importe quel nombre » : un événement qui annoncerait un
    // total différent de la commande fausserait le journal de croissance sans
    // qu'aucune assertion ne le voie.
    const total = sink.placed?.totalCents ?? 0;
    expect(total).toBeGreaterThan(0);
    expect(published.published).toEqual([
      new OrderPlacedEvent(
        "order_public_1",
        "ORD-PUBLIC",
        "user_guest",
        null,
        total,
        sink.placed === null ? -1 : orderPretaxCents(sink.placed),
        "public",
      ),
    ]);
  });

  it("résout la clé dans la même unité de travail que l'écriture", async () => {
    const { handler, keys } = scene();

    await handler.execute(new PlaceShopOrderCommand(payload()));

    expect(keys.resolved).toEqual([{ key: KEY, orderId: "order_public_1" }]);
  });
});

describe("PlaceShopOrderHandler — le règlement", () => {
  it("libelle l'intention « boutique », l'invité déclaré en payeur (le-pointage-stripe.md, § 7)", async () => {
    const { handler, paid } = scene();

    await handler.execute(new PlaceShopOrderCommand(payload()));

    expect(paid.label).toEqual({
      description: "LFD · La Folie Coffee boutique · paiement",
      metadata: { app: "la-folie-coffee", channel: "shop", kind: "first" },
      payer: { userId: "user_guest", name: "Camille", email: "camille@exemple.fr" },
    });
  });

  it("demande une carte, TOUJOURS, et sans société", async () => {
    // Le compte se négocie avec une société cliente ; un panier n'en est pas
    // une. Le contrat public ne porte donc aucun `settlement` à lire.
    const { handler, paid, sink } = scene();

    const placed = await handler.execute(new PlaceShopOrderCommand(payload()));

    expect(paid.intent).toEqual({
      subjectType: "order",
      amountCents: sink.placed?.totalCents,
      tag: "personal",
    });
    expect(placed.payment).toEqual({
      collection: {
        kind: "embedded",
        provider: "stripe",
        publishableKey: "pk_test_123",
        token: "pi_public_secret",
      },
      amountCents: sink.placed?.totalCents,
    });
    expect(sink.placed?.paymentStatus).toBe("pending");
  });
});

describe("PlaceShopOrderHandler — les points qu'un compte aurait rapportés", () => {
  it("rend les points calculés sur l'assiette que la commande a écrite", async () => {
    const { handler, sink, earning } = scene({ points: 12 });

    const placed = await handler.execute(new PlaceShopOrderCommand(payload()));

    expect(placed.loyaltyPointsWithAccount).toBe(12);
    expect(earning.asked).toEqual([
      {
        buyerUserId: "user_guest",
        subtotalCents: sink.placed?.subtotalCents,
        discountCents: sink.placed?.discountCents,
        voucherDiscountCents: 0,
      },
    ]);
  });

  it("rend null quand la commande n'en aurait rapporté aucun", async () => {
    const { handler } = scene({ points: null });

    const placed = await handler.execute(new PlaceShopOrderCommand(payload()));

    expect(placed.loyaltyPointsWithAccount).toBeNull();
  });
});

describe("PlaceShopOrderHandler — le bonus de bienvenue (plan bienvenue, lot D)", () => {
  it("rend le bonus que la création du compte offrirait", async () => {
    const { handler } = scene({ welcomeBonus: 500 });

    const placed = await handler.execute(new PlaceShopOrderCommand(payload()));

    expect(placed.welcomeBonusPoints).toBe(500);
  });

  it("rend null quand le bonus est éteint", async () => {
    const { handler } = scene({ welcomeBonus: null });

    const placed = await handler.execute(new PlaceShopOrderCommand(payload()));

    expect(placed.welcomeBonusPoints).toBeNull();
  });
});

describe("PlaceShopOrderHandler — le rejeu", () => {
  /**
   * ⚠️ **Le rejeu lui-même s'éprouve en e2e** (`test/shop-order.e2e-spec.ts`),
   * pas ici, et ce n'est pas un renoncement : il rend une commande RELUE, donc
   * une `OrderView` entière. La fabriquer à la main demanderait de l'inventer
   * champ par champ — c'est-à-dire d'affirmer une forme que la base est seule à
   * produire, et de la voir diverger au premier champ ajouté.
   *
   * Ce qui se prouve là-bas : deux appels sous la même clé ne font qu'une
   * commande, et le second ne porte **aucun** secret de paiement.
   */
  it("REFUSE la même clé sur un panier différent", async () => {
    // Sans ce refus, une correction renverrait l'ancienne commande et le front
    // viderait le panier corrigé en silence.
    const { handler } = scene({ claim: { kind: "mismatch" } });

    await expect(handler.execute(new PlaceShopOrderCommand(payload()))).rejects.toBeInstanceOf(
      IdempotencyKeyReusedError,
    );
  });

  it("REFUSE un appel encore en vol", async () => {
    const { handler } = scene({ claim: { kind: "in_flight" } });

    await expect(handler.execute(new PlaceShopOrderCommand(payload()))).rejects.toBeInstanceOf(
      OrderAlreadyInFlightError,
    );
  });
});

describe("PlaceShopOrderHandler — ce qui échoue avant l'écriture", () => {
  it("REND la clé quand la composition refuse", async () => {
    // Le critère est la POSITION, jamais la nature de l'erreur : un SKU inconnu
    // tombe avant la persistance, donc le client doit pouvoir corriger et
    // renvoyer sous la même clé.
    const { handler, keys, sink } = scene();

    await expect(
      handler.execute(
        new PlaceShopOrderCommand(payload({ lines: [{ sku: "INCONNU", quantity: 1 }] })),
      ),
    ).rejects.toBeInstanceOf(UnknownSkuError);
    expect(keys.released).toEqual([KEY]);
    expect(sink.placed).toBeNull();
  });

  /** Lot O3 : l'invité aussi est refusé sur un plan arrêté (O5), et sa clé lui est rendue. */
  it("REFUSE une journée au plan arrêté, REND la clé, sans intention", async () => {
    const day = payload().requestedDeliveryDate;
    const { handler, keys, sink, paid } = scene({
      plans: gateOf(new FixedClosedPlans([day]), new RecordingAdmissionDesk([day])),
    });

    await expect(handler.execute(new PlaceShopOrderCommand(payload()))).rejects.toBeInstanceOf(
      ProductionPlanClosedError,
    );
    expect(keys.released).toEqual([KEY]);
    expect(paid.intent).toBeNull();
    expect(sink.placed).toBeNull();
  });

  /**
   * Lot L4 du circuit du jour J : aujourd'hui, plan arrêté, l'invité prend
   * sur la vitrine. Le dernier article pris par une autre passation entre la
   * composition et l'écriture : refusé sous le verrou du stock, et
   * l'intention déjà créée est annulée — elle resterait orpheline sinon.
   */
  it("sur la vitrine, le reste pris entre-temps : refusé, intention annulée, clé rendue", async () => {
    const today = "2026-01-01";
    const plans = gateOf(new FixedClosedPlans([today]), new RecordingAdmissionDesk([today]));
    const { handler, keys, sink, paid } = scene({
      plans,
      shelf: shelfCircuitOf(plans, {
        sameDay: new FixedSameDay({ sameDayPublicAllowed: true }),
        sites: new FixedSiteDays(
          new Map([
            [
              LABO_POINT.id,
              siteDay({ publicRules: [{ start: "16:00", end: "18:00", slotMinutes: 30 }] }),
            ],
          ]),
        ),
      }),
    });

    await expect(
      handler.execute(
        new PlaceShopOrderCommand(
          payload({ requestedDeliveryDate: today, expectedTotalCents: DEFAULT_TOTAL_CENTS }),
        ),
      ),
    ).rejects.toBeInstanceOf(ShelfStockShortError);
    expect(paid.cancelled).toEqual(["pi_public"]);
    expect(keys.released).toEqual([KEY]);
    expect(sink.placed).toBeNull();
  });

  it("réclame la clé AVANT de toucher au prestataire de paiement", async () => {
    // L'intention Stripe est créée avant la persistance : un garde posé plus bas
    // laisserait déjà passer une seconde intention pour un double clic.
    const { handler, paid } = scene({ claim: { kind: "in_flight" } });

    await expect(handler.execute(new PlaceShopOrderCommand(payload()))).rejects.toThrow();
    expect(paid.intent).toBeNull();
  });
});

/**
 * 🔴 **LA LIVRAISON SANS COMPTE EST UNE DÉCISION D'ADMIN** (Hugo, 2026-09-21).
 *
 * Le front cache la porte du coursier quand la clé est fermée — mais masquer
 * n'est pas fermer, et le dépôt écrit la différence dans son catalogue de clés :
 * `hidden` ne ferme rien, `closed` si. Sans ce refus, une requête recopiée
 * depuis l'onglet réseau ferait livrer quand même, et l'admin qui a « fermé »
 * la livraison croirait l'avoir fermée.
 */
/**
 * La clé `publicDelivery` a été retirée le 2026-10-09 : la livraison sans
 * compte ne dépend plus que du réglage « Livraison » (`openToB2c`), opposé par
 * `CartAdjustments` pendant la composition — la même lecture que le devis.
 */
describe("PlaceShopOrderHandler — la livraison fermée aux particuliers", () => {
  const LIVRAISON = payload({
    fulfillmentMethod: "delivery",
    pickupAddressId: null,
    deliveryAddress: {
      label: "Chalet",
      ligne1: "12 chemin des Barmettes",
      ligne2: "",
      codePostal: "73150",
      ville: "Val d'Isère",
      pays: "France",
    },
  });
  const CLOSED_TO_B2C = { ...DEFAULT_DELIVERY_AVAILABILITY, openToB2c: false };

  it("🔴 refuse une livraison quand le réglage la ferme aux particuliers, et rend la clé", async () => {
    const { handler, sink, keys } = scene({ delivery: CLOSED_TO_B2C });

    await expect(handler.execute(new PlaceShopOrderCommand(LIVRAISON))).rejects.toBeInstanceOf(
      DeliveryClosedForAudienceError,
    );
    expect(sink.placed).toBeNull();
    // Refusé pendant la composition, donc APRÈS la réclamation : la clé est
    // rendue pour que le client puisse choisir le retrait et renvoyer.
    expect(keys.released).toEqual([LIVRAISON.idempotencyKey]);
  });

  it("laisse passer un retrait, livraison fermée aux particuliers", async () => {
    const { handler, sink } = scene({ delivery: CLOSED_TO_B2C });

    await handler.execute(new PlaceShopOrderCommand(payload()));

    expect(sink.placed).not.toBeNull();
  });
});

/** L'ouverture de la boutique (Hugo, 2026-10-09) : sans compte = particulier. */
describe("PlaceShopOrderHandler — la boutique fermée aux particuliers", () => {
  it("refuse avant d'inscrire le porteur, et rend la clé", async () => {
    const { handler, sink, buyers, keys } = scene({
      opening: { ordersOpenToB2b: true, ordersOpenToB2c: false },
    });

    await expect(handler.execute(new PlaceShopOrderCommand(payload()))).rejects.toBeInstanceOf(
      OrdersClosedForAudienceError,
    );
    expect(buyers.registered).toEqual([]);
    expect(sink.placed).toBeNull();
    expect(keys.released).toEqual([KEY]);
  });

  it("passe quand seule la boutique pro est fermée", async () => {
    const { handler, sink } = scene({ opening: { ordersOpenToB2b: false, ordersOpenToB2c: true } });

    await handler.execute(new PlaceShopOrderCommand(payload()));

    expect(sink.placed).not.toBeNull();
  });
});

/** Plan « premier jour commandable » (2026-10-28) : sans compte = la date des particuliers. */
describe("PlaceShopOrderHandler — le premier jour commandable", () => {
  const DAY = payload().requestedDeliveryDate ?? "";

  it("refuse une journée d'avant le premier jour, avant d'inscrire le porteur, et rend la clé", async () => {
    const { handler, sink, buyers, keys } = scene({
      opening: { firstServiceDayB2c: addDays(DAY, 2) },
    });

    await expect(handler.execute(new PlaceShopOrderCommand(payload()))).rejects.toBeInstanceOf(
      ServiceDayBeforeFirstOrderableDayError,
    );
    expect(buyers.registered).toEqual([]);
    expect(sink.placed).toBeNull();
    expect(keys.released).toEqual([KEY]);
  });

  it("admet une journée suivante", async () => {
    const { handler, sink } = scene({ opening: { firstServiceDayB2c: addDays(DAY, -1) } });

    await handler.execute(new PlaceShopOrderCommand(payload()));

    expect(sink.placed).not.toBeNull();
  });

  it("la fermeture l'emporte sur la date", async () => {
    const { handler } = scene({
      opening: { ordersOpenToB2c: false, firstServiceDayB2c: addDays(DAY, 2) },
    });

    await expect(handler.execute(new PlaceShopOrderCommand(payload()))).rejects.toBeInstanceOf(
      OrdersClosedForAudienceError,
    );
  });
});

/**
 * Les CGV figées à la passation de la boutique (plan
 * `legal/cgv-par-audience.md`, « La version sur la commande ») : une commande publique est sans
 * société, donc tarifée et liée comme un particulier.
 */
describe("PlaceShopOrderHandler — les CGV en vigueur", () => {
  it("porte les CGV particuliers, révision et PDF en vigueur", async () => {
    const salesTerms = new FixedSalesTerms({ salesTerms: { revision: 3, fileId: "ldf_part_2" } });
    const { handler, sink } = scene({ salesTerms });

    await handler.execute(
      new PlaceShopOrderCommand(
        payload({
          salesTerms: { key: "salesTerms", revision: 3 },
          expectedTotalCents: DEFAULT_TOTAL_CENTS,
        }),
      ),
    );

    // Lues deux fois : à la porte (la case cochée), puis à la composition (ce
    // qui se fige). Le même texte, celui de l'audience qui tarife.
    expect(salesTerms.asked).toEqual(["salesTerms", "salesTerms"]);
    expect(sink.placed?.salesTerms).toEqual({
      document: "salesTerms",
      revision: 3,
      fileId: "ldf_part_2",
    });
  });

  /** L'idempotence : un rejeu ne recompose rien, donc ne relit ni ne refige les CGV. */
  it("un rejeu ne relit pas les CGV et n'écrit rien", async () => {
    const salesTerms = new FixedSalesTerms({ salesTerms: { revision: 3, fileId: null } });
    const { handler, sink } = scene({
      claim: { kind: "replayed", orderId: "order_1" },
      salesTerms,
    });

    await handler.execute(new PlaceShopOrderCommand(payload())).catch(() => undefined);

    expect(salesTerms.asked).toEqual([]);
    expect(sink.placed).toBeNull();
  });
});

/**
 * La case du panier (2026-10-26) : le visiteur coche la version en vigueur, et
 * un refus tombe avant d'inscrire qui que ce soit, clé rendue.
 */
describe("PlaceShopOrderHandler — les CGV cochées au panier", () => {
  it("refuse une révision périmée avant d'inscrire le porteur, et rend la clé", async () => {
    const salesTerms = new FixedSalesTerms({ salesTerms: { revision: 4, fileId: null } });
    const { handler, sink, buyers, keys } = scene({ salesTerms });

    await expect(
      handler.execute(
        new PlaceShopOrderCommand(payload({ salesTerms: { key: "salesTerms", revision: 3 } })),
      ),
    ).rejects.toBeInstanceOf(SalesTermsOutdatedError);
    expect(buyers.registered).toEqual([]);
    expect(sink.placed).toBeNull();
    expect(keys.released).toEqual([KEY]);
  });

  it("refuse une passation sans case quand un texte est en vigueur", async () => {
    const salesTerms = new FixedSalesTerms({ salesTerms: { revision: 1, fileId: null } });
    const { handler } = scene({ salesTerms });

    await expect(handler.execute(new PlaceShopOrderCommand(payload()))).rejects.toBeInstanceOf(
      SalesTermsOutdatedError,
    );
  });

  it("passe sans case quand aucun texte n'est rédigé, et ne fige aucune révision", async () => {
    const { handler, sink } = scene();

    await handler.execute(new PlaceShopOrderCommand(payload({ salesTerms: null })));

    expect(sink.placed?.salesTerms).toMatchObject({ document: "salesTerms", revision: null });
  });

  it("un rejeu d'une commande déjà passée n'est pas confronté aux CGV du jour", async () => {
    const salesTerms = new FixedSalesTerms({ salesTerms: { revision: 9, fileId: null } });
    const { handler } = scene({ claim: { kind: "replayed", orderId: "order_1" }, salesTerms });

    await handler
      .execute(
        new PlaceShopOrderCommand(payload({ salesTerms: { key: "salesTerms", revision: 2 } })),
      )
      .catch((error: unknown) => {
        expect(error).not.toBeInstanceOf(SalesTermsOutdatedError);
      });
    expect(salesTerms.asked).toEqual([]);
  });
});

/** Le délai d'annulation figé à la passation d'un invité (Hugo, 2026-10-26). */
describe("PlaceShopOrderHandler — le délai d'annulation figé", () => {
  it("fige N heures avant le début du créneau, au réglage du moment", async () => {
    const { handler, sink } = scene({ cancellation: { delayEnabled: true, hoursBefore: 48 } });

    await handler.execute(new PlaceShopOrderCommand(payload()));

    // Le 1er septembre 07:00 à Paris (UTC+2) = 05:00 UTC ; 48 h avant.
    expect(sink.placed?.customerCancellableUntil).toEqual(new Date("2026-08-30T05:00:00.000Z"));
  });

  it("un réglage sans délai ne fige rien", async () => {
    const { handler, sink } = scene({ cancellation: { delayEnabled: false } });

    await handler.execute(new PlaceShopOrderCommand(payload()));

    expect(sink.placed?.customerCancellableUntil).toBeNull();
  });
});

/** Plan `le-prix-d-un-panier.md`, T2 : la boutique compare le TTC composé au total vu. */
describe("PlaceShopOrderHandler — le total vu", () => {
  async function composedTotal(): Promise<number> {
    const { handler, sink } = scene();
    await handler.execute(new PlaceShopOrderCommand(payload()));
    return sink.placed?.totalCents ?? Number.NaN;
  }

  it("égal au TTC composé, la commande naît", async () => {
    const total = await composedTotal();
    const { handler, sink } = scene();

    await handler.execute(new PlaceShopOrderCommand(payload({ expectedTotalCents: total })));

    expect(sink.placed?.totalCents).toBe(total);
  });

  it("différent, refuse 409 avec les deux totaux, sans intention ni écriture, et rend la clé", async () => {
    const total = await composedTotal();
    const { handler, sink, paid, keys } = scene();

    const refusal = handler.execute(
      new PlaceShopOrderCommand(payload({ expectedTotalCents: total + 500 })),
    );

    await expect(refusal).rejects.toBeInstanceOf(OrderTotalChangedError);
    await expect(refusal).rejects.toMatchObject({
      facts: { expectedTotalCents: total + 500, totalCents: total },
    });
    expect(paid.intent).toBeNull();
    expect(sink.placed).toBeNull();
    expect(keys.released).toEqual([KEY]);
  });
});
