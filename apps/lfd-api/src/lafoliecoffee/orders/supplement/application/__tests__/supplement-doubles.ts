import { millicentsFromCents } from "@lfd/money";

import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { inMemoryIntents } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import type { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import type { Order } from "../../../domain/entities/order.js";
import type { OrderPricingRequest } from "../../../domain/entities/order-priced-draft.js";
import { basketOf } from "../../../domain/entities/__tests__/priced-input.fixture.js";
import { OrderLock } from "../../../domain/ports/order-lock.js";
import { OrderRepository, type PlacedOrder } from "../../../domain/ports/order.repository.js";
import {
  QuotedOrdersReader,
  type QuotedOrder,
} from "../../../domain/ports/quoted-orders.reader.js";
import type { OrderLineInput } from "../../../domain/value-objects/order-line.js";
import type { SupplementLink } from "../../domain/entities/supplement-link.js";
import { OrderEngagementReader } from "../../domain/ports/order-engagement.reader.js";
import type { OrderSupplementLinkRecord } from "../../domain/ports/order-supplement-links.reader.js";
import {
  OriginNotesReader,
  type HandedOverLine,
  type OriginNotes,
} from "../../domain/ports/origin-handed-over-note.reader.js";
import { SupplementDeliveryNote } from "../../domain/ports/supplement-delivery-note.js";
import { SupplementLinks } from "../../domain/ports/supplement-links.js";
import {
  SupplementOriginReader,
  type SupplementOriginRecord,
} from "../../domain/ports/supplement-origin.reader.js";
import {
  SupplementPricer,
  type SupplementPricing,
  type SupplementPricingAsk,
} from "../../domain/ports/supplement-pricer.js";
import { DeliveredSupplementDesking } from "../services/delivered-supplement-desking.js";
import { DeliveredSupplementJudge } from "../services/delivered-supplement-judge.js";
import { FixedSupplementLinks } from "./adjustment-reading-doubles.js";
import { DeliveredSupplementWriting } from "../services/delivered-supplement-writing.js";

/**
 * Les doubles du **complément constaté après coup** (`le-pointage-et-les-rattrapages.md`) : chaque port joué à la main, en héritant du port abstrait.
 * Tout ce qui se passe est noté dans `steps`, pour l'ordre des gestes.
 *
 * Les instants et les jours ne sont comparés qu'entre eux (CLAUDE.md § 5) :
 * aucune horloge réelle ne les lit.
 */

/** La passation de l'origine, sa remise, et le jour de réception. */
export const PLACED_AT = new Date("2026-11-16T08:00:00.000Z");
export const HANDED_OVER_AT = new Date("2026-11-19T07:30:00.000Z");
export const RECEIVED_ON = "2026-11-19";

/** Le croissant de l'origine, à 2,00 € HT. */
export const ORIGIN_LINE = {
  sku: "CRO",
  productName: "Croissant",
  unitPriceMillicents: millicentsFromCents(200),
  vatRate: 5.5,
  saleUnit: "piece",
  quantity: 10,
  lineTotalCents: 2_000,
  unitPriceTtcCents: null,
  lineTotalTtcCents: null,
  pricing: null,
  allergens: null,
  pickupDiscountEligible: true,
  productId: null,
  categoryId: null,
  madeToOrder: null,
  optionChoices: [],
} as const satisfies SupplementOriginRecord["lines"][number];

/** Une origine au compte, remise, soldée le jour de sa réception, sans remise de panier. */
export function originRecord(over: Partial<SupplementOriginRecord> = {}): SupplementOriginRecord {
  return {
    orderId: "ord_origin",
    orderNumber: "ORD-142",
    status: "fulfilled",
    supply: "planned",
    regime: "account",
    placedAt: PLACED_AT,
    handedOverAt: HANDED_OVER_AT,
    receivedOn: RECEIVED_ON,
    billableSettled: true,
    settledOn: RECEIVED_ON,
    companyId: "co_1",
    billedCompanyId: "co_1",
    principal: null,
    placedByUserId: "usr_buyer",
    buyerKind: "registered",
    promotionBuyerKind: "registered",
    fulfillment: {
      method: "pickup",
      deliveryZoneId: null,
      deliveryAddress: null,
      deliveryAddressId: null,
      pickupAddress: {
        label: "Labo",
        ligne1: "5 rue du Four",
        ligne2: "",
        codePostal: "75002",
        ville: "Paris",
        pays: "France",
        siteId: "site_labo",
      },
    },
    agreed: {
      window: { value: null, source: "default" },
      contact: { value: null, source: "default" },
      signatureRequired: { value: false, source: "default" },
    },
    requestedDeliveryDate: new Date(`${RECEIVED_ON}T00:00:00.000Z`),
    salesTerms: { document: "salesTermsPro", revision: 1, fileId: null },
    budgetCommitment: null,
    externalOrderNumber: null,
    deliveryVatMode: "standard",
    deliveryFeeAdjustment: null,
    freeDeliveryThresholdCents: null,
    lines: [ORIGIN_LINE],
    discounts: {
      activeDiscounts: [],
      discountPromotionId: null,
      discountAdjustment: null,
      discountLabel: null,
      discountCents: 0,
      discountTtcCents: null,
    },
    ...over,
  };
}

/** Le journal des gestes, dans l'ordre. */
export interface Steps {
  readonly seen: string[];
}

export class Origins extends SupplementOriginReader {
  /** Lu successivement : la seconde lecture est celle sous verrou. */
  readonly answers: (SupplementOriginRecord | null)[] = [];
  constructor(
    private readonly steps: Steps,
    private current: SupplementOriginRecord | null = originRecord(),
  ) {
    super();
  }
  originOf(): Promise<SupplementOriginRecord | null> {
    this.steps.seen.push("origin");
    const next = this.answers.shift();
    if (next !== undefined) {
      this.current = next;
    }
    return Promise.resolve(this.current);
  }
}

export class Notes extends OriginNotesReader {
  answer: OriginNotes = {
    beyondFirst: false,
    firstHandedOver: {
      receivedOn: RECEIVED_ON,
      lines: [{ sku: "CRO", quantity: 10, saleUnit: "piece" }],
    },
  };
  /** Les lignes remises de chaque complément déjà écrit, par commande. */
  readonly handedOver = new Map<string, readonly HandedOverLine[]>();
  notesOf(): Promise<OriginNotes> {
    return Promise.resolve(this.answer);
  }
  handedOverLinesOf(orderIds: readonly string[]): Promise<readonly HandedOverLine[]> {
    return Promise.resolve(orderIds.flatMap((orderId) => this.handedOver.get(orderId) ?? []));
  }
}

/** Un complément déjà écrit sur l'origine `ord_origin`. */
export function priorSupplementLink(
  supplementOrderId: string,
  gesture: OrderSupplementLinkRecord["gesture"] = "supplement",
): OrderSupplementLinkRecord {
  return {
    supplementOrderId,
    supplementOrderNumber: `ORD-${supplementOrderId}`,
    originOrderId: "ord_origin",
    originOrderNumber: "ORD-142",
    originReceivedOn: RECEIVED_ON,
    gesture,
    reason: "Article en plus non saisi — ",
    recordedAt: HANDED_OVER_AT,
    recordedByStaffId: "staff_constat",
    proposalId: `prop_${supplementOrderId}`,
  };
}

export class Engagements extends OrderEngagementReader {
  engaged = false;
  isEngaged(): Promise<boolean> {
    return Promise.resolve(this.engaged);
  }
}

export class Quotes extends QuotedOrdersReader {
  current: QuotedOrder | null = null;
  awaitingQuoteOf(): Promise<QuotedOrder | null> {
    return Promise.resolve(this.current);
  }
}

/** Le chiffrage daté, joué : il garde ce qu'on lui demande et rend le panier posé. */
export class Pricer extends SupplementPricer {
  readonly asks: SupplementPricingAsk[] = [];
  lines: readonly OrderLineInput[] = [
    { ...ORIGIN_LINE, quantity: 2, unitPriceMillicents: millicentsFromCents(170) },
  ];
  failure: Error | null = null;
  /** Le prix tombe sur aujourd'hui (aucun tarif au jour de l'origine). */
  fallBackToToday = false;

  price(ask: SupplementPricingAsk): Promise<SupplementPricing> {
    this.asks.push(ask);
    if (this.failure !== null) {
      return Promise.reject(this.failure);
    }
    const { origin } = ask;
    return Promise.resolve({
      request: this.requestOf(ask),
      pricedAsOf: this.fallBackToToday ? TODAY_PRICING : origin.placedAt,
      fellBackToToday: this.fallBackToToday,
    });
  }

  private requestOf(ask: SupplementPricingAsk): OrderPricingRequest {
    const { origin } = ask;
    return {
      context: basketOf(
        {
          companyId: origin.companyId,
          billedCompanyId: origin.billedCompanyId,
          principal: origin.principal,
          placedByUserId: origin.placedByUserId,
          placedByStaffId: ask.staffUserId,
          buyerKind: origin.buyerKind,
          fulfillment: origin.fulfillment,
          agreed: origin.agreed,
          requestedDeliveryDate: origin.requestedDeliveryDate,
          note: "",
          catalogVersionId: null,
          voucher: null,
          salesTerms: { document: "salesTermsPro", revision: 1, fileId: null },
          locale: null,
        },
        { lines: this.lines, freeDeliveryThresholdCents: 0 },
      ),
      handoverAt: null,
      verdicts: { lateFee: null },
    };
  }
}

/** L'instant du geste, quand le prix tombe sur aujourd'hui. */
export const TODAY_PRICING = new Date(Date.UTC(2026, 0, 15, 9));

function unused(): Promise<never> {
  return Promise.reject(new Error("geste inattendu"));
}

/** Le dépôt des commandes : la passation et la remise, notées ; rien d'autre n'est attendu. */
export class Orders extends OrderRepository {
  readonly placed: Order[] = [];
  readonly fulfilled: { reference: string; at: Date; by: string; via: string; on: string }[] = [];
  handed = true;
  constructor(private readonly steps: Steps) {
    super();
  }
  place(order: Order): Promise<PlacedOrder> {
    this.steps.seen.push("place");
    this.placed.push(order);
    return Promise.resolve({ id: "ord_supplement", orderNumber: "ORD-160" });
  }
  markFulfilled(
    reference: string,
    at: Date,
    by: string,
    via: string,
    on: string,
  ): Promise<boolean> {
    this.steps.seen.push("fulfilled");
    this.fulfilled.push({ reference, at, by, via, on });
    return Promise.resolve(this.handed);
  }
  markPaid = unused;
  markPaymentFailed = unused;
  markAbandoned = unused;
  failAtClosing = unused;
  markReady = unused;
  absorbIntoPlan = unused;
}

export class Births extends SupplementDeliveryNote {
  constructor(private readonly steps: Steps) {
    super();
  }
  handOverBorn(orderId: string): Promise<void> {
    this.steps.seen.push(`note:${orderId}`);
    return Promise.resolve();
  }
}

export class Links extends SupplementLinks {
  readonly added: SupplementLink[] = [];
  constructor(private readonly steps: Steps) {
    super();
  }
  add(link: SupplementLink): Promise<void> {
    this.steps.seen.push("link");
    this.added.push(link);
    return Promise.resolve();
  }
}

export class Lock extends OrderLock {
  constructor(private readonly steps: Steps) {
    super();
  }
  /** Ce qu'un collègue écrit pendant qu'on attend le verrou. */
  meanwhile: (() => void) | null = null;
  lock(orderId: string): Promise<void> {
    this.steps.seen.push(`lock:${orderId}`);
    this.meanwhile?.();
    return Promise.resolve();
  }
}

/** Le guichet monté sur ses doubles. */
export function supplementDesk(intents: OncePerIntent = inMemoryIntents()) {
  const steps: Steps = { seen: [] };
  const origins = new Origins(steps);
  const notes = new Notes();
  const engagements = new Engagements();
  const quotes = new Quotes();
  const pricer = new Pricer();
  const orders = new Orders(steps);
  const links = new Links(steps);
  const events = new RecordingPublisher();
  /** Les liens des compléments déjà écrits, lus à chaque jugement. */
  const priorLinks: OrderSupplementLinkRecord[] = [];
  const judge = new DeliveredSupplementJudge(
    origins,
    notes,
    engagements,
    quotes,
    pricer,
    new FixedSupplementLinks(priorLinks),
  );
  const writing = new DeliveredSupplementWriting(
    orders,
    new Births(steps),
    links,
    events,
    new FixedClock(HANDED_OVER_AT),
  );
  const lock = new Lock(steps);
  const desk = new DeliveredSupplementDesking(
    judge,
    writing,
    lock,
    intents,
    new DirectUnitOfWork(),
  );
  return {
    desk,
    steps,
    origins,
    notes,
    priorLinks,
    lock,
    engagements,
    quotes,
    pricer,
    orders,
    links,
    events,
    judge,
    writing,
  };
}
