import { InMemoryOfferedOptionGroups } from "../../../../../catalog/infrastructure/in-memory-offered-option-groups.js";
import { orderPretaxCents } from "@lfd/money";
import {
  DEFAULT_DELIVERY_AVAILABILITY,
  type DeliveryZoneView,
  type PickupAddressView,
} from "@lfd/contracts";

import { DirectUnitOfWork } from "../../../../../../platform/database/__tests__/direct-unit-of-work.js";
import {
  FixedStopwatch,
  RecordingTimings,
} from "../../../../../../platform/metrics/__tests__/metrics-doubles.js";
import { FixedClock } from "../../../../../../platform/time/fixed-clock.js";
import {
  PackingRevisionDesk,
  type PackingDueLine,
  type PackingRevisionOutcome,
} from "../../../../../../packing/channels/commerce/index.js";
import {
  OrderRevisionDesk,
  type DeskActor,
  type OrderRevisionAllowance,
  type OrderRevisionOutcome,
  type RevisedOrderLine,
  type ServiceDay,
} from "../../../../../../production/channels/commerce/index.js";
import { noSaleOperations } from "../../../../../catalog/application/__tests__/sale-operations-doubles.js";
import { PAINS } from "../../../../../catalog/domain/__tests__/families.fixture.js";
import { CanonicalPriceHistoryReader } from "../../../../../catalog/domain/ports/canonical-price-history.reader.js";
import type { UnsealedCatalogItem } from "../../../../../catalog/domain/ports/product-catalog.reader.js";
import { InMemoryProductCatalog } from "../../../../../catalog/infrastructure/in-memory-product-catalog.js";
import { zoneFees } from "../../../../../delivery-zones/application/__tests__/delivery-zone-fee.doubles.js";
import type { PickupAddressRepository } from "../../../../../pickup-addresses/domain/pickup-address.repository.js";
import { ownPricingParties } from "../../../../../pricing/application/__tests__/pricing-parties.doubles.js";
import { Pricer } from "../../../../../pricing/application/pricer.js";
import { PricingMaterialsLoader } from "../../../../../pricing/application/pricing-materials.loader.js";
import type {
  OrderRevisionToSave,
  RevisableOrder,
  RevisionActor,
} from "../../../domain/entities/order-revision.js";
import {
  AccountOrderEngagementReader,
  type AccountEngagement,
} from "../../../../domain/ports/account-order-engagement.js";
import { AccountOrderRevaluation } from "../../../../domain/ports/account-order-revaluation.js";
import type { OrderCompanyStatus } from "../../../../domain/ports/company-status.reader.js";
import { NO_DELIVERY_DEFAULTS } from "../../../../domain/ports/delivery-defaults.reader.js";
import { OrderAccessReader } from "../../../../domain/ports/order-access.reader.js";
import type { OrderRole } from "../../../../domain/ports/order-guard.reader.js";
import { OrderRevisionRepository } from "../../../domain/ports/order-revision.repository.js";
import { RevisableOrderReader } from "../../../domain/ports/revisable-order.reader.js";
import { OrderLine, type OrderLineInput } from "../../../../domain/value-objects/order-line.js";
import { FixedLineClassifications } from "../../../../domain/ports/__tests__/line-classification-doubles.js";
import { CancellationRule } from "../../../../cancellation/application/services/cancellation-rule.js";
import { CartAdjustments } from "../../../../application/services/cart-adjustments.service.js";
import { CustomerAudiences } from "../../../../application/services/customer-audiences.service.js";
import { OrderComposition } from "../../../../application/services/order-composition.service.js";
import type { OrderContent } from "../../../../application/services/order-content.js";
import { deadlineOf } from "../../../../application/services/__tests__/order-deadline-of.js";
import { OrderLinePricing } from "../../../../application/services/order-line-pricing.service.js";
import { OrderOperations } from "../../../../application/services/order-operations.service.js";
import type { OrderPlanGate } from "../../../../application/services/order-plan-gate.service.js";
import { OrderRevising } from "../../services/order-revising.service.js";
import { RevisionCutoffs } from "../../services/revision-cutoffs.js";
import {
  ConsignedOverrides,
  RecordedOverrides,
} from "../../../../domain/ports/__tests__/item-limit-override-doubles.js";
import type { ItemLimitOverride } from "../../../../domain/services/item-limit-overrides.js";
import type { OrderCutoffsInForce } from "../../../../../order-cutoffs/domain/order-cutoffs-in-force.js";
import { FixedIdGenerator } from "../../../../../../platform/id/fixed-id-generator.js";
import { shelfCircuitOf } from "../../../../application/services/__tests__/shelf-circuit-doubles.js";
import type { ShelfCircuit } from "../../../../application/services/shelf-circuit.service.js";
import { ShelfRevising } from "../../services/shelf-revising.service.js";
import { OrderWorkshopRevision } from "../../services/order-workshop-revision.js";
import { OrderRevisionRecording } from "../../services/order-revision-recording.js";
import { RevisionWall } from "../../services/revision-wall.js";
import { ReviseOrderHandler } from "../revise-order.handler.js";
import { RecordingDeliveryNoteFollowing } from "../../../../application/commands/__tests__/delivery-note-following-double.js";
import { cardRefundOf, type CardRefundSetup } from "./revision-card-refund-doubles.js";
import { RecordingDurable } from "../../../../application/commands/__tests__/durable-doubles.js";
import { openPlanGate } from "../../../../application/commands/__tests__/plan-doubles.js";
import { FixedDeliveryVat } from "../../../../application/commands/__tests__/fixed-delivery-vat.js";
import type { OrderIntake } from "../../../../application/services/order-intake.service.js";
import { intakeAt } from "../../../../application/commands/__tests__/intake-doubles.js";
import { seenRevisions } from "./revision-seen.js";
import { CatalogViewers } from "../../../../../catalog/application/catalog-viewers.service.js";
import { InMemoryServedCompanies } from "../../../../../catalog/infrastructure/in-memory-served-companies.js";
import { noLinePromotionSupply } from "../../../../../promotions/application/__tests__/promotion-supply.doubles.js";
import {
  pointDiscountPromotions,
  deliveryFeePromotions,
} from "../../../../application/services/__tests__/basket-promotions.doubles.js";
import { UnboundedNegotiatedScope } from "../../../../application/services/__tests__/negotiated-scope.doubles.js";
import { FixedZoneWindows } from "../../../../application/services/__tests__/zone-windows.doubles.js";
import type { CatalogPricing } from "../../../../../catalog/domain/catalog-pricing.js";

/**
 * **La scène de la modification d'une commande** (voir
 * `documentation/commandes/modification/modifier-une-commande.md`, § 2.2 « Le chemin d'une modification ») — la
 * recomposition RÉELLE (`OrderRevising` sur `OrderComposition`), montée sur
 * des doubles écrits à la main en héritant des ports, et un `trace` partagé
 * pour éprouver l'ordre des gestes.
 *
 * Les dates sont des dates absolues comparées à l'horloge FIXE de la scène,
 * jamais au mur (exception étroite du CLAUDE.md §5).
 */

/** L'horloge de la scène : la veille du jour de service, à midi (Paris). */
export const NOW = new Date("2026-11-09T11:00:00.000Z");
/** L'heure limite d'article (la veille, 18 h) est passée à cet instant. */
export const AFTER_CUTOFF = new Date("2026-11-09T19:00:00.000Z");
export const DAY = "2026-11-10";
export const NEXT_DAY = "2026-11-11";

/** 2,00 € HT le croissant, 3,50 € le pain — limite d'article la veille à 18 h. */
export const CATALOG: readonly UnsealedCatalogItem[] = [
  {
    family: PAINS,
    allergens: null,
    orderTimeLimit: { daysBefore: 1, time: "18:00", graceMinutes: 0, staffMayExceed: false },
    sku: "VIE-001",
    name: "Croissant",
    unitPriceMillicents: 200_000,
    vatRate: 5.5,
  },
  {
    family: PAINS,
    allergens: null,
    orderTimeLimit: { daysBefore: 1, time: "18:00", graceMinutes: 0, staffMayExceed: false },
    sku: "PAI-001",
    name: "Pain",
    unitPriceMillicents: 350_000,
    vatRate: 5.5,
  },
];

export const LABO_POINT: PickupAddressView = {
  id: "pickup_1",
  label: "Labo",
  ligne1: "5 rue du Four",
  ligne2: "",
  codePostal: "73150",
  ville: "Val d'Isère",
  pays: "France",
  // 10 % de remise de retrait pour les pros, sur tout le panier.
  discounts: {
    b2b: {
      adjustment: { mode: "percent", bp: 1_000 },
      scope: "all_except",
      categories: [],
      products: [],
    },
    b2c: null,
  },
  opening: { publicOpening: null, proPickup: null },
};

/**
 * L'adresse du carnet de la société : livrée « avant 10 h », inscrite avec le
 * commercial. Depuis É12 (Hugo, 2026-11-03), l'équipe qui révise une commande
 * pro ne demande, comme le pro, qu'une échéance inscrite (règle E1).
 */
export const BOOK_ADDRESS_ID = "addr_book";

const BOOK_ADDRESS_DEFAULTS = { ...NO_DELIVERY_DEFAULTS, deadlines: ["10:00"] };

/** Une zone à 5 € forfaitaires, pour le passage en livraison. */
export const ZONE: DeliveryZoneView = {
  id: "zone_1",
  label: "Val d'Isère",
  postalPrefixes: ["73150"],
  fee: { mode: "amount", cents: 500 },
};

const noPriceHistory = new (class extends CanonicalPriceHistoryReader {
  pricingAt(): Promise<ReadonlyMap<string, CatalogPricing>> {
    return Promise.resolve(new Map());
  }
  startsAt(): Promise<Date | null> {
    return Promise.resolve(null);
  }
})();

const empty = () => Promise.resolve([]);

function pricer(clock: FixedClock): Pricer {
  return new Pricer(
    new PricingMaterialsLoader(
      {
        listArchived: empty,
        inScopes: empty,
        inScopesAt: empty,
        candidatesFor: empty,
        listAll: empty,
      },
      {
        liveFor: () => Promise.resolve(null),
        liveAsOf: () => Promise.resolve(null),
        listFor: empty,
        liveEverywhere: empty,
      },
      { inScopes: empty, inScopesAt: empty, candidatesFor: empty, listAll: empty },
      { volumesFor: () => Promise.resolve(new Map()) },
      { inScopes: empty, inScopesAt: empty, candidatesFor: empty, listAll: empty },
      { liveFor: empty, liveAsOf: empty },
      {
        volumesFor: () => Promise.resolve(new Map<string, number>()),
        committedVolumesFor: () => Promise.resolve(new Map<string, number>()),
      },
      noLinePromotionSupply(),
    ),
    clock,
    noPriceHistory,
    ownPricingParties(),
    new RecordingTimings(),
    new FixedStopwatch(),
  );
}

function pickupsOf(point: PickupAddressView): PickupAddressRepository {
  return {
    list: () => Promise.resolve([point]),
    resolve: () => Promise.resolve(point),
  };
}

const zones = zoneFees([ZONE]);

/** L'engagement comptable : `free` par défaut, comme une commande au compte encore libre. */
export class FixedEngagements extends AccountOrderEngagementReader {
  constructor(private readonly engagement: AccountEngagement | null = { kind: "free" }) {
    super();
  }

  engagementOf(): Promise<AccountEngagement | null> {
    return Promise.resolve(this.engagement);
  }
}

/** La recomposition réelle, sur les doubles de la scène. */
export function revisingAt(
  clock: FixedClock,
  options: {
    readonly plans?: OrderPlanGate;
    readonly engagements?: AccountOrderEngagementReader;
    readonly catalogItems?: readonly UnsealedCatalogItem[];
    readonly intake?: OrderIntake;
    /** Le circuit du jour J (lot L5) — par défaut fermé, sur la porte du plan. */
    readonly shelf?: ShelfCircuit;
    /** Le statut de la société AUJOURD'HUI — par défaut active (É13). */
    readonly companyStatus?: OrderCompanyStatus;
    /** Le point de retrait — par défaut le Labo, ouvert à tous. */
    readonly point?: PickupAddressView;
    /** Les dépassements de limite déjà consignés sur la commande — par défaut aucun. */
    readonly consigned?: readonly ItemLimitOverride[];
    /** La règle générale — par défaut aucune. */
    readonly cutoffs?: OrderCutoffsInForce;
  } = {},
): OrderRevising {
  const pickups = pickupsOf(options.point ?? LABO_POINT);
  const companyStatus = options.companyStatus ?? "active";
  const catalog = new InMemoryProductCatalog(options.catalogItems ?? CATALOG);
  const classifications = new FixedLineClassifications();
  const composition = new OrderComposition(
    new OrderLinePricing(
      catalog,
      pricer(clock),
      new CatalogViewers(new InMemoryServedCompanies()),
      new UnboundedNegotiatedScope(),
      new InMemoryOfferedOptionGroups(),
    ),
    new CartAdjustments(
      pickups,
      zones,
      { current: () => Promise.resolve(DEFAULT_DELIVERY_AVAILABILITY) },
      { preferredPickupOf: () => Promise.resolve(null) },
      pointDiscountPromotions(pickups, classifications),
      deliveryFeePromotions(),
    ),
    { of: () => Promise.resolve(BOOK_ADDRESS_DEFAULTS) },
    new OrderOperations(noSaleOperations(clock.now())),
    new FixedDeliveryVat(),
    classifications,
    new CustomerAudiences({ companyStatusOf: () => Promise.resolve(companyStatus) }),
    new FixedZoneWindows(),
  );
  const cutoffs = deadlineOf({
    cutoffs: options.cutoffs ?? { list: () => Promise.resolve([]) },
    catalog: catalog,
  });
  const plans = options.plans ?? openPlanGate();
  return new OrderRevising(
    composition,
    new RevisionCutoffs(cutoffs, new ConsignedOverrides(options.consigned ?? [])),
    plans,
    new CancellationRule(options.engagements ?? new FixedEngagements()),
    options.intake ?? intakeAt(undefined, "active", [], {}, undefined, clock),
    new ShelfRevising(options.shelf ?? shelfCircuitOf(plans), plans),
    clock,
  );
}

/** La commande voulue : un retrait au Labo, le jour `DAY`, 10 croissants par défaut. */
export function content(over: Partial<OrderContent> = {}): OrderContent {
  return {
    fulfillmentMethod: "pickup",
    deliveryAddress: null,
    deliveryAddressId: null,
    pickupAddressId: LABO_POINT.id,
    requestedDeliveryDate: DAY,
    requestedWindow: { start: "07:00", end: "08:00" },
    note: "",
    lines: [{ sku: "VIE-001", quantity: 10 }],
    ...over,
  };
}

/**
 * La commande telle que passée PAR LA MÊME RECOMPOSITION : une commande au
 * compte d'une société active, 10 croissants retirés au Labo. Ses montants
 * sont donc ceux que la passation aurait écrits.
 */
export async function placedOrder(over: Partial<RevisableOrder> = {}): Promise<RevisableOrder> {
  const draft = await revisingAt(new FixedClock(NOW)).compose(
    seed(),
    content(),
    { kind: "staff", staffId: "stf_seed" },
    { requireChange: false, decidedAt: NOW },
  );
  const { state } = draft.revision;
  return {
    ...seed(),
    totalCents: state.totalCents,
    pretaxCents: orderPretaxCents(state),
    discountPromotionId: state.discountPromotionId,
    discountAdjustment: state.discountAdjustment,
    discountLabel: state.discountLabel,
    discountCents: state.discountCents,
    discountTtcCents: state.discountTtcCents,
    deliveryFeeAdjustment: state.deliveryFeeAdjustment,
    freeDeliveryThresholdCents: state.freeDelivery?.thresholdCents ?? null,
    fulfillment: {
      method: state.fulfillmentMethod,
      deliveryZoneId: state.deliveryZoneId,
      deliveryAddress: state.deliveryAddress,
      deliveryAddressId: state.deliveryAddressId,
      pickupAddress: state.pickupAddress,
    },
    agreed: state.agreed,
    lines: state.lines,
    ...over,
  };
}

const SEED_LINE: OrderLineInput = {
  sku: "VIE-001",
  productName: "Croissant",
  unitPriceMillicents: 200_000,
  vatRate: 5.5,
  quantity: 10,
  saleUnit: "piece",
};

/** Le squelette d'avant la composition — rien que des identités. */
function seed(): RevisableOrder {
  return {
    orderId: "ord_1",
    orderNumber: "ORD-1",
    revision: 0,
    companyId: "co_1",
    billedCompanyId: "co_1",
    principal: null,
    placedByUserId: "usr_1",
    placedByStaffId: null,
    buyerKind: "registered",
    promotionBuyerKind: null,
    status: "placed",
    paymentStatus: "not_required",
    settlementVenue: null,
    intendedSettlement: null,
    deliveryOffered: false,
    shortfallDecided: false,
    // Déjà au Labo, avec sa remise : composer le squelette ne change donc
    // pas d'acheminement, et la règle L9 (§ 13.8) n'a rien à juger.
    discountPromotionId: null,
    discountAdjustment: { mode: "percent", bp: 1_000 },
    // Sans ligne `order_discounts` : la révision rejoue les colonnes figées
    // (§ 18.9), sur les lignes éligibles du squelette (plan des remises
    // acquises, § 10.2).
    activeDiscounts: [],
    discountLabel: null,
    discountCents: 0,
    discountTtcCents: null,
    totalCents: 1,
    pretaxCents: 1,
    stripePaymentIntentId: null,
    cancelledAt: null,
    refunds: { refundableCents: 0, inFlightCents: 0 },
    serviceDay: DAY,
    supply: "planned",
    shelfSiteId: null,
    entryShortcut: null,
    entryOrigin: null,
    fulfillment: {
      method: "pickup",
      deliveryZoneId: null,
      deliveryAddress: null,
      deliveryAddressId: null,
      pickupAddress: {
        siteId: LABO_POINT.id,
        label: LABO_POINT.label,
        ligne1: LABO_POINT.ligne1,
        ligne2: LABO_POINT.ligne2,
        codePostal: LABO_POINT.codePostal,
        ville: LABO_POINT.ville,
        pays: LABO_POINT.pays,
      },
    },
    agreed: {
      window: { value: null, source: "default" },
      contact: { value: null, source: "default" },
      signatureRequired: { value: false, source: "default" },
    },
    note: "",
    // Les 10 croissants que la passation aurait figés, au prix du catalogue :
    // la remise des colonnes les couvre (`pickup_discount_eligible`).
    lines: [OrderLine.create({ ...SEED_LINE, pickupDiscountEligible: true }, "pro").toSnapshot()],
    deliveryVatMode: "standard",
    deliveryFeeAdjustment: null,
    freeDeliveryThresholdCents: null,
    // Une commande de société : composée HT (plan du centime, § 7).
    vatMethod: "line_ht",
    lateFeeAdjustment: null,
    voucher: null,
    salesTerms: { document: "salesTermsPro", revision: null, fileId: null },
    locale: null,
    catalogVersionId: null,
    customerCancellation: { kind: "not_fixed" },
    customerCancellableUntil: null,
  };
}

/** La lecture sans verrou : la commande au premier regard. */
export class FixedRevisableOrders extends RevisableOrderReader {
  constructor(private readonly order: RevisableOrder | null) {
    super();
  }

  find(): Promise<RevisableOrder | null> {
    return Promise.resolve(this.order);
  }
}

/**
 * La ligne `orders` en mémoire, avec la sémantique de l'écriture conditionnée
 * sur la révision ET sur `placed` ou `confirmed` (R7, plan A2). `underLock` : l'état relu sous le
 * verrou, s'il a bougé depuis le premier regard.
 */
export class InMemoryOrderRevisions extends OrderRevisionRepository {
  readonly saved: { revision: OrderRevisionToSave; author: RevisionActor; at: Date }[] = [];

  constructor(
    private current: RevisableOrder | null,
    private readonly trace: string[] = [],
  ) {
    super();
  }

  lock(orderId: string): Promise<RevisableOrder | null> {
    this.trace.push(`lock:${orderId}`);
    return Promise.resolve(this.current);
  }

  save(revision: OrderRevisionToSave, author: RevisionActor, at: Date): Promise<boolean> {
    this.trace.push(`save:r${String(revision.toRevision)}`);
    const current = this.current;
    if (
      current === null ||
      current.revision !== revision.fromRevision ||
      (current.status !== "placed" && current.status !== "confirmed")
    ) {
      return Promise.resolve(false);
    }
    this.current = { ...current, revision: revision.toRevision };
    this.saved.push({ revision, author, at });
    return Promise.resolve(true);
  }
}

/** Le guichet du fournil : l'issue écrite d'avance, et les journées tenues. */
export class RecordingRevisionDesk extends OrderRevisionDesk {
  readonly noted: {
    days: string[];
    orderId: string;
    revision: number;
    lines: readonly RevisedOrderLine[];
    allowance: OrderRevisionAllowance;
  }[] = [];
  /** L'auteur que le fournil reçoit, réduit (les-versions-du-plan). */
  readonly actors: DeskActor[] = [];

  constructor(
    private readonly outcome: OrderRevisionOutcome = "noted",
    private readonly trace: string[] = [],
  ) {
    super();
  }

  note(
    days: readonly ServiceDay[],
    orderId: string,
    revision: number,
    lines: readonly RevisedOrderLine[],
    allowance: OrderRevisionAllowance,
    actor: DeskActor,
  ): Promise<OrderRevisionOutcome> {
    this.trace.push(`desk:${days.map((day) => day.value).join(",")}`);
    this.noted.push({ days: days.map((day) => day.value), orderId, revision, lines, allowance });
    this.actors.push(actor);
    // Le guichet réel ne révise que sous `staff_quantities` ; sinon, inscrite reste inscrite.
    if (
      (this.outcome === "raised" || this.outcome === "unchanged") &&
      allowance !== "staff_quantities"
    ) {
      return Promise.resolve("inscribed");
    }
    return Promise.resolve(this.outcome);
  }
}

/** Le guichet du colisage (plan A2) : l'issue écrite d'avance, et les lignes reçues. */
export class RecordingPackingRevisionDesk extends PackingRevisionDesk {
  readonly revised: {
    day: string;
    orderId: string;
    lines: readonly PackingDueLine[];
    by: string;
  }[] = [];

  constructor(
    private readonly outcome: PackingRevisionOutcome = "revised",
    private readonly trace: string[] = [],
  ) {
    super();
  }

  revise(
    serviceDay: string,
    orderId: string,
    lines: readonly PackingDueLine[],
    revisedBy: string,
  ): Promise<PackingRevisionOutcome> {
    this.trace.push(`packing:${serviceDay}`);
    this.revised.push({ day: serviceDay, orderId, lines, by: revisedBy });
    return Promise.resolve(this.outcome);
  }
}

/** La ligne d'encaissement recalée, notée. */
export class RecordingRevaluation extends AccountOrderRevaluation {
  readonly revalued: { orderId: string; amountCents: number }[] = [];

  constructor(private readonly trace: string[] = []) {
    super();
  }

  revalue(orderId: string, amountCents: number): Promise<void> {
    this.trace.push(`revalue:${String(amountCents)}`);
    this.revalued.push({ orderId, amountCents });
    return Promise.resolve();
  }
}

/** Un seul rôle, pour tout demandeur : membre (`orders`) ou étranger (`null`). */
export class OneRoleAccess extends OrderAccessReader {
  constructor(private readonly role: OrderRole | null) {
    super();
  }

  accessToOrder(): Promise<OrderRole | null> {
    return Promise.resolve(this.role);
  }
}

/** Le geste monté sur la scène, et ce qu'il laisse voir. */
export function reviseScene(
  order: RevisableOrder,
  options: {
    readonly clock?: FixedClock;
    readonly underLock?: RevisableOrder | null;
    readonly desk?: OrderRevisionOutcome;
    readonly packing?: PackingRevisionOutcome;
    readonly role?: OrderRole | null;
    readonly plans?: OrderPlanGate;
    readonly engagements?: AccountOrderEngagementReader;
    readonly catalogItems?: readonly UnsealedCatalogItem[];
    readonly shelf?: ShelfCircuit;
    /** Plan S1 : la carte encaissée — projets, paiements, restes. */
    readonly card?: CardRefundSetup;
    /** Les dépassements déjà consignés sur la commande. */
    readonly consigned?: readonly ItemLimitOverride[];
    /** La règle générale — par défaut aucune. */
    readonly cutoffs?: OrderCutoffsInForce;
  } = {},
) {
  const trace: string[] = [];
  const clock = options.clock ?? new FixedClock(NOW);
  const revisions = new InMemoryOrderRevisions(
    options.underLock === undefined ? order : options.underLock,
    trace,
  );
  const desk = new RecordingRevisionDesk(options.desk ?? "noted", trace);
  const packing = new RecordingPackingRevisionDesk(options.packing ?? "revised", trace);
  const notes = new RecordingDeliveryNoteFollowing();
  const revaluation = new RecordingRevaluation(trace);
  const durable = new RecordingDurable();
  const wall = new RevisionWall(
    new FixedRevisableOrders(order),
    new OneRoleAccess(options.role === undefined ? "orders" : options.role),
  );
  const revising = revisingAt(clock, {
    ...(options.plans === undefined ? {} : { plans: options.plans }),
    ...(options.engagements === undefined ? {} : { engagements: options.engagements }),
    ...(options.catalogItems === undefined ? {} : { catalogItems: options.catalogItems }),
    ...(options.shelf === undefined ? {} : { shelf: options.shelf }),
    ...(options.consigned === undefined ? {} : { consigned: options.consigned }),
    ...(options.cutoffs === undefined ? {} : { cutoffs: options.cutoffs }),
  });
  const overrides = new RecordedOverrides(trace);
  const recording = new OrderRevisionRecording(
    revising,
    revisions,
    new OrderWorkshopRevision(desk, packing),
    revaluation,
    notes,
    durable,
    clock,
  );
  const card = cardRefundOf(options.card ?? {}, trace);
  const handler = new ReviseOrderHandler(
    wall,
    revising,
    revisions,
    recording,
    card.service,
    overrides,
    new DirectUnitOfWork(),
    clock,
    new FixedIdGenerator("ovr"),
  );
  const asSeen = seenRevisions(wall, revising, clock);
  return {
    handler,
    asSeen,
    trace,
    revisions,
    recording,
    revising,
    desk,
    packing,
    notes,
    revaluation,
    durable,
    cardRefunds: card.refunds,
    overrides,
    wall,
  };
}
