import { InMemoryOfferedOptionGroups } from "../../../../catalog/infrastructure/in-memory-offered-option-groups.js";
import { orderPretaxCents } from "@lfd/money";
import { KnownInHousePayers } from "../../../../account/application/commands/__tests__/in-house-doubles.js";
import { FixedRecipients } from "./intake-doubles.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { ItemLimitOverrideRecorder } from "../../../domain/ports/item-limit-override.recorder.js";
import type { ItemLimitOverride } from "../../../domain/services/item-limit-overrides.js";
import { ItemLimitReasonRequiredError } from "../../../domain/errors/item-limit-override-errors.js";
import { FixedLineClassifications } from "../../../domain/ports/__tests__/line-classification-doubles.js";
import { OrderTotalChangedError } from "../../../domain/errors/order-total-changed.error.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedOrderPayers, ownPayers } from "./payer-doubles.js";
import { InMemoryProductCatalog } from "../../../../catalog/infrastructure/in-memory-product-catalog.js";
import type { AdminPlaceOrderPayload, PickupAddressView } from "@lfd/contracts";

import { zoneFees } from "../../../../delivery-zones/application/__tests__/delivery-zone-fee.doubles.js";
import { AppConfig } from "../../../../../platform/config/app-config.js";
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
import type { OrderToPlace } from "../../../domain/entities/order.js";
import {
  DeliveryClosedForAudienceError,
  AccountSettlementNotGrantedError,
  SuspendedCompanyAccountSettlementError,
  OrderCompanyNotFoundError,
  PastOrderCutoffError,
} from "../../../domain/errors/order-errors.js";
import {
  PublicBuyerAccountUnavailableError,
  PublicBuyerCardRefusedError,
} from "../../../domain/errors/public-buyer-errors.js";
import { OrderPlacedEvent } from "../../../domain/events/order-placed.event.js";
import {
  OrderGuardReader,
  type AccountSettlementStanding,
  type OrderCompanyStatus,
  type OrderRole,
} from "../../../domain/ports/order-guard.reader.js";
import { OrderRepository, type OrderProvenance } from "../../../domain/ports/order.repository.js";
import {
  PlannedColumnRecovery,
  type PlannedColumnRecoveryRequest,
} from "../../../../../recurring/channels/commerce/index.js";
import { PlannedColumnRecoveryUnwiredError } from "../../../domain/errors/planned-column-recovery-unwired.error.js";
import { type UnsealedCatalogItem } from "../../../../catalog/domain/ports/product-catalog.reader.js";
import {
  type DeliveryDefaults,
  DeliveryDefaultsReader,
  NO_DELIVERY_DEFAULTS,
} from "../../../domain/ports/delivery-defaults.reader.js";
import { PriceFloorReader } from "../../../../pricing/domain/ports/price-floor.reader.js";
import { VolumeLadderReader } from "../../../../pricing/domain/ports/volume-ladder.reader.js";
import { SkuVolumeReader } from "../../../../pricing/domain/ports/sku-volume.reader.js";
import { PriceRuleReader } from "../../../../pricing/domain/ports/price-rule.reader.js";
import { CompanyMercurialeReader } from "../../../../pricing/domain/ports/company-mercuriale.reader.js";
import { CartAdjustments } from "../../services/cart-adjustments.service.js";
import { CustomerAudiences } from "../../services/customer-audiences.service.js";
import { DeliveryAvailabilityReader } from "../../../../delivery-availability/domain/ports/delivery-availability.reader.js";
import { DEFAULT_DELIVERY_AVAILABILITY, type DeliveryAvailabilityView } from "@lfd/contracts";
import { OrderDrafting } from "../../services/order-drafting.service.js";
import { OrderOperations } from "../../services/order-operations.service.js";
import { noSaleOperations } from "../../../../catalog/application/__tests__/sale-operations-doubles.js";
import { OrderCutoffsInForce } from "../../../../order-cutoffs/domain/order-cutoffs-in-force.js";
import { deadlineOf } from "../../services/__tests__/order-deadline-of.js";
import { OrderCutoffWaiverGate } from "../../../domain/ports/order-cutoff-waiver.gate.js";
import { FixedDeliveryVat } from "./fixed-delivery-vat.js";
import { FixedSalesTerms } from "./fixed-sales-terms.js";
import { OrderPlanGate } from "../../services/order-plan-gate.service.js";
import { SameDayOrderClosedError } from "../../../domain/errors/same-day-order-closed.error.js";
import type { ShelfCircuit } from "../../services/shelf-circuit.service.js";
import { FixedShelfStock, shelfCircuitOf } from "../../services/__tests__/shelf-circuit-doubles.js";
import {
  ShelfSlotPastError,
  ShelfStockShortError,
  ShelfWithoutCreditRefusedError,
} from "../../../domain/errors/shelf-circuit-errors.js";
import {
  FixedClosedPlans,
  FixedSameDay,
  gateOf,
  openPlanGate,
  RecordingAdmissionDesk,
  FixedAwaitingPlans,
} from "./plan-doubles.js";
import { OrderLinePricing } from "../../services/order-line-pricing.service.js";
import { Pricer } from "../../../../pricing/application/pricer.js";
import { PricingMaterialsLoader } from "../../../../pricing/application/pricing-materials.loader.js";
import { VolumeCommitmentReader } from "../../../../pricing/domain/ports/volume-commitment.reader.js";
import { EstimateOrderForCustomerHandler } from "../../queries/estimate-order-for-customer.handler.js";
import { EstimateOrderForCustomerQuery } from "../../queries/estimate-order-for-customer.query.js";
import { OrderCutoffNotice } from "../../services/order-cutoff-notice.service.js";
import { RecordingShelfStockLock } from "../../../../resupply/application/__tests__/shelf-stock-doubles.js";
import { InHouseBuyerLinkRefusedError } from "../../../domain/errors/in-house-buyer-errors.js";
import {
  InHouseOfferNotStaffGrantableError,
  OfferNotPermittedError,
} from "../../../domain/errors/order-offer-errors.js";
import {
  CounterAccountSettlementNotGrantedError,
  CounterLinkSettlementRefusedError,
} from "../../../domain/errors/shelf-order-errors.js";
import { CustomerVolumeReader } from "../../../../pricing/domain/ports/customer-volume.reader.js";
import { UnboundedNegotiatedScope } from "../../services/__tests__/negotiated-scope.doubles.js";

/**
 * Aucun réglage d'adresse : tout ce que la commande porte y est donc un choix.
 * Les cas de préremplissage sont couverts par `agreed-fulfillment.spec` — ici on
 * exerce le handler, pas la règle de provenance.
 */
function noDeliveryDefaults(): DeliveryDefaultsReader {
  return { of: (): Promise<DeliveryDefaults> => Promise.resolve(NO_DELIVERY_DEFAULTS) };
}
import { PlaceOrderForCustomerCommand } from "../place-order-for-customer.command.js";
import { randomUUID } from "node:crypto";
import type { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { inMemoryIntents } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { IntentKeyReusedError } from "../../../../../platform/intent/intent-errors.js";
import { PlaceOrderForCustomerHandler } from "../place-order-for-customer.handler.js";
import { SeeingPlaceOrderForCustomerHandler, UNSEEN_TOTAL_CENTS } from "./seeing-total-handlers.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { CanonicalPriceHistoryReader } from "../../../../catalog/domain/ports/canonical-price-history.reader.js";
import { VIENNOISERIES } from "../../../../catalog/domain/__tests__/families.fixture.js";
import { ownPricingParties } from "../../../../pricing/application/__tests__/pricing-parties.doubles.js";
import { CommerceOrderPlacedFact } from "../../../../../delivery/channels/commerce/index.js";
import { RecordingDurable } from "./durable-doubles.js";
import { FixedCommitmentTerms } from "./commitment-doubles.js";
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
import { FixedZoneWindows } from "../../services/__tests__/zone-windows.doubles.js";
import type { CatalogPricing } from "../../../../catalog/domain/catalog-pricing.js";

/**
 * L'historique du tarif canonique — **jamais consulté ici** : ces cas ne posent
 * aucune question datée, donc la porte n'a rien à resceller. Il refuse plutôt
 * que de rendre un tarif : si un cas se mettait à relire le passé, il le dirait
 * au lieu de servir un prix d'aujourd'hui déguisé en prix d'alors.
 */
const noPriceHistory = new (class extends CanonicalPriceHistoryReader {
  pricingAt(): Promise<ReadonlyMap<string, CatalogPricing>> {
    return Promise.resolve(new Map());
  }
  startsAt(): Promise<Date | null> {
    return Promise.resolve(null);
  }
})();

/**
 * L'instant où les prix sont résolus. Une constante plutôt qu'un `new Date()` :
 * le service lit désormais l'horloge de la requête, et un test qui laisserait
 * le mur décider retomberait sur la bombe des fenêtres glissantes.
 */
const PRICED_AT = new Date("2026-01-15T09:00:00.000Z");

/**
 * Catalogue **sans règle tarifaire** : le comportement du système avant qu'une
 * seule règle n'existe. Ces suites éprouvent la commande, pas le prix — la
 * résolution a ses propres tests, purs et exhaustifs.
 */
/** Aucun tarif négocié : le client paie le catalogue, comme un visiteur. */
const noMercuriales: CompanyMercurialeReader = {
  liveFor: () => Promise.resolve(null),
  liveAsOf: () => Promise.resolve(null),
  // Les deux autres questions du port. Ces suites ne les posent pas, mais un
  // doublé partiel n'est pas le port : c'est ce que `tsconfig.test.json`
  // attrape et que ts-jest laisse passer.
  listFor: () => Promise.resolve([]),
  liveEverywhere: () => Promise.resolve([]),
};

const noPriceRules: PriceRuleReader = {
  listArchived: () => Promise.resolve([]),
  inScopes: () => Promise.resolve([]),
  // La relecture datée n'est pas le sujet de ces cas : même réponse.
  inScopesAt: () => Promise.resolve([]),
  candidatesFor: () => Promise.resolve([]),
  listAll: () => Promise.resolve([]),
};

/** Aucune limite posée : le prix sort du pipeline tel quel. */
const noPriceFloors: PriceFloorReader = {
  inScopes: () => Promise.resolve([]),
  // La relecture datée n'est pas le sujet de ces cas : même réponse.
  inScopesAt: () => Promise.resolve([]),
  candidatesFor: () => Promise.resolve([]),
  listAll: () => Promise.resolve([]),
};

/**
 * Aucune vente mesurée. Sans plancher dynamique conditionné au volume, ce port
 * n'est jamais appelé — le double existe pour que la construction reste possible,
 * pas parce que ces suites mesurent quoi que ce soit.
 */
const noSkuVolumes: SkuVolumeReader = { volumesFor: () => Promise.resolve(new Map()) };

/** Aucun barème de volume : ces cas mesurent autre chose. */
const noVolumeLadders: VolumeLadderReader = {
  inScopes: () => Promise.resolve([]),
  // La relecture datée n'est pas le sujet de ces cas : même réponse.
  inScopesAt: () => Promise.resolve([]),
  candidatesFor: () => Promise.resolve([]),
  listAll: () => Promise.resolve([]),
};

/**
 * **Aucun engagement de volume.** Le double le plus important du lot : sans lui,
 * le palier se jouerait sur un cumul lu ailleurs, et ces tests-ci ne parleraient
 * plus de ce qu'ils prétendent mesurer.
 */
const noCommitments: VolumeCommitmentReader = {
  liveFor: () => Promise.resolve([]),
  liveAsOf: () => Promise.resolve([]),
};

const noCustomerVolumes: CustomerVolumeReader = {
  volumesFor: () => Promise.resolve(new Map<string, number>()),
  committedVolumesFor: () => Promise.resolve(new Map<string, number>()),
};

const CATALOG: Record<string, UnsealedCatalogItem> = {
  "VIE-001": {
    sku: "VIE-001",
    name: "Croissant",
    unitPriceMillicents: 200_000,
    vatRate: 0,
    family: VIENNOISERIES,
    allergens: null,
    orderTimeLimit: null,
  },
};

const catalog = new InMemoryProductCatalog(Object.values(CATALOG));

const LABO: PickupAddressView = {
  id: "pickup_1",
  label: "Labo",
  ligne1: "5 rue du Four",
  ligne2: "",
  codePostal: "75002",
  ville: "Paris",
  pays: "France",
  discounts: { b2b: null, b2c: null },
  // Aucune heure déclarée : le point n'oppose alors rien à la tranche demandée.
  // Les cas d'ouverture sont couverts par `agreed-fulfillment.spec`.
  opening: { publicOpening: null, proPickup: null },
};

/**
 * Garde doublée. `roleOf` est appelée avec l'ACHETEUR : c'est tout l'objet du
 * mur de cette surface, et le double le capture pour qu'un test puisse vérifier
 * qu'on n'a pas interrogé le commercial par mégarde.
 */
function guard(
  role: OrderRole | null,
  status: OrderCompanyStatus | null = "active",
  onAccount: AccountSettlementStanding = "granted",
  asked: { userId: string | null } = { userId: null },
): OrderGuardReader {
  return {
    roleOf: (userId) => {
      asked.userId = userId;
      return Promise.resolve(role);
    },
    // La saisie de l'équipe lit l'acheteur par sa méthode à elle : même réponse.
    staffEntryRoleOf: (userId) => {
      asked.userId = userId;
      return Promise.resolve(role);
    },
    companyStatusOf: () => Promise.resolve(status),
    settlesOnAccount: () => Promise.resolve(onAccount),
    isPublicPayer: () => Promise.resolve(false),
  };
}

const pickups: PickupAddressRepository = {
  list: () => Promise.resolve([LABO]),
  resolve: () => Promise.resolve(LABO),
};

/** Aucune société n'a de point préféré : un retrait sans choix prend le seul point. */
const noPreferredPickup: PreferredPickupReader = {
  preferredPickupOf: () => Promise.resolve(null),
};

/** Le réglage de livraison ; par défaut, ligne absente = ouvert aux deux. */
function deliveryAvailability(
  view: DeliveryAvailabilityView = DEFAULT_DELIVERY_AVAILABILITY,
): DeliveryAvailabilityReader {
  return { current: () => Promise.resolve(view) };
}

const zones = zoneFees([]);

/** Ce que la passation demande au bloc `card-payment` en préparant le lien. */
interface CardPreparationRequest {
  readonly subjectType: string;
  readonly amountCents: number;
  readonly tag: string;
}

/** Le bloc `card-payment` doublé, côté passation (lot P0.c2) : sans réseau. */
class PreparingCardPayments extends CardPayments {
  constructor(
    private readonly sink: { intent: CardPreparationRequest | null; label?: CardPaymentLabel },
  ) {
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
      prepared: { account: "lfc-stripe", providerRef: "pi_1", amountCents },
      collection: {
        kind: "embedded",
        provider: "stripe",
        publishableKey: "pk_test_123",
        token: "pi_1_secret",
      },
    });
  }

  attach(_subject: unknown, prepared: PreparedCardPayment): Promise<AttachedCardPayment> {
    return Promise.resolve({ paymentId: "pay_1", providerRef: prepared.providerRef });
  }

  release(): Promise<void> {
    return Promise.resolve();
  }

  retrieve(): Promise<RetrievedCardPayment> {
    return Promise.reject(new Error("non utilisé"));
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

function payments(
  sink: { intent: CardPreparationRequest | null } = { intent: null },
): CardPayments {
  return new PreparingCardPayments(sink);
}

function repo(
  sink: { placed: OrderToPlace | null },
  seen: { provenance: OrderProvenance | undefined } = { provenance: undefined },
): OrderRepository {
  return {
    place: (order, provenance) => {
      seen.provenance = provenance;
      sink.placed = order.toPersistence();
      return Promise.resolve({ id: "order_1", orderNumber: "ORD-1" });
    },
    // `null` = aucune ligne n'a franchi. Ce spec n'éprouve pas le règlement :
    // c'est la valeur qui dit « rien à publier », pas un bouchon vide.
    markPaid: () => Promise.resolve(null),
    markPaymentFailed: () => Promise.resolve(null),
    markFulfilled: () => Promise.resolve(true),
    markReady: () => Promise.reject(new Error("non utilisé")),
    absorbIntoPlan: () => Promise.reject(new Error("non utilisé")),
    markAbandoned: () => Promise.reject(new Error("non utilisé")),
    failAtClosing: () => Promise.reject(new Error("non utilisé")),
  };
}

/** Une racine cliente configurée — le cas nominal du lien de règlement. */
class FakeConfig extends AppConfig {
  constructor(private readonly root: string | null) {
    super();
  }

  override clientBaseUrl(): string | null {
    return this.root;
  }
}

/** Le créneau que la commande a choisi — obligatoire depuis le 2026-10-14. */
const CHOSEN_WINDOW = { start: "07:00", end: "08:00" };
/**
 * Un créneau encore devant l'horloge de la scène (midi à Paris) : le
 * commercial ne prend pas sur la vitrine pour un créneau fini (plan
 * `documentation/limites-de-commande/jour-meme-sur-stock.md`).
 */
const AHEAD_WINDOW = { start: "16:00", end: "17:00" };

/**
 * Le TTC du panier par défaut. Donné EXPLICITEMENT là où une suite compte les
 * lectures : un payload « pas vu » ferait deux passages (`seeing-total-handlers.ts`).
 */
const DEFAULT_TOTAL_CENTS = 400;

function payload(over: Partial<AdminPlaceOrderPayload> = {}): AdminPlaceOrderPayload {
  return {
    expectedTotalCents: UNSEEN_TOTAL_CENTS,
    companyId: "c1",
    buyerUserId: "buyer_1",
    settlement: "account",
    fulfillmentMethod: "pickup",
    deliveryAddress: null,
    deliveryAddressId: null,
    pickupAddressId: null,
    requestedDeliveryDate: "2026-09-01",
    note: "",
    lines: [{ sku: "VIE-001", quantity: 2 }],
    // Le créneau est obligatoire à toute passation (Hugo, 2026-10-14). Les
    // points de ces suites n'ont pas d'heures déclarées : il n'y est pas jugé.
    requestedWindow: CHOSEN_WINDOW,
    ...over,
  };
}

interface HandlerOptions {
  readonly payments?: CardPayments;
  /** L'annuaire des payeurs ; absent : personne de connu. */
  readonly recipients?: FixedRecipients;
  readonly events?: RecordingPublisher;
  readonly clientBaseUrl?: string | null;
  readonly delivery?: DeliveryAvailabilityView;
  readonly payers?: FixedOrderPayers;
  readonly plans?: OrderPlanGate;
  readonly salesTerms?: FixedSalesTerms;
  readonly durable?: RecordingDurable;
  readonly shelf?: ShelfCircuit;
  readonly intents?: OncePerIntent;
  readonly cutoffs?: OrderCutoffsInForce;
  readonly catalog?: InMemoryProductCatalog;
  readonly overrides?: RecordingOverrides;
  readonly unitOfWork?: TrackingUnitOfWork;
  readonly inHouse?: KnownInHousePayers;
  readonly orders?: OrderRepository;
  readonly plannedColumns?: PlannedColumnRecovery;
}

/** Ce que le constructeur de la composition lit des options d'un cas. */
type DraftingOptions = Pick<
  HandlerOptions,
  "delivery" | "payers" | "plans" | "salesTerms" | "shelf" | "cutoffs" | "catalog" | "inHouse"
>;

/** La composition sur les doubles de ces suites — partagée par la passation et l'estimation. */
function draftingFor(guardDouble: OrderGuardReader, options: DraftingOptions = {}): OrderDrafting {
  return new OrderDrafting(
    new OrderLinePricing(
      options.catalog ?? catalog,
      // LA porte du prix, montée sur la seule séquence de chargement du dépôt.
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
      pickups,
      zones,
      deliveryAvailability(options.delivery),
      noPreferredPickup,
      pointDiscountPromotions(pickups),
      deliveryFeePromotions(),
    ),
    noDeliveryDefaults(),
    deadlineOf({
      cutoffs: options.cutoffs ?? noOrderCutoffs,
      catalog: options.catalog ?? catalog,
    }),
    new FixedClock(PRICED_AT),
    new CustomerAudiences(guardDouble),
    new OrderOperations(noSaleOperations(PRICED_AT)),
    options.payers ?? ownPayers(options.inHouse ?? null),
    new FixedDeliveryVat(),
    options.plans ?? openPlanGate(),
    options.salesTerms ?? new FixedSalesTerms(),
    new FixedLineClassifications(),
    options.shelf ?? shelfCircuitOf(options.plans ?? openPlanGate()),
    new FixedZoneWindows(),
  );
}

/** La même garde, pour un payeur organisme public (plan clients publics, P1b, B5). */
function asPublicPayer(base: OrderGuardReader): OrderGuardReader {
  return {
    roleOf: (userId, companyId) => base.roleOf(userId, companyId),
    staffEntryRoleOf: (userId, companyId) => base.staffEntryRoleOf(userId, companyId),
    companyStatusOf: (companyId) => base.companyStatusOf(companyId),
    settlesOnAccount: (companyId) => base.settlesOnAccount(companyId),
    isPublicPayer: () => Promise.resolve(true),
  };
}

function handler(
  guardDouble: OrderGuardReader,
  sink: { placed: OrderToPlace | null },
  options: HandlerOptions = {},
): PlaceOrderForCustomerHandler {
  // `in` et non `??` : `null` est une valeur que les tests passent EXPRÈS, et
  // `??` la remplacerait par le défaut — le test aurait alors vérifié le cas
  // nominal en croyant vérifier l'absence de racine.
  const clientBaseUrl =
    "clientBaseUrl" in options ? (options.clientBaseUrl ?? null) : "https://boutique.lfc.fr";
  return new SeeingPlaceOrderForCustomerHandler(
    guardDouble,
    draftingFor(guardDouble, options),
    options.orders ?? repo(sink),
    options.payments ?? payments(),
    options.events ?? new RecordingPublisher(),
    new FakeConfig(clientBaseUrl),
    noWaivers,
    new FixedClock(PRICED_AT),
    options.unitOfWork ?? { run: <T>(work: () => Promise<T>): Promise<T> => work() },
    options.durable ?? new RecordingDurable(),
    options.shelf ?? shelfCircuitOf(options.plans ?? openPlanGate()),
    options.intents ?? inMemoryIntents(),
    new FixedCommitmentTerms(),
    options.overrides ?? new RecordingOverrides(),
    new FixedIdGenerator("ovr"),
    options.recipients ?? new FixedRecipients(),
    undefined,
    undefined,
    options.plannedColumns,
  );
}

/** Une passation de l'équipe, sous une intention neuve à chaque appel. */
function placement(
  staffUserId: string,
  payload: AdminPlaceOrderPayload,
  intentKey: string = randomUUID(),
  exceedItemLimits = false,
  mayOffer = false,
): PlaceOrderForCustomerCommand {
  return new PlaceOrderForCustomerCommand(
    staffUserId,
    payload,
    intentKey,
    exceedItemLimits,
    mayOffer,
  );
}

/**
 * **Aucune règle d'heure limite** — le défaut de la plateforme, et donc le seul
 * état où ces spécifications-ci n'ont rien à voir avec le calendrier. Les refus
 * pour cause de limite dépassée s'éprouvent dans `order-cutoff-guard.spec.ts`
 * (la règle, pure) et dans `orders.e2e-spec.ts` (la porte HTTP).
 */
const noOrderCutoffs: OrderCutoffsInForce = { list: () => Promise.resolve([]) };

/**
 * **Aucune dérogation ouverte**, et rien à consommer : ces spécifications-ci ne
 * parlent pas d'heure limite. Le sujet s'éprouve dans `order-cutoff-guard.spec`
 * (la règle) et dans `order-cutoffs.e2e-spec` (la porte HTTP).
 */
/**
 * **Aucune surtaxe réglée** — l'état par défaut, et un état valable : rattraper
 * sans facturer est un choix. Ces spécifications ne parlent pas d'argent tardif.
 */

const noWaivers: OrderCutoffWaiverGate = {
  consume: () => Promise.resolve(),
};

describe("PlaceOrderForCustomerHandler — la langue", () => {
  it("n'enregistre aucune langue : l'écran du back-office ne dit rien du client (lot A3)", async () => {
    const sink = { placed: null as OrderToPlace | null };

    await handler(guard("orders", "active", "granted"), sink).execute(
      placement("staff_1", payload()),
    );

    expect(sink.placed?.locale).toBeNull();
  });
});

describe("PlaceOrderForCustomerHandler — d'où vient la saisie (Hugo, 2026-11-04)", () => {
  it("sans origine déclarée, la commande est prise par le commercial", async () => {
    const sink = { placed: null as OrderToPlace | null };

    await handler(guard("orders", "active", "granted"), sink).execute(
      placement("staff_1", payload()),
    );

    expect(sink.placed?.entryOrigin).toBe("commercial");
  });

  it("l'origine `counter` déclarée par l'écran est gardée", async () => {
    const sink = { placed: null as OrderToPlace | null };

    await handler(guard("orders", "active", "granted"), sink).execute(
      placement("staff_1", payload({ settlement: "account", entryOrigin: "counter" })),
    );

    expect(sink.placed?.entryOrigin).toBe("counter");
  });
});

describe("PlaceOrderForCustomerHandler — le mur", () => {
  it("vérifie l'appartenance de L'ACHETEUR, pas celle du commercial", async () => {
    // Le piège de cette surface : un commercial n'est membre d'aucune société
    // cliente. Vérifier son appartenance refuserait toutes les commandes ;
    // l'oublier les autoriserait toutes.
    const asked = { userId: null as string | null };
    const sink = { placed: null as OrderToPlace | null };

    await handler(guard("orders", "active", "granted", asked), sink).execute(
      placement("staff_1", payload()),
    );

    expect(asked.userId).toBe("buyer_1");
  });

  it("refuse par un 404 non-divulguant quand l'acheteur n'est pas membre", async () => {
    const sink = { placed: null as OrderToPlace | null };

    await expect(
      handler(guard(null), sink).execute(placement("staff_1", payload())),
    ).rejects.toBeInstanceOf(OrderCompanyNotFoundError);
    expect(sink.placed).toBeNull();
  });
});

/**
 * Lot O3 (`plan-reglages-commandes.md`, §8.3, Hugo 2026-10-14) : l'équipe
 * peut encore saisir pour une journée arrêtée — la commande est REÇUE, marquée
 * « hors plan », et le retirage du fournil la fera entrer.
 */
describe("PlaceOrderForCustomerHandler — l'arrêt du plan", () => {
  it("REÇOIT une journée au plan arrêté, marquée « hors plan » (§8.3)", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const day = payload().requestedDeliveryDate;
    const plans = gateOf(new FixedClosedPlans([day]), new RecordingAdmissionDesk([day]));

    await handler(guard("orders", "active", "granted"), sink, { plans }).execute(
      placement("staff_1", payload()),
    );

    expect(sink.placed?.placedOffPlan).toBe(true);
  });

  it("arrêté entre la composition et l'écriture : reçue hors plan, sous le verrou", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const day = payload().requestedDeliveryDate;
    const plans = gateOf(new FixedClosedPlans(), new RecordingAdmissionDesk([day]));

    await handler(guard("orders", "active", "granted"), sink, { plans }).execute(
      placement("staff_1", payload()),
    );

    expect(sink.placed?.placedOffPlan).toBe(true);
  });

  it("un plan ouvert : la commande n'est pas hors plan", async () => {
    const sink = { placed: null as OrderToPlace | null };

    await handler(guard("orders", "active", "granted"), sink).execute(
      placement("staff_1", payload()),
    );

    expect(sink.placed?.placedOffPlan).toBe(false);
  });

  it("le jour même fermé par le réglage refuse aussi l'équipe, plan ouvert", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const today = "2026-01-01";

    await expect(
      handler(guard("orders", "active", "granted"), sink).execute(
        placement("staff_1", payload({ requestedDeliveryDate: today })),
      ),
    ).rejects.toBeInstanceOf(SameDayOrderClosedError);
    expect(sink.placed).toBeNull();
  });

  it("le jour même, plan arrêté : l'équipe est reçue hors plan, le réglage ne s'y oppose pas", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const today = "2026-01-01";
    const plans = gateOf(new FixedClosedPlans([today]), new RecordingAdmissionDesk([today]));

    await handler(guard("orders", "active", "granted"), sink, { plans }).execute(
      placement("staff_1", payload({ requestedDeliveryDate: today })),
    );

    expect(sink.placed?.placedOffPlan).toBe(true);
  });

  it("tient la journée sous le verrou avant d'écrire la commande", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const writtenWhenHeld: boolean[] = [];
    const desk = new RecordingAdmissionDesk([], () => writtenWhenHeld.push(sink.placed !== null));

    await handler(guard("orders", "active", "granted"), sink, {
      plans: gateOf(new FixedClosedPlans(), desk),
    }).execute(placement("staff_1", payload()));

    expect(desk.held).toEqual([payload().requestedDeliveryDate]);
    expect(writtenWhenHeld).toEqual([false]);
  });
});

/**
 * **Le « Retrait immédiat » au serveur** (lot L4 du circuit du jour J,
 * `jour-meme-sur-stock.md`) : l'écran envoie `shelf`, la
 * commande est prise sur la vitrine — sans le verrou de la journée, sans
 * créneau à garder, et le pro sans crédit suit le réglage.
 */
describe("PlaceOrderForCustomerHandler — sur la vitrine (L4)", () => {
  const TODAY = "2026-01-01";
  const SITE = LABO.id;

  function shelfFor(
    plans: OrderPlanGate,
    over: { readonly left?: number; readonly sameDay?: FixedSameDay } = {},
  ): ShelfCircuit {
    return shelfCircuitOf(plans, {
      sameDay: over.sameDay ?? new FixedSameDay({ sameDayProAllowed: true }),
      stock: new FixedShelfStock().set(TODAY, SITE, [
        {
          sku: "VIE-001",
          label: "Croissant",
          saleUnit: "piece",
          receivedQuantity: 5,
          estimatedStock: over.left ?? 5,
        },
      ]),
    });
  }

  const shelfPayload = (over: Partial<AdminPlaceOrderPayload> = {}) =>
    payload({
      requestedDeliveryDate: TODAY,
      supply: "shelf",
      requestedWindow: AHEAD_WINDOW,
      ...over,
    });

  it("prise sur la vitrine, au compte, sans tenir la journée — plan arrêté ou non", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const desk = new RecordingAdmissionDesk([TODAY]);
    const plans = gateOf(new FixedClosedPlans([TODAY]), desk);

    await handler(guard("orders", "active", "granted"), sink, {
      plans,
      shelf: shelfFor(plans),
    }).execute(placement("staff_1", shelfPayload()));

    expect(sink.placed).toMatchObject({ supply: "shelf", placedOffPlan: false });
    expect(desk.held).toEqual([]);
  });

  it("passe même quand le réglage n'ouvre pas aujourd'hui aux pros : le comptoir est le recours", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const plans = gateOf();

    await handler(guard("orders", "active", "granted"), sink, {
      plans,
      shelf: shelfFor(plans, { sameDay: new FixedSameDay({ sameDayPublicAllowed: true }) }),
    }).execute(placement("staff_1", shelfPayload()));

    expect(sink.placed).toMatchObject({ supply: "shelf" });
  });

  it("le commercial ne prend pas sur la vitrine pour un créneau déjà fini", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const plans = gateOf();

    await expect(
      handler(guard("orders", "active", "granted"), sink, {
        plans,
        shelf: shelfFor(plans),
      }).execute(placement("staff_1", shelfPayload({ requestedWindow: CHOSEN_WINDOW }))),
    ).rejects.toBeInstanceOf(ShelfSlotPastError);
    expect(sink.placed).toBeNull();
  });

  it("le comptoir, lui, prend sur la vitrine quelle que soit l'heure : le client est là", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const plans = gateOf();

    await handler(guard("orders", "active", "granted"), sink, {
      plans,
      shelf: shelfFor(plans),
    }).execute(
      placement(
        "staff_1",
        shelfPayload({
          requestedWindow: CHOSEN_WINDOW,
          entryShortcut: "immediate_pickup",
          settlement: "account",
        }),
      ),
    );

    expect(sink.placed).toMatchObject({ supply: "shelf", entryOrigin: "counter" });
  });

  it("refusée au-delà du reste", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const plans = gateOf();

    await expect(
      handler(guard("orders", "active", "granted"), sink, {
        plans,
        shelf: shelfFor(plans, { left: 1 }),
      }).execute(placement("staff_1", shelfPayload())),
    ).rejects.toBeInstanceOf(ShelfStockShortError);
    expect(sink.placed).toBeNull();
  });

  /**
   * Régression : le « Retrait immédiat » du comptoir acceptait un lien de
   * règlement, crédit ou pas (E4, Hugo, 2026-11-03) ; au comptoir, la saisie
   * se règle au compte seulement.
   */
  it("au comptoir, le lien de règlement est refusé même avec un crédit, sans intention", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const intents = { intent: null as CardPreparationRequest | null };
    const plans = gateOf();

    await expect(
      handler(guard("orders", "active", "granted"), sink, {
        plans,
        shelf: shelfFor(plans),
        payments: payments(intents),
      }).execute(
        placement(
          "staff_1",
          shelfPayload({ settlement: "link", entryShortcut: "immediate_pickup" }),
        ),
      ),
    ).rejects.toBeInstanceOf(CounterLinkSettlementRefusedError);
    expect(intents.intent).toBeNull();
    expect(sink.placed).toBeNull();
  });

  /**
   * Régression : au comptoir, une société SUSPENDUE qui tentait le lien
   * recevait « Choisissez « Au compte » », qui la refusait à son tour
   * (Hugo, 2026-11-03) ; le refus du lien dit désormais la cause réelle.
   */
  it("au comptoir, le lien d'une société suspendue nomme la suspension, pas « Au compte »", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const plans = gateOf();

    const refusal = handler(guard("orders", "suspended", "granted"), sink, {
      plans,
      shelf: shelfFor(plans),
    }).execute(
      placement("staff_1", shelfPayload({ settlement: "link", entryShortcut: "immediate_pickup" })),
    );

    await expect(refusal).rejects.toMatchObject({
      code: "orders.counter.company_suspended",
    });
    await expect(refusal).rejects.toBeInstanceOf(CounterAccountSettlementNotGrantedError);
    expect(sink.placed).toBeNull();
  });

  it("au comptoir, le lien d'une société active sans crédit garde le message du lien", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const plans = gateOf();

    await expect(
      handler(guard("orders", "active", "none"), sink, {
        plans,
        shelf: shelfFor(plans),
      }).execute(
        placement(
          "staff_1",
          shelfPayload({ settlement: "link", entryShortcut: "immediate_pickup" }),
        ),
      ),
    ).rejects.toBeInstanceOf(CounterLinkSettlementRefusedError);
    expect(sink.placed).toBeNull();
  });

  it("au comptoir, au compte : le « Retrait immédiat » passe", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const plans = gateOf();

    await handler(guard("orders", "active", "granted"), sink, {
      plans,
      shelf: shelfFor(plans),
    }).execute(
      placement(
        "staff_1",
        shelfPayload({ settlement: "account", entryShortcut: "immediate_pickup" }),
      ),
    );

    // Le raccourci n'existe qu'au comptoir : l'origine gardée le dit (2026-11-04).
    expect(sink.placed).toMatchObject({
      supply: "shelf",
      entryShortcut: "immediate_pickup",
      entryOrigin: "counter",
    });
  });

  it("un pro sans crédit, réglage « refuser » : le lien de paiement est refusé, sans intention", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const intents = { intent: null as CardPreparationRequest | null };
    const plans = gateOf();

    await expect(
      handler(guard("orders", "active", "none"), sink, {
        plans,
        payments: payments(intents),
        shelf: shelfFor(plans),
      }).execute(placement("staff_1", shelfPayload({ settlement: "link" }))),
    ).rejects.toBeInstanceOf(ShelfWithoutCreditRefusedError);
    expect(intents.intent).toBeNull();
  });

  it("un pro sans crédit, réglage « lien de paiement » : la commande attend son règlement", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const plans = gateOf();
    const sameDay = new FixedSameDay({
      sameDayProAllowed: true,
      sameDayProWithoutCredit: "payment_link",
    });

    const result = await handler(guard("orders", "active", "none"), sink, {
      plans,
      shelf: shelfFor(plans, { sameDay }),
    }).execute(placement("staff_1", shelfPayload({ settlement: "link" })));

    expect(sink.placed).toMatchObject({ supply: "shelf", paymentStatus: "pending" });
    expect(result.paymentUrl).toBeDefined();
  });
});

/**
 * Plan `remise-et-livraison-par-clientele`, Q1 (Hugo, 2026-09-15) : le staff ne
 * livre pas quand la livraison est fermée au B2B — même règle pour tous.
 */
describe("PlaceOrderForCustomerHandler — la livraison par clientèle", () => {
  it("refuse le coursier pour une société active quand la livraison est fermée aux pros", async () => {
    const sink = { placed: null as OrderToPlace | null };

    await expect(
      handler(guard("orders"), sink, {
        delivery: { ...DEFAULT_DELIVERY_AVAILABILITY, openToB2b: false },
      }).execute(
        placement(
          "staff_1",
          payload({
            fulfillmentMethod: "delivery",
            pickupAddressId: null,
            deliveryAddress: {
              label: "",
              ligne1: "12 rue du Test",
              ligne2: "",
              codePostal: "73150",
              ville: "Val d'Isère",
              pays: "France",
            },
          }),
        ),
      ),
    ).rejects.toBeInstanceOf(DeliveryClosedForAudienceError);
    expect(sink.placed).toBeNull();
  });
});

describe("PlaceOrderForCustomerHandler — la trace", () => {
  it("porte la commande au nom du client ET marque qui l'a saisie", async () => {
    const sink = { placed: null as OrderToPlace | null };

    await handler(guard("orders"), sink).execute(placement("staff_1", payload()));

    expect(sink.placed).toMatchObject({
      companyId: "c1",
      placedByUserId: "buyer_1",
      placedByStaffId: "staff_1",
    });
  });

  /** 2026-10-07 : la livraison l'apprenait par un appel en mémoire, perdu à un redémarrage. */
  it("écrit le fait durable « commande passée » pour la livraison", async () => {
    const durable = new RecordingDurable();
    const sink = { placed: null as OrderToPlace | null };

    const placed = await handler(guard("orders"), sink, { durable }).execute(
      placement("staff_1", payload()),
    );

    expect(durable.facts).toEqual([new CommerceOrderPlacedFact(placed.id).durableFact()]);
  });

  it("publie l'événement au nom de l'ACHETEUR — le journal compte des clients", async () => {
    const events = new RecordingPublisher();
    const sink = { placed: null as OrderToPlace | null };

    await handler(guard("orders"), sink, { events }).execute(placement("staff_1", payload()));

    const [event] = events.published;
    expect(event).toBeInstanceOf(OrderPlacedEvent);
    expect((event as OrderPlacedEvent).placedByUserId).toBe("buyer_1");
  });
});

describe("PlaceOrderForCustomerHandler — le règlement", () => {
  it("au compte : rien à encaisser quand le crédit est accordé", async () => {
    const intents = { intent: null as CardPreparationRequest | null };
    const sink = { placed: null as OrderToPlace | null };

    const result = await handler(guard("orders", "active", "granted"), sink, {
      payments: payments(intents),
    }).execute(placement("staff_1", payload({ settlement: "account" })));

    expect(sink.placed?.paymentStatus).toBe("not_required");
    expect(intents.intent).toBeNull();
    expect(result.paymentUrl).toBeUndefined();
  });

  it("REFUSE le compte à une société sans crédit — le mur de cette surface", async () => {
    // Sans ce refus, un écran de back-office suffirait à accorder un délai de
    // paiement que personne n'a négocié.
    const sink = { placed: null as OrderToPlace | null };

    await expect(
      handler(guard("orders", "active", "none"), sink).execute(
        placement("staff_1", payload({ settlement: "account" })),
      ),
    ).rejects.toBeInstanceOf(AccountSettlementNotGrantedError);
    expect(sink.placed).toBeNull();
  });

  it("REFUSE le compte à une société dont le prélèvement est BLOQUÉ, en le disant", async () => {
    // Plan « blocage du prélèvement », §1 : le crédit est accordé, la
    // comptabilité l'a suspendu — le back-office ne passe pas outre.
    const sink = { placed: null as OrderToPlace | null };

    const refusal = handler(guard("orders", "active", "blocked"), sink).execute(
      placement("staff_1", payload({ settlement: "account" })),
    );

    await expect(refusal).rejects.toBeInstanceOf(AccountSettlementNotGrantedError);
    await expect(refusal).rejects.toThrow(/suspendu/u);
    expect(sink.placed).toBeNull();
  });

  it("REFUSE le lien de paiement à un organisme public (P1b, B5)", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const intents = { intent: null as CardPreparationRequest | null };
    const publicGuard = asPublicPayer(guard("orders"));

    await expect(
      handler(publicGuard, sink, { payments: payments(intents) }).execute(
        placement("staff_1", payload({ settlement: "link" })),
      ),
    ).rejects.toBeInstanceOf(PublicBuyerCardRefusedError);
    expect(sink.placed).toBeNull();
    expect(intents.intent).toBeNull();
  });

  it("REFUSE le compte d'un organisme public suspendu, sans proposer la carte", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const publicGuard = asPublicPayer(guard("orders", "suspended", "granted"));

    const refusal = handler(publicGuard, sink).execute(
      placement("staff_1", payload({ settlement: "account" })),
    );

    await expect(refusal).rejects.toBeInstanceOf(PublicBuyerAccountUnavailableError);
    await expect(refusal).rejects.toThrow(/ne peut pas payer par carte/u);
    expect(sink.placed).toBeNull();
  });

  it("REFUSE aussi le compte à une société non active", async () => {
    const sink = { placed: null as OrderToPlace | null };

    await expect(
      handler(guard("orders", "pending", "granted"), sink).execute(
        placement("staff_1", payload({ settlement: "account" })),
      ),
    ).rejects.toBeInstanceOf(AccountSettlementNotGrantedError);
  });

  it("lien : crée l'intention sur le total et rend l'adresse à transmettre", async () => {
    const intents = { intent: null as CardPreparationRequest | null };
    const sink = { placed: null as OrderToPlace | null };

    const result = await handler(guard("orders"), sink, { payments: payments(intents) }).execute(
      placement("staff_1", payload({ settlement: "link" })),
    );

    expect(intents.intent).toEqual({ subjectType: "order", amountCents: 400, tag: "c1" });
    expect(sink.placed?.paymentStatus).toBe("pending");
    expect(result.paymentUrl).toBe("https://boutique.lfc.fr/reglement/order_1");
  });

  it("lien : libelle l'intention « saisie staff », le client de la commande en payeur (D5)", async () => {
    const intents: { intent: CardPreparationRequest | null; label?: CardPaymentLabel } = {
      intent: null,
    };
    const sink = { placed: null as OrderToPlace | null };

    await handler(guard("orders"), sink, {
      payments: payments(intents),
      recipients: new FixedRecipients({ buyer_1: "buyer@example.test" }),
    }).execute(placement("staff_1", payload({ settlement: "link" })));

    expect(intents.label).toEqual({
      description: "LFD · La Folie Coffee saisie staff · paiement",
      metadata: { app: "la-folie-coffee", channel: "staff", kind: "first" },
      payer: { userId: "buyer_1", name: "Client", email: "buyer@example.test" },
    });
  });

  it("lien SANS racine cliente configurée : la commande passe, sans lien", async () => {
    // On préfère « pas de lien » à une URL inventée : le commercial le dit au
    // client plutôt que de lui dicter une adresse qui ne mène nulle part.
    const sink = { placed: null as OrderToPlace | null };

    const result = await handler(guard("orders"), sink, { clientBaseUrl: null }).execute(
      placement("staff_1", payload({ settlement: "link" })),
    );

    expect(sink.placed?.paymentStatus).toBe("pending");
    expect(result.paymentUrl).toBeUndefined();
  });

  it("le lien ne demande pas un règlement quand il n'y a rien à encaisser", async () => {
    const intents = { intent: null as CardPreparationRequest | null };
    const sink = { placed: null as OrderToPlace | null };

    // Une remise de retrait qui ramène le total à zéro n'existe pas au seed ;
    // on passe par un catalogue à prix nul, seul moyen d'atteindre ce total.
    const gratuit = new InMemoryProductCatalog([
      {
        sku: "VIE-001",
        name: "Croissant offert",
        unitPriceMillicents: 0,
        vatRate: 0,
        family: VIENNOISERIES,
        allergens: null,
        orderTimeLimit: null,
      },
    ]);
    const free = new SeeingPlaceOrderForCustomerHandler(
      guard("orders"),
      new OrderDrafting(
        new OrderLinePricing(
          gratuit,
          // LA porte du prix, montée sur la seule séquence de chargement du dépôt.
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
          pickups,
          zones,
          deliveryAvailability(),
          noPreferredPickup,
          pointDiscountPromotions(pickups),
          deliveryFeePromotions(),
        ),
        noDeliveryDefaults(),
        deadlineOf({
          cutoffs: noOrderCutoffs,
          catalog: catalog,
        }),
        new FixedClock(PRICED_AT),
        new CustomerAudiences(guard("orders")),
        new OrderOperations(noSaleOperations(PRICED_AT)),
        ownPayers(),
        new FixedDeliveryVat(),
        openPlanGate(),
        new FixedSalesTerms(),
        new FixedLineClassifications(),
        shelfCircuitOf(openPlanGate()),
        new FixedZoneWindows(),
      ),
      repo(sink),
      payments(intents),
      new RecordingPublisher(),
      new FakeConfig("https://boutique.lfc.fr"),
      noWaivers,
      new FixedClock(PRICED_AT),
      { run: <T>(work: () => Promise<T>): Promise<T> => work() },
      new RecordingDurable(),
      shelfCircuitOf(openPlanGate()),
      inMemoryIntents(),
      new FixedCommitmentTerms(),
      new RecordingOverrides(),
      new FixedIdGenerator("ovr"),
      new FixedRecipients(),
    );

    const result = await free.execute(placement("staff_1", payload({ settlement: "link" })));

    expect(intents.intent).toBeNull();
    expect(sink.placed?.paymentStatus).toBe("not_required");
    expect(result.paymentUrl).toBeUndefined();
  });
});

/**
 * S4 (`sous-comptes.md` §2.3, T44) : la saisie staff copie le payeur et
 * lit les termes du PAYEUR, comme le client — c'est la même règle
 * (`accountStanding`), écrite une fois.
 */
describe("PlaceOrderForCustomerHandler — un site facturé à son principal", () => {
  const payers = new FixedOrderPayers(
    new Map([
      [
        "c1",
        {
          companyId: "c1",
          companyName: "Chalet Edelweiss",
          groupWithoutDelivery: false,
          billingFollow: {
            payerId: "alpes",
            payerName: "Alpes Chalets",
            payerStatus: "active",
            payerInHouse: false,
          },
          principalId: "alpes",
          followsPricing: false,
          inHouse: false,
        },
      ],
    ]),
  );

  it("passe au compte sur le crédit du principal, et le copie sur la commande", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const asked: string[] = [];
    const payerGuard: OrderGuardReader = {
      roleOf: () => Promise.resolve("orders"),
      staffEntryRoleOf: () => Promise.resolve("orders"),
      companyStatusOf: () => Promise.resolve("active"),
      settlesOnAccount: (companyId) => {
        asked.push(companyId);
        return Promise.resolve(companyId === "alpes" ? "granted" : "none");
      },
      isPublicPayer: () => Promise.resolve(false),
    };

    await handler(payerGuard, sink, { payers }).execute(
      placement("staff_1", payload({ settlement: "account" })),
    );

    expect(sink.placed?.billedCompanyId).toBe("alpes");
    expect(sink.placed?.paymentStatus).toBe("not_required");
    expect(asked).toEqual(["alpes"]);
  });
});

/**
 * Les CGV figées sur une saisie de l'équipe (plan
 * `legal/cgv-par-audience.md`, « La version sur la commande ») — celles de l'audience du CLIENT,
 * pas du commercial. L'écran les dira « applicables », pas « acceptées ».
 */
describe("PlaceOrderForCustomerHandler — les CGV en vigueur", () => {
  it("une société active porte les CGV pro", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const salesTerms = new FixedSalesTerms({ salesTermsPro: { revision: 2, fileId: "ldf_pro_9" } });

    await handler(guard("orders", "active", "granted"), sink, { salesTerms }).execute(
      placement("staff_1", payload({ expectedTotalCents: DEFAULT_TOTAL_CENTS })),
    );

    expect(sink.placed?.salesTerms).toEqual({
      document: "salesTermsPro",
      revision: 2,
      fileId: "ldf_pro_9",
    });
    expect(sink.placed?.placedByStaffId).toBe("staff_1");
    // La saisie de l'équipe porte un membre de société : un compte (L1).
    expect(sink.placed?.buyerKind).toBe("registered");
  });

  /** C2″ : une société en attente est pro (Hugo, 2026-11-05) et en porte les CGV. */
  it("une société en attente porte les CGV pro (C2″)", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const salesTerms = new FixedSalesTerms();

    // Par lien de paiement : une société en attente n'a pas de compte.
    await handler(guard("orders", "pending", "granted"), sink, { salesTerms }).execute(
      placement(
        "staff_1",
        payload({ settlement: "link", expectedTotalCents: DEFAULT_TOTAL_CENTS }),
      ),
    );

    expect(salesTerms.asked).toEqual(["salesTermsPro"]);
    expect(sink.placed?.salesTerms).toEqual({
      document: "salesTermsPro",
      revision: null,
      fileId: null,
    });
  });
});

/**
 * **L'estimation de la saisie** (`EstimateOrderForCustomerHandler`, plan
 * `documentation/commandes/passation/commande-passee-par-l-equipe.md`, § 8) : la même
 * préparation que la passation, lue sans être écrite. Ici, dans la suite de
 * la passation, parce que c'est la parité avec elle qu'on éprouve.
 */
describe("EstimateOrderForCustomerHandler", () => {
  const TODAY = "2026-01-01";

  function estimator(
    guardDouble: OrderGuardReader,
    options: HandlerOptions = {},
  ): EstimateOrderForCustomerHandler {
    const plans = options.plans ?? openPlanGate();
    const shelf = options.shelf ?? shelfCircuitOf(plans);
    return new EstimateOrderForCustomerHandler(
      guardDouble,
      draftingFor(guardDouble, { ...options, plans, shelf }),
      shelf,
      new OrderCutoffNotice(
        deadlineOf({
          cutoffs: options.cutoffs ?? noOrderCutoffs,
          catalog: options.catalog ?? catalog,
        }),
        new FixedClock(PRICED_AT),
        new FixedAwaitingPlans(),
      ),
    );
  }

  function shelfWith(
    plans: OrderPlanGate,
    left: number,
    lock: RecordingShelfStockLock,
  ): ShelfCircuit {
    return shelfCircuitOf(plans, {
      sameDay: new FixedSameDay({ sameDayProAllowed: true }),
      lock,
      stock: new FixedShelfStock().set(TODAY, LABO.id, [
        {
          sku: "VIE-001",
          label: "Croissant",
          saleUnit: "piece",
          receivedQuantity: 5,
          estimatedStock: left,
        },
      ]),
    });
  }

  it("rend les montants que la passation écrit, au centime", async () => {
    const sink = { placed: null as OrderToPlace | null };
    await handler(guard("orders"), sink).execute(placement("staff_1", payload()));

    const estimate = await estimator(guard("orders")).execute(
      new EstimateOrderForCustomerQuery("staff_1", payload(), false),
    );

    expect(estimate.refusal).toBeNull();
    expect(estimate.amounts).toMatchObject({
      subtotalCents: sink.placed?.subtotalCents,
      discountCents: sink.placed?.discountCents,
      deliveryFeeCents: sink.placed?.deliveryFeeCents,
      vatCents: sink.placed?.vatCents,
      totalCents: sink.placed?.totalCents,
    });
  });

  /** Plan L6 : le HT de l'estimation est la règle du bon sur la commande qu'elle compose. */
  it("porte le HT du bon, par la règle qui l'imprime", async () => {
    const sink = { placed: null as OrderToPlace | null };
    await handler(guard("orders"), sink).execute(placement("staff_1", payload()));
    const placed = sink.placed;
    if (placed === null) {
      throw new Error("la passation n'a rien composé");
    }

    const estimate = await estimator(guard("orders")).execute(
      new EstimateOrderForCustomerQuery("staff_1", payload(), false),
    );

    expect(estimate.amounts?.pretaxCents).toBe(orderPretaxCents(placed));
  });

  // Elle ne reçoit ni dépôt, ni passerelle de paiement, ni publieur : écrire
  // lui est inexprimable. Reste le verrou de la vitrine, qu'elle pourrait prendre.
  it("ne prend pas le verrou de la vitrine", async () => {
    const lock = new RecordingShelfStockLock();
    const plans = openPlanGate();

    await estimator(guard("orders"), { plans, shelf: shelfWith(plans, 5, lock) }).execute(
      new EstimateOrderForCustomerQuery(
        "staff_1",
        payload({ requestedDeliveryDate: TODAY, supply: "shelf", requestedWindow: AHEAD_WINDOW }),
        false,
      ),
    );

    expect(lock.taken).toEqual([]);
  });

  it("passe outre avec le droit sans exiger de motif, et annonce la limite passée", async () => {
    const estimate = await estimator(guard("orders"), {
      cutoffs: GENERAL_RULE,
      catalog: PASSABLE_CATALOG,
    }).execute(
      new EstimateOrderForCustomerQuery(
        "staff_1",
        payload({ requestedDeliveryDate: SERVICE_DAY, lines: [{ sku: "LEV-001", quantity: 1 }] }),
        true,
      ),
    );

    expect(estimate.refusal).toBeNull();
    expect(estimate.amounts?.totalCents).toBeGreaterThan(0);
    expect(estimate.cutoff?.exceeded.map((passed) => passed.sku)).toEqual(["LEV-001"]);
    expect(estimate.cutoff?.closedByItemLimit).toEqual([{ sku: "LEV-001", exceedable: true }]);
  });

  it("refuse sans le droit, et dit la ligne non dépassable", async () => {
    const estimate = await estimator(guard("orders"), {
      cutoffs: GENERAL_RULE,
      catalog: PASSABLE_CATALOG,
    }).execute(
      new EstimateOrderForCustomerQuery(
        "staff_1",
        payload({ requestedDeliveryDate: SERVICE_DAY, lines: [{ sku: "LEV-001", quantity: 1 }] }),
        false,
      ),
    );

    expect(estimate.refusal?.code).toBe("orders.cutoff.past");
    expect(estimate.cutoff?.closedByItemLimit).toEqual([{ sku: "LEV-001", exceedable: false }]);
  });

  it("rend le refus de la composition avec les mots de la passation, sans montants", async () => {
    const delivered = payload({
      fulfillmentMethod: "delivery",
      pickupAddressId: null,
      deliveryAddress: {
        label: "",
        ligne1: "12 rue du Test",
        ligne2: "",
        codePostal: "73150",
        ville: "Val d'Isère",
        pays: "France",
      },
    });
    const estimate = await estimator(guard("orders"), {
      delivery: { ...DEFAULT_DELIVERY_AVAILABILITY, openToB2b: false },
    }).execute(new EstimateOrderForCustomerQuery("staff_1", delivered, false));

    expect(estimate.amounts).toBeNull();
    expect(estimate.refusal?.code).toBe(new DeliveryClosedForAudienceError().code);
  });

  it("🔴 refuse la livraison offerte sans le droit, dès l'estimation", async () => {
    await expect(
      estimator(guard("orders")).execute(
        new EstimateOrderForCustomerQuery("staff_1", payload({ offerDelivery: true }), false),
      ),
    ).rejects.toBeInstanceOf(OfferNotPermittedError);
  });

  it("refuse le lien de règlement au comptoir, comme la passation (E4)", async () => {
    const estimate = await estimator(guard("orders")).execute(
      new EstimateOrderForCustomerQuery(
        "staff_1",
        payload({
          settlement: "link",
          requestedDeliveryDate: TODAY,
          supply: "shelf",
          entryShortcut: "immediate_pickup",
        }),
        false,
      ),
    );

    expect(estimate.refusal?.code).toBe(new CounterLinkSettlementRefusedError().code);
  });

  it("garde le mur : un acheteur qui n'est pas membre reste une 404, jamais un refus rendu", async () => {
    await expect(
      estimator(guard(null)).execute(
        new EstimateOrderForCustomerQuery("staff_1", payload(), false),
      ),
    ).rejects.toBeInstanceOf(OrderCompanyNotFoundError);
  });

  it("avertit, sans verrou, que le reste en vitrine ne couvre plus le panier", async () => {
    const lock = new RecordingShelfStockLock();
    const plans = openPlanGate();

    const estimate = await estimator(guard("orders"), {
      plans,
      shelf: shelfWith(plans, 1, lock),
    }).execute(
      new EstimateOrderForCustomerQuery(
        "staff_1",
        payload({ requestedDeliveryDate: TODAY, supply: "shelf", requestedWindow: AHEAD_WINDOW }),
        false,
      ),
    );

    expect(estimate.refusal).toBeNull();
    expect(estimate.amounts).not.toBeNull();
    expect(estimate.warnings.map((warning) => warning.code)).toEqual(["orders.shelf.stock_short"]);
    expect(lock.taken).toEqual([]);
  });

  it("avertit qu'une société sans crédit ne règle pas au compte, par le refus de la passation", async () => {
    const estimate = await estimator(guard("orders", "active", "none")).execute(
      new EstimateOrderForCustomerQuery("staff_1", payload({ settlement: "account" }), false),
    );

    expect(estimate.amounts).not.toBeNull();
    expect(estimate.warnings).toEqual([
      {
        code: new AccountSettlementNotGrantedError().code,
        message: new AccountSettlementNotGrantedError().message,
      },
    ]);
  });

  /**
   * Régression : une commande PROGRAMMÉE saisie au comptoir n'envoyait rien
   * qui la distingue, et l'estimation annonçait un lien de règlement que le
   * comptoir n'admet pas (E4 étendu, Hugo, 2026-11-03).
   */
  it("au comptoir, une commande programmée avec un lien : le refus de la passation", async () => {
    const estimate = await estimator(guard("orders", "active", "granted")).execute(
      new EstimateOrderForCustomerQuery(
        "staff_1",
        payload({ settlement: "link", entryOrigin: "counter" }),
        false,
      ),
    );

    expect(estimate.refusal?.code).toBe(new CounterLinkSettlementRefusedError().code);
  });

  it("au comptoir, sans paiement différé : l'avertissement dit la cause du comptoir", async () => {
    const estimate = await estimator(guard("orders", "active", "none")).execute(
      new EstimateOrderForCustomerQuery(
        "staff_1",
        payload({ settlement: "account", entryOrigin: "counter" }),
        false,
      ),
    );

    const refusal = new CounterAccountSettlementNotGrantedError("terms_not_granted");
    expect(estimate.warnings).toEqual([{ code: refusal.code, message: refusal.message }]);
  });
});

describe("PlaceOrderForCustomerHandler — au comptoir, hors vitrine (E4 étendu)", () => {
  /**
   * Régression : seul le « Retrait immédiat » refusait le lien ; une commande
   * programmée ouverte au comptoir l'acceptait (Hugo, 2026-11-03).
   */
  it("une commande PROGRAMMÉE au comptoir avec un lien est refusée, sans intention", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const intents = { intent: null as CardPreparationRequest | null };

    await expect(
      handler(guard("orders", "active", "granted"), sink, { payments: payments(intents) }).execute(
        placement("staff_1", payload({ settlement: "link", entryOrigin: "counter" })),
      ),
    ).rejects.toBeInstanceOf(CounterLinkSettlementRefusedError);
    expect(intents.intent).toBeNull();
    expect(sink.placed).toBeNull();
  });

  it("hors comptoir, la même commande programmée avec un lien passe", async () => {
    const sink = { placed: null as OrderToPlace | null };

    const result = await handler(guard("orders", "active", "granted"), sink).execute(
      placement("staff_1", payload({ settlement: "link" })),
    );

    expect(result.paymentUrl).toBeDefined();
  });

  it.each([
    // É18 (2026-11-03) : la suspendue se disait « pas actif… tant que son compte n'est pas activé ».
    [
      "suspended",
      "granted",
      "company_suspended",
      /est suspendu : il commande à son tarif, mais réglé immédiatement/u,
    ],
    ["pending", "granted", "company_inactive", /n'est pas actif/u],
    ["active", "none", "terms_not_granted", /paiement différé n'est pas ouvert/u],
    ["active", "blocked", "direct_debit_blocked", /suspendu par la comptabilité/u],
  ] as const)(
    "au compte, société %s / crédit %s : refusé pour la cause %s",
    async (status, standing, reason, words) => {
      const sink = { placed: null as OrderToPlace | null };

      const refusal = handler(guard("orders", status, standing), sink).execute(
        placement("staff_1", payload({ settlement: "account", entryOrigin: "counter" })),
      );

      await expect(refusal).rejects.toMatchObject({ reason, code: `orders.counter.${reason}` });
      await expect(refusal).rejects.toThrow(words);
      expect(sink.placed).toBeNull();
    },
  );

  /**
   * Régression É18 (2026-11-03) : une société suspendue était refusée au compte
   * « faute de crédit » — un crédit accordé la laissait même passer au compte,
   * là où son client, dans son espace, ne règle qu'immédiatement (lot P0).
   */
  it("hors comptoir, une société suspendue au crédit accordé est refusée au compte, pour sa suspension", async () => {
    const sink = { placed: null as OrderToPlace | null };

    const refusal = handler(guard("orders", "suspended", "granted"), sink).execute(
      placement("staff_1", payload({ settlement: "account" })),
    );

    await expect(refusal).rejects.toBeInstanceOf(SuspendedCompanyAccountSettlementError);
    await expect(refusal).rejects.toMatchObject({ code: "orders.settlement.company_suspended" });
    expect(sink.placed).toBeNull();
  });

  it("hors comptoir, une société suspendue passe encore par le lien (son tarif, règlement immédiat)", async () => {
    const sink = { placed: null as OrderToPlace | null };

    const result = await handler(guard("orders", "suspended", "none"), sink).execute(
      placement("staff_1", payload({ settlement: "link" })),
    );

    expect(result.paymentUrl).toBeDefined();
  });

  it("hors comptoir, le refus du compte garde son message « réglez par lien »", async () => {
    const sink = { placed: null as OrderToPlace | null };

    await expect(
      handler(guard("orders", "active", "none"), sink).execute(
        placement("staff_1", payload({ settlement: "account" })),
      ),
    ).rejects.toThrow(new AccountSettlementNotGrantedError().message);
  });
});

/** Plan `le-prix-d-un-panier.md`, T2 : la saisie compare le TTC composé au total que l'estimation a montré. */
describe("PlaceOrderForCustomerHandler — le total vu", () => {
  async function composedTotal(): Promise<number> {
    const sink = { placed: null as OrderToPlace | null };
    await handler(guard("orders", "active", "granted"), sink).execute(
      placement("staff_1", payload({ settlement: "account" })),
    );
    return sink.placed?.totalCents ?? Number.NaN;
  }

  it("égal au TTC composé, la commande naît", async () => {
    const total = await composedTotal();
    const sink = { placed: null as OrderToPlace | null };

    await handler(guard("orders", "active", "granted"), sink).execute(
      placement("staff_1", payload({ settlement: "account", expectedTotalCents: total })),
    );

    expect(sink.placed?.totalCents).toBe(total);
  });

  it("différent, refuse 409 avec les deux totaux, sans lien ni écriture", async () => {
    const total = await composedTotal();
    const intents = { intent: null as CardPreparationRequest | null };
    const sink = { placed: null as OrderToPlace | null };

    const refusal = handler(guard("orders", "active", "granted"), sink, {
      payments: payments(intents),
    }).execute(
      placement("staff_1", payload({ settlement: "link", expectedTotalCents: total + 1 })),
    );

    await expect(refusal).rejects.toBeInstanceOf(OrderTotalChangedError);
    await expect(refusal).rejects.toMatchObject({
      facts: { expectedTotalCents: total + 1, totalCents: total },
    });
    expect(intents.intent).toBeNull();
    expect(sink.placed).toBeNull();
  });

  /** L'ordre des refus (`le-prix-d-un-panier.md`, § 2.4) : 7 bis passe avant 8. */
  it("le total changé se dit AVANT le compte sans crédit", async () => {
    const total = await composedTotal();
    const sink = { placed: null as OrderToPlace | null };

    await expect(
      handler(guard("orders", "active", "none"), sink).execute(
        placement("staff_1", payload({ settlement: "account", expectedTotalCents: total + 1 })),
      ),
    ).rejects.toBeInstanceOf(OrderTotalChangedError);
  });
});

/** Le double du bloc `card-payment` qui compte les liens préparés. */
class CountingCardPayments extends PreparingCardPayments {
  prepared = 0;

  override prepare(
    subjectType: string,
    amountCents: number,
    tag: string,
    label: CardPaymentLabel,
  ): Promise<CardPaymentPreparation> {
    this.prepared += 1;
    return super.prepare(subjectType, amountCents, tag, label);
  }
}

describe("PlaceOrderForCustomerHandler — une fois par intention", () => {
  /** Régression : un double clic sur « Valider » passait deux commandes et préparait deux liens. */
  it("rejouée sous la même clé, rend la même commande sans la repasser ni repréparer le lien", async () => {
    const placements: OrderToPlace[] = [];
    const sink = {
      set placed(order: OrderToPlace | null) {
        if (order !== null) placements.push(order);
      },
      get placed(): OrderToPlace | null {
        return placements.at(-1) ?? null;
      },
    };
    const cards = new CountingCardPayments({ intent: null });
    const placing = handler(guard("orders"), sink, { payments: cards, intents: inMemoryIntents() });
    const key = randomUUID();
    const body = payload({ settlement: "link" });

    const first = await placing.execute(placement("staff_1", body, key));
    const second = await placing.execute(placement("staff_1", body, key));

    expect(second).toEqual(first);
    expect(first.paymentUrl).toBe("https://boutique.lfc.fr/reglement/order_1");
    expect(placements).toHaveLength(1);
    expect(cards.prepared).toBe(1);
  });

  it("refuse la même clé sur un AUTRE panier, une fois la première commande passée", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const placing = handler(guard("orders"), sink, { intents: inMemoryIntents() });
    const key = randomUUID();
    await placing.execute(placement("staff_1", payload(), key));

    await expect(
      placing.execute(placement("staff_1", payload({ settlement: "link" }), key)),
    ).rejects.toBeInstanceOf(IntentKeyReusedError);
  });

  it("après un refus, la même clé repasse : l'intention a été rendue", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const intents = inMemoryIntents();
    const key = randomUUID();
    await expect(
      handler(guard("orders", "pending", "granted"), sink, { intents }).execute(
        placement("staff_1", payload({ settlement: "account" }), key),
      ),
    ).rejects.toBeInstanceOf(AccountSettlementNotGrantedError);

    const placed = await handler(guard("orders"), sink, { intents }).execute(
      placement("staff_1", payload({ settlement: "account" }), key),
    );

    expect(placed.id).toBe("order_1");
  });
});

/**
 * Dates relatives à l'horloge des doubles (`PRICED_AT`, le 15 janvier à
 * 10 h à Paris) : la journée du lendemain, une règle générale « la veille à
 * 18 h » encore ouverte, et un levain « 2 jours avant, 12 h » déjà tombé.
 */
const SERVICE_DAY = "2026-01-16";
const GENERAL_RULE: OrderCutoffsInForce = {
  list: () =>
    Promise.resolve([
      {
        id: "general",
        pickupAddressId: null,
        pickupLabel: null,
        weekday: null,
        daysBefore: 1,
        time: "18:00",
        graceMinutes: 0,
      },
    ]),
};

function levain(staffMayExceed: boolean): UnsealedCatalogItem {
  return {
    sku: "LEV-001",
    name: "Pain au levain",
    unitPriceMillicents: 400_000,
    vatRate: 0,
    family: VIENNOISERIES,
    allergens: null,
    orderTimeLimit: { daysBefore: 2, time: "12:00", graceMinutes: 0, staffMayExceed },
  };
}

const PASSABLE_CATALOG = new InMemoryProductCatalog([levain(true)]);

/** L'unité de travail des doubles, qui sait si l'on est dedans. */
class TrackingUnitOfWork extends UnitOfWork {
  inside = false;

  async run<T>(work: () => Promise<T>): Promise<T> {
    this.inside = true;
    try {
      return await work();
    } finally {
      this.inside = false;
    }
  }
}

/** Les dépassements consignés, et s'ils l'ont été dans la transaction. */
class RecordingOverrides extends ItemLimitOverrideRecorder {
  readonly recorded: ItemLimitOverride[] = [];
  readonly insideTransaction: boolean[] = [];

  constructor(private readonly unitOfWork: TrackingUnitOfWork | null = null) {
    super();
  }

  record(overrides: readonly ItemLimitOverride[]): Promise<void> {
    this.recorded.push(...overrides);
    this.insideTransaction.push(this.unitOfWork?.inside ?? false);
    return Promise.resolve();
  }
}

describe("PlaceOrderForCustomerHandler — passer outre la limite d'un produit", () => {
  const body = (over: Partial<AdminPlaceOrderPayload> = {}) =>
    payload({
      settlement: "link",
      requestedDeliveryDate: SERVICE_DAY,
      lines: [{ sku: "LEV-001", quantity: 1 }],
      ...over,
    });

  function placing(catalogue: InMemoryProductCatalog = PASSABLE_CATALOG) {
    const unitOfWork = new TrackingUnitOfWork();
    const overrides = new RecordingOverrides(unitOfWork);
    const cards = new CountingCardPayments({ intent: null });
    const sink = { placed: null as OrderToPlace | null };
    const intents = inMemoryIntents();
    const place = handler(guard("orders"), sink, {
      cutoffs: GENERAL_RULE,
      catalog: catalogue,
      overrides,
      unitOfWork,
      payments: cards,
      intents,
    });
    return { place, overrides, cards, sink };
  }

  it("refuse sans motif avant tout règlement, en nommant le produit et sa limite", async () => {
    const { place, cards, sink, overrides } = placing();

    const refusal = place.execute(placement("staff_1", body(), randomUUID(), true));

    await expect(refusal).rejects.toBeInstanceOf(ItemLimitReasonRequiredError);
    await expect(refusal).rejects.toMatchObject({
      code: "orders.cutoff.item_limit_reason_required",
      message:
        "« Pain au levain » se commande 2 jours avant, 12 h : indiquez pourquoi vous passez outre.",
    });
    expect(cards.prepared).toBe(0);
    expect(sink.placed).toBeNull();
    expect(overrides.recorded).toEqual([]);
  });

  it("rend la clé d'intention après le refus : le renvoi motivé passe sous la même clé", async () => {
    const { place } = placing();
    const key = randomUUID();
    await expect(place.execute(placement("staff_1", body(), key, true))).rejects.toBeInstanceOf(
      ItemLimitReasonRequiredError,
    );

    const placed = await place.execute(
      placement("staff_1", body({ itemLimitOverrideReason: "Salon du client" }), key, true),
    );

    expect(placed.id).toBe("order_1");
  });

  it("avec un motif, passe la commande et consigne le dépassement dans sa transaction", async () => {
    const { place, overrides } = placing();

    await place.execute(
      placement(
        "staff_1",
        body({ itemLimitOverrideReason: "  Salon du client  " }),
        randomUUID(),
        true,
      ),
    );

    expect(overrides.insideTransaction).toEqual([true]);
    expect(overrides.recorded).toEqual([
      {
        id: "ovr_000001",
        orderId: "order_1",
        sku: "LEV-001",
        staffUserId: "staff_1",
        reason: "Salon du client",
        serviceDay: SERVICE_DAY,
        daysBefore: 2,
        time: "12:00",
        // Le 14 à midi, à Paris (UTC+1 en janvier).
        limitAt: new Date("2026-01-14T11:00:00.000Z"),
        origin: "placement",
        createdAt: PRICED_AT,
      },
    ]);
  });

  it("refuse sans le droit, comme toute limite passée", async () => {
    const { place, cards } = placing();

    await expect(
      place.execute(
        placement("staff_1", body({ itemLimitOverrideReason: "Salon" }), randomUUID(), false),
      ),
    ).rejects.toBeInstanceOf(PastOrderCutoffError);
    expect(cards.prepared).toBe(0);
  });

  it("refuse un produit dont la case n'est pas cochée, même avec le droit", async () => {
    const { place } = placing(new InMemoryProductCatalog([levain(false)]));

    await expect(
      place.execute(
        placement("staff_1", body({ itemLimitOverrideReason: "Salon" }), randomUUID(), true),
      ),
    ).rejects.toBeInstanceOf(PastOrderCutoffError);
  });

  it("ignore un motif quand rien n'est dépassé, et ne consigne rien", async () => {
    const { place, overrides } = placing();

    await place.execute(
      placement(
        "staff_1",
        body({ requestedDeliveryDate: "2026-01-20", itemLimitOverrideReason: "Par précaution" }),
        randomUUID(),
        true,
      ),
    );

    expect(overrides.recorded).toEqual([]);
  });
});

/** La commande offerte (`la-commande-offerte.md`, § 2.5). */
describe("PlaceOrderForCustomerHandler — la commande offerte", () => {
  const OFFER = { nature: "tasting" as const, note: "Dégustation mariage", notifyCustomer: false };
  const offered = (over: Partial<AdminPlaceOrderPayload> = {}) =>
    payload({ settlement: "offered", offer: OFFER, expectedTotalCents: 0, ...over });

  it("🔴 refuse sans le droit d'offrir, sans rien écrire ni sceller", async () => {
    const sink = { placed: null as OrderToPlace | null };

    await expect(
      handler(guard("orders"), sink).execute(placement("staff_1", offered())),
    ).rejects.toBeInstanceOf(OfferNotPermittedError);
    expect(sink.placed).toBeNull();
  });

  it("🔴 refuse la livraison offerte sans le droit, à la passation, sans rien écrire", async () => {
    const sink = { placed: null as OrderToPlace | null };

    await expect(
      handler(guard("orders"), sink).execute(
        placement("staff_1", payload({ offerDelivery: true })),
      ),
    ).rejects.toBeInstanceOf(OfferNotPermittedError);
    expect(sink.placed).toBeNull();
  });

  it("🔴 avec le droit : total nul, rien à encaisser, la valeur et le motif gardés", async () => {
    const intents = { intent: null as CardPreparationRequest | null };
    const sink = { placed: null as OrderToPlace | null };

    const result = await handler(guard("orders"), sink, { payments: payments(intents) }).execute(
      placement("staff_1", offered(), randomUUID(), false, true),
    );

    expect(result.totalCents).toBe(0);
    expect(result.paymentUrl).toBeUndefined();
    expect(intents.intent).toBeNull();
    expect(sink.placed?.paymentStatus).toBe("not_required");
    expect(sink.placed?.offer?.reason).toEqual(OFFER);
    expect(sink.placed?.offer?.value.totalCents).toBe(400);
  });

  it("🔴 écrit le témoin « commande offerte » avec la commande, sans le texte du motif", async () => {
    const durable = new RecordingDurable();
    const sink = { placed: null as OrderToPlace | null };

    await handler(guard("orders"), sink, { durable }).execute(
      placement("staff_1", offered(), randomUUID(), false, true),
    );

    const fact = durable.facts.find((written) => written.type === "order.offered");
    expect(fact?.payload).toMatchObject({
      offeredByStaffId: "staff_1",
      nature: "tasting",
      offeredTotalCents: 400,
    });
    expect(fact?.payload).not.toHaveProperty("note");
  });

  it("passe à une société non active et sans crédit : un prospect", async () => {
    const sink = { placed: null as OrderToPlace | null };

    await handler(guard("orders", "pending", "none"), sink).execute(
      placement("staff_1", offered(), randomUUID(), false, true),
    );

    expect(sink.placed?.totalCents).toBe(0);
  });
});

/** Un de nos restaurants : la commande naît interne, quoi que l'écran ait choisi. */
describe("PlaceOrderForCustomerHandler — la commande interne d'un restaurant maison", () => {
  const inHouse = () => new KnownInHousePayers(["c1"]);

  it("🔴 au compte sans crédit accordé : total nul, nature `in_house`, rien à encaisser", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const durable = new RecordingDurable();

    const result = await handler(guard("orders", "active", "none"), sink, {
      inHouse: inHouse(),
      durable,
    }).execute(placement("staff_1", payload({ expectedTotalCents: 0 })));

    expect(result.totalCents).toBe(0);
    expect(result.paymentUrl).toBeUndefined();
    expect(sink.placed?.paymentStatus).toBe("not_required");
    expect(sink.placed?.offer?.reason).toEqual({
      nature: "in_house",
      note: "Commande interne",
      notifyCustomer: true,
    });
    expect(sink.placed?.offer?.value.totalCents).toBe(400);
    // Personne n'a offert : pas de témoin « commande offerte ».
    expect(durable.facts.some((fact) => fact.type === "order.offered")).toBe(false);
  });

  it("🔴 refuse le lien de règlement par son nom, sans rien écrire", async () => {
    const sink = { placed: null as OrderToPlace | null };

    await expect(
      handler(guard("orders"), sink, { inHouse: inHouse() }).execute(
        placement("staff_1", payload({ settlement: "link", expectedTotalCents: 0 })),
      ),
    ).rejects.toBeInstanceOf(InHouseBuyerLinkRefusedError);
    expect(sink.placed).toBeNull();
  });

  it("l'emporte sur une offre de l'équipe : la commande reste interne, sans témoin d'offre", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const durable = new RecordingDurable();
    const offer = { nature: "tasting" as const, note: "Dégustation", notifyCustomer: false };

    await handler(guard("orders"), sink, { inHouse: inHouse(), durable }).execute(
      placement(
        "staff_1",
        payload({ settlement: "offered", offer, expectedTotalCents: 0 }),
        randomUUID(),
        false,
        true,
      ),
    );

    expect(sink.placed?.offer?.reason.nature).toBe("in_house");
    expect(durable.facts.some((fact) => fact.type === "order.offered")).toBe(false);
  });

  it("🔴 refuse une offre « Commande interne » choisie à la main", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const offer = { nature: "in_house" as const, note: "Restaurant", notifyCustomer: false };

    await expect(
      handler(guard("orders"), sink).execute(
        placement(
          "staff_1",
          payload({ settlement: "offered", offer, expectedTotalCents: 0 }),
          randomUUID(),
          false,
          true,
        ),
      ),
    ).rejects.toBeInstanceOf(InHouseOfferNotStaffGrantableError);
    expect(sink.placed).toBeNull();
  });

  it("un payeur démarqué recommande au compte, facturé", async () => {
    const sink = { placed: null as OrderToPlace | null };

    await handler(guard("orders"), sink, { inHouse: new KnownInHousePayers() }).execute(
      placement("staff_1", payload()),
    );

    expect(sink.placed?.offer).toBeNull();
    expect(sink.placed?.totalCents).toBe(400);
  });
});

/** La reprise d'une colonne, enregistrée ; un refus scripté se lève à sa place. */
class RecordingRecovery extends PlannedColumnRecovery {
  readonly recovered: PlannedColumnRecoveryRequest[] = [];

  constructor(private readonly refusal: Error | null = null) {
    super();
  }

  recover(request: PlannedColumnRecoveryRequest): Promise<void> {
    if (this.refusal !== null) {
      return Promise.reject(this.refusal);
    }
    this.recovered.push(request);
    return Promise.resolve();
  }
}

class ColumnRefusedError extends Error {}

describe("PlaceOrderForCustomerHandler — la reprise d'une commande planifiée (§ 3.3–3.4)", () => {
  it("porte la colonne en provenance, et la solde avec la commande, au jour de la saisie", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const seen: { provenance: OrderProvenance | undefined } = { provenance: undefined };
    const recovery = new RecordingRecovery();

    await handler(guard("orders"), sink, {
      orders: repo(sink, seen),
      plannedColumns: recovery,
    }).execute(placement("staff_1", payload({ plannedColumnId: "col_1" })));

    expect(seen.provenance).toEqual({ plannedColumnId: "col_1" });
    expect(recovery.recovered).toEqual([
      { companyId: "c1", columnId: "col_1", orderId: "order_1", serviceDay: "2026-09-01" },
    ]);
  });

  it("une saisie ordinaire ne porte aucune provenance et ne touche aucune colonne", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const seen: { provenance: OrderProvenance | undefined } = { provenance: undefined };
    const recovery = new RecordingRecovery();

    await handler(guard("orders"), sink, {
      orders: repo(sink, seen),
      plannedColumns: recovery,
    }).execute(placement("staff_1", payload()));

    expect(seen.provenance).toBeUndefined();
    expect(recovery.recovered).toEqual([]);
  });

  it("le refus de la colonne remonte de la transaction de la commande, tel quel", async () => {
    const sink = { placed: null as OrderToPlace | null };
    const refusal = new ColumnRefusedError("colonne refusée");

    await expect(
      handler(guard("orders"), sink, {
        plannedColumns: new RecordingRecovery(refusal),
      }).execute(placement("staff_1", payload({ plannedColumnId: "col_1" }))),
    ).rejects.toBe(refusal);
  });

  it("sans reprise branchée, une saisie qui nomme une colonne est refusée", async () => {
    const sink = { placed: null as OrderToPlace | null };

    await expect(
      handler(guard("orders"), sink).execute(
        placement("staff_1", payload({ plannedColumnId: "col_1" })),
      ),
    ).rejects.toBeInstanceOf(PlannedColumnRecoveryUnwiredError);
    expect(sink.placed).toBeNull();
  });
});
