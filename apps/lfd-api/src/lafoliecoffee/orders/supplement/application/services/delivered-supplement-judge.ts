import type { SettlementRegime } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import type { OrderPricingRequest } from "../../../domain/entities/order-priced-draft.js";
import type { SupplementOrigin } from "../../../domain/entities/order-supplement.js";
import { OrderNotFoundError } from "../../../domain/errors/order-errors.js";
import { QuotedOrdersReader } from "../../../domain/ports/quoted-orders.reader.js";
import {
  DeliveredSupplementRefusedError,
  type DeliveredSupplementRefusal,
} from "../../domain/errors/delivered-supplement-errors.js";
import { OrderEngagementReader } from "../../domain/ports/order-engagement.reader.js";
import { OrderSupplementLinksReader } from "../../domain/ports/order-supplement-links.reader.js";
import {
  OriginNotesReader,
  type HandedOverLine,
  type OriginHandedOverNote,
} from "../../domain/ports/origin-handed-over-note.reader.js";
import {
  SupplementOriginReader,
  type SupplementOriginRecord,
} from "../../domain/ports/supplement-origin.reader.js";
import { SupplementPricer } from "../../domain/ports/supplement-pricer.js";
import {
  tierQuantitiesOf,
  vatRateChangeOf,
  type SupplementRequestLine,
} from "../../domain/services/supplement-basis.js";
import {
  supplementOutcomeOf,
  type SupplementOutcome,
} from "../../domain/services/supplement-outcome.js";

/**
 * Les régimes admis : au compte, et les commandes offertes ou internes, dont
 * le complément est offert comme elles (`commandes-a-zero-et-offertes.md`,
 * § 5). La carte, la caisse de la boutique, l'application tierce, la facture
 * faite ailleurs et le « sans montant » restent refusés : leur argent se règle
 * ailleurs.
 */
const ADMITTED: ReadonlySet<SettlementRegime> = new Set<SettlementRegime>([
  "account",
  "offered",
  "in_house",
]);

/** Le régime, tel que le refus le nomme. */
const REGIME_WORDS: Readonly<Record<SettlementRegime, string>> = {
  account: "au compte",
  due: "en attente d'un paiement par carte",
  paid: "payée par carte",
  free: "sans montant",
  offered: "offerte",
  in_house: "une commande interne",
  shop_till: "à régler à la caisse de la boutique",
  shop_till_prepaid: "réglée à la caisse de la boutique",
  third_party_app: "réglée par une application tierce",
  billed_outside: "facturée hors de l'application",
};

/** Une origine jugée complétable : ce que le complément recopie, et ce qui le date. */
export interface JudgedOrigin {
  readonly record: SupplementOriginRecord;
  readonly origin: SupplementOrigin;
  readonly handedOverAt: Date;
  /** `AAAA-MM-JJ` : le jour de réception de l'origine, celui du complément. */
  readonly receivedOn: string;
  readonly note: OriginHandedOverNote;
  /**
   * Ce qui est déjà parti pour cette origine : son bon remis, puis les bons
   * des compléments déjà écrits sur elle. Le palier se juge dessus.
   */
  readonly delivered: readonly HandedOverLine[];
}

/** Le panier chiffré au jour de la passation de l'origine. */
export interface PricedSupplement {
  readonly pricing: OrderPricingRequest;
  readonly tierQuantities: ReadonlyMap<string, number>;
  /** L'instant du prix : la passation de l'origine, ou le geste (tarif inconnu ce jour-là). */
  readonly pricedAsOf: Date;
  readonly fellBackToToday: boolean;
}

/**
 * **Le juge du complément constaté après coup** (`le-pointage-et-les-rattrapages.md` révisé par le § 36) — une règle, trois lecteurs : l'aperçu, la
 * proposition et le geste sous le verrou de l'origine. Trois temps, que le
 * geste sépare pour tarifer hors du verrou : l'origine (`examine`), le prix
 * (`price`), la composition (`compose`).
 *
 * Il refuse, dans l'ordre : une origine qui est elle-même un complément, pas
 * remise, partie en plusieurs envois ou sans bon remis ; un régime qui règle
 * son argent ailleurs (carte, caisse, sans montant) ; une origine sans payeur ou sans CGV figés ; un solde pas posé,
 * ou pas daté de la réception ; un devis de période en attente ; un
 * engagement. Puis, au prix : un client servi au prix public, un article sans
 * trace de prix, un taux de TVA changé ; à la composition, un total nul.
 */
@Injectable()
export class DeliveredSupplementJudge {
  constructor(
    private readonly origins: SupplementOriginReader,
    private readonly notes: OriginNotesReader,
    private readonly engagements: OrderEngagementReader,
    private readonly quotes: QuotedOrdersReader,
    private readonly pricing: SupplementPricer,
    private readonly links: OrderSupplementLinksReader,
  ) {}

  /**
   * @throws {OrderNotFoundError} commande inconnue.
   * @throws {DeliveredSupplementRefusedError} l'origine ne reçoit pas de complément.
   */
  async examine(originOrderId: string): Promise<JudgedOrigin> {
    const record = await this.origins.originOf(originOrderId);
    if (record === null) {
      throw new OrderNotFoundError(originOrderId);
    }
    const handed = await this.handedOverOf(record);
    const origin = copiedOriginOf(record);
    await this.ensureBillable(record);
    const delivered = await this.deliveredOf(record.orderId, handed.note);
    return { record, origin, ...handed, delivered };
  }

  /** @throws {DeliveredSupplementRefusedError} prix public, ou article sans trace. */
  async price(
    judged: JudgedOrigin,
    lines: readonly SupplementRequestLine[],
    staffUserId: string,
  ): Promise<PricedSupplement> {
    const tierQuantities = tierQuantitiesOf(judged.delivered, lines);
    const priced = await this.pricing.price({
      origin: judged.record,
      serviceDay: dayOf(judged.origin.requestedDeliveryDate),
      lines,
      staffUserId,
      tierQuantities,
    });
    return {
      pricing: priced.request,
      tierQuantities,
      pricedAsOf: priced.pricedAsOf,
      fellBackToToday: priced.fellBackToToday,
    };
  }

  /**
   * @throws {DeliveredSupplementRefusedError} un taux de TVA changé depuis l'origine.
   * @throws {SupplementNothingToBillError} le total est nul.
   */
  compose(judged: JudgedOrigin, priced: PricedSupplement, staffUserId: string): SupplementOutcome {
    this.ensureVatRatesHold(judged, priced.pricing);
    return supplementOutcomeOf(judged.origin, {
      placedByStaffId: staffUserId,
      pricing: priced.pricing,
    });
  }

  /** @throws {DeliveredSupplementRefusedError} un article déjà sur l'origine à un autre taux. */
  ensureVatRatesHold(judged: JudgedOrigin, pricing: OrderPricingRequest): void {
    const change = vatRateChangeOf(judged.record.lines, pricing.context.lines);
    if (change !== null) {
      refuse(judged.record, {
        kind: "vat_rate_changed",
        product: change.productName,
        originRate: change.originRate,
        currentRate: change.currentRate,
      });
    }
  }

  /** Remise, en un seul envoi, avec son bon remis. */
  private async handedOverOf(
    record: SupplementOriginRecord,
  ): Promise<Pick<JudgedOrigin, "handedOverAt" | "receivedOn" | "note">> {
    if (record.supply === "after_the_fact") {
      refuse(record, { kind: "is_supplement" });
    }
    if (record.status === "partially_handed_over") {
      refuse(record, { kind: "remainder" });
    }
    const { handedOverAt, receivedOn } = record;
    if (record.status !== "fulfilled" || handedOverAt === null || receivedOn === null) {
      return refuse(record, { kind: "not_handed_over" });
    }
    const notes = await this.notes.notesOf(record.orderId);
    if (notes.beyondFirst) {
      refuse(record, { kind: "remainder" });
    }
    if (notes.firstHandedOver === null) {
      return refuse(record, { kind: "no_handed_over_note" });
    }
    return { handedOverAt, receivedOn, note: notes.firstHandedOver };
  }

  /**
   * Le bon remis de l'origine, plus ceux des compléments déjà écrits sur elle
   * — les deux gestes, un article en plus ou remplacé : un second complément
   * du même article compte le premier dans son palier.
   */
  private async deliveredOf(
    originOrderId: string,
    note: OriginHandedOverNote,
  ): Promise<readonly HandedOverLine[]> {
    const supplements = (await this.links.linksOf([originOrderId]))
      .filter((link) => link.originOrderId === originOrderId)
      .map((link) => link.supplementOrderId);
    return [...note.lines, ...(await this.notes.handedOverLinesOf(supplements))];
  }

  /** Le règlement, le solde, le devis, l'engagement. */
  private async ensureBillable(record: SupplementOriginRecord): Promise<void> {
    if (!record.billableSettled) {
      refuse(record, { kind: "unsettled" });
    }
    if (record.settledOn !== record.receivedOn) {
      refuse(record, { kind: "settled_elsewhere" });
    }
    const quote = await this.quotes.awaitingQuoteOf(record.orderId);
    if (quote !== null) {
      refuse(record, { kind: "quoted", quoteNumber: quote.quoteNumber });
    }
    if (await this.engagements.isEngaged(record.orderId)) {
      refuse(record, { kind: "engaged" });
    }
  }
}

/**
 * Ce que le complément recopie de l'origine (§ 35, § 1) — au compte, offerte
 * ou interne, avec un payeur figé, des CGV figées et une journée.
 *
 * @throws {DeliveredSupplementRefusedError}
 */
function copiedOriginOf(record: SupplementOriginRecord): SupplementOrigin {
  if (!ADMITTED.has(record.regime)) {
    refuse(record, { kind: "regime_refused", regime: REGIME_WORDS[record.regime] });
  }
  const { companyId, billedCompanyId, salesTerms, requestedDeliveryDate } = record;
  if (companyId === null || billedCompanyId === null) {
    return refuse(record, { kind: "no_payer" });
  }
  if (salesTerms === null) {
    return refuse(record, { kind: "no_sales_terms" });
  }
  if (requestedDeliveryDate === null) {
    return refuse(record, { kind: "not_handed_over" });
  }
  return {
    companyId,
    billedCompanyId,
    principal: record.principal,
    placedByUserId: record.placedByUserId,
    buyerKind: record.buyerKind,
    promotionBuyerKind: record.promotionBuyerKind,
    fulfillment: record.fulfillment,
    agreed: record.agreed,
    requestedDeliveryDate,
    salesTerms,
    budgetCommitment: record.budgetCommitment,
    // Le complément range sous le même bon du client, sans rejuger le réglage (§ 2).
    externalOrderNumber: record.externalOrderNumber,
    // La facture à part de l'origine est aussi celle du complément.
    ...(record.separateInvoiceOrderId === undefined
      ? {}
      : { separateInvoiceOrderId: record.separateInvoiceOrderId }),
    // Offerte ou interne, l'origine passe son offre au complément.
    ...(record.offer === undefined ? {} : { offer: record.offer }),
    ...(record.giftOfferId === undefined ? {} : { giftOfferId: record.giftOfferId }),
  };
}

function refuse(record: SupplementOriginRecord, refusal: DeliveredSupplementRefusal): never {
  throw new DeliveredSupplementRefusedError(record.orderNumber, refusal);
}

// `@db.Date` composé à minuit UTC : le jour se relit tel quel.
function dayOf(date: Date): string {
  return date.toISOString().slice(0, 10);
}
