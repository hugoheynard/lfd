import type { RetailSaleRetryView, UnrecordedRetailSaleReason } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { EntitiesInService } from "../../../../../legal-entities/channels/readings/index.js";
import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../../platform/id/id-generator.js";
import { Journal } from "../../../../../platform/journal/journal.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { OrderCreditNotes } from "../../../domain/ports/order-credit-notes.js";
import { OrderInvoicingLock } from "../../../domain/ports/order-invoicing-lock.js";
import { RetailSale } from "../../domain/entities/retail-sale.js";
import {
  InvalidRetailSaleAmountsError,
  NoRetailSaleIssuerError,
  RetailSaleOrderNotFoundError,
  RetailSaleRefusedError,
  RetailSalesNotStartedError,
  RetailSaleWithoutRateDetailError,
  SeveralRetailSaleIssuersError,
} from "../../domain/errors/retail-sale-errors.js";
import {
  retailSaleFacts,
  retailSaleUnrecordedFact,
} from "../../domain/events/retail-sale-facts.js";
import {
  RetailOrderMoneyReader,
  RetailOrderReader,
} from "../../domain/ports/retail-order.reader.js";
import { RetailSaleRepository } from "../../domain/ports/retail-sale.repository.js";
import { RetailSalesStartRepository } from "../../domain/ports/retail-sales-start.repository.js";
import { UnrecordedRetailSales } from "../../domain/ports/unrecorded-retail-sales.js";
import {
  deliveredAmountsOf,
  paidForDelivery,
  placedOnOf,
  retailOrderStanding,
  type RetailOrder,
  type RetailOrderBilling,
  type RetailOrderMoney,
} from "../../domain/services/retail-order.js";

/**
 * Ce qui manque à la société, pas à la commande : rangé comme le reste, mais
 * tu au journal, où il se redirait à chaque commande tant que rien n'est réglé.
 */
const SETUP_REASONS: ReadonlySet<UnrecordedRetailSaleReason> = new Set([
  "no_issuer",
  "several_issuers",
  "no_start_date",
]);

/** Une société en service. */
interface Issuer {
  readonly id: string;
  readonly name: string;
}

/**
 * **Enregistre la vente d'une commande de particulier, ou la met à jour de ses
 * remboursements** — un passage, le même pour les quatre faits qui le
 * réveillent et pour « Réessayer ».
 *
 * Sous le verrou de la commande, celui de la facture carte et de l'argent :
 * tout s'y relit, et un rejeu n'ajoute rien. 🔴 Rien ne boucle : une vente
 * impossible est RANGÉE avec sa raison, jamais levée. Ce qui lève est une
 * panne, que la boîte d'envoi réessaie et montre.
 */
@Injectable()
export class RetailSaleRecorder {
  constructor(
    private readonly lock: OrderInvoicingLock,
    private readonly orders: RetailOrderReader,
    private readonly money: RetailOrderMoneyReader,
    private readonly sales: RetailSaleRepository,
    private readonly starts: RetailSalesStartRepository,
    private readonly unrecorded: UnrecordedRetailSales,
    private readonly entities: EntitiesInService,
    private readonly journal: Journal,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly uow: UnitOfWork,
    private readonly creditNotes: OrderCreditNotes,
  ) {}

  /** @throws {RetailSaleOrderNotFoundError} */
  async record(orderId: string): Promise<RetailSaleRetryView> {
    // La clientèle est figée à la passation : une commande de pro s'écarte
    // sans verrou ni lecture d'argent.
    const seen = await this.orderOf(orderId);
    if (seen.clientele !== "public") {
      return notASale("Cette commande n'est pas celle d'un particulier.");
    }
    return this.uow.run(async () => {
      await this.lock.lock(orderId);
      const order = await this.orderOf(orderId);
      const sale = await this.sales.load(orderId);
      return sale === null ? this.recordNew(order) : this.update(order, sale);
    });
  }

  private async recordNew(order: RetailOrder): Promise<RetailSaleRetryView> {
    const standing = retailOrderStanding(order);
    if (standing.kind !== "settled") {
      return this.closeWith(order, { outcome: standing.kind, message: standing.message });
    }
    const issuers = await this.entities.list();
    const entityId = issuers.length === 1 ? (issuers[0]?.id ?? null) : null;
    try {
      const issuer = soleIssuerOf(order, issuers);
      if (!(await this.startCovers(order, issuer))) {
        return await this.closeWith(order, notASale("La commande est d'avant la date de départ."));
      }
      const money = await this.money.moneyOf(order.orderId);
      if (!paidForDelivery(order, standing.billing, money)) {
        return await this.closeWith(order, notASale("La commande est remboursée en totalité."));
      }
      const sale = this.saleOf(order, issuer, standing.billing, money);
      return await this.follow(order, sale, money);
    } catch (error: unknown) {
      return this.report(order, entityId, refusalOf(error));
    }
  }

  private async update(order: RetailOrder, sale: RetailSale): Promise<RetailSaleRetryView> {
    return this.follow(order, sale, await this.money.moneyOf(order.orderId));
  }

  /** Suit les remboursements, écrit ce qui est neuf, et range ce qui ne passe pas. */
  private async follow(
    order: RetailOrder,
    sale: RetailSale,
    money: RetailOrderMoney,
  ): Promise<RetailSaleRetryView> {
    const [refused] = sale.followRefunds(money.refunds, money.chargedCents, {
      nextId: () => this.ids.next(),
      at: this.clock.now(),
    });
    if (sale.isNew || sale.newMovements.length > 0) {
      await this.sales.save(sale);
      await this.journal.appendAll(retailSaleFacts(sale));
    }
    if (sale.newMovements.length > 0) {
      // Déjà facturée, la vente doit un avoir pour chaque mouvement neuf.
      await this.creditNotes.reconcile(order.orderId);
    }
    return refused === undefined
      ? this.closeWith(order, { outcome: sale.isNew ? "recorded" : "up_to_date", message: null })
      : this.report(order, sale.toState().legalEntityId, refused);
  }

  /** @throws {RetailSalesNotStartedError} la société n'a pas de date. */
  private async startCovers(order: RetailOrder, issuer: Issuer): Promise<boolean> {
    const start = await this.starts.loadForSale(issuer.id);
    if (start.startsOn === null) {
      throw new RetailSalesNotStartedError(order.orderNumber, issuer.name);
    }
    return start.covers(placedOnOf(order));
  }

  private saleOf(
    order: RetailOrder,
    issuer: Issuer,
    billing: RetailOrderBilling,
    money: RetailOrderMoney,
  ): RetailSale {
    if (billing.vatShares === null) {
      throw new RetailSaleWithoutRateDetailError(order.orderNumber);
    }
    return RetailSale.record({
      id: this.ids.next(),
      orderId: order.orderId,
      orderNumber: order.orderNumber,
      legalEntityId: issuer.id,
      settledOn: billing.settledOn,
      amounts: deliveredAmountsOf(order),
      billable: { totalCents: billing.totalCents, vatShares: billing.vatShares },
      paymentAccounts: money.paymentAccounts,
      refunds: money.refunds,
      recordedAt: this.clock.now(),
    });
  }

  private async report(
    order: RetailOrder,
    legalEntityId: string | null,
    refusal: Refusal,
  ): Promise<RetailSaleRetryView> {
    const { reason, message } = refusal;
    const { orderId, orderNumber } = order;
    const changed = await this.unrecorded.report(
      { orderId, orderNumber, legalEntityId, placedOn: placedOnOf(order), reason, message },
      this.clock.now(),
    );
    if (changed && !SETUP_REASONS.has(reason)) {
      await this.journal.append(retailSaleUnrecordedFact(orderId, orderNumber, message));
    }
    return { outcome: "unrecorded", message };
  }

  private async closeWith(
    order: RetailOrder,
    view: RetailSaleRetryView,
  ): Promise<RetailSaleRetryView> {
    await this.unrecorded.close(order.orderId, this.clock.now());
    return view;
  }

  private async orderOf(orderId: string): Promise<RetailOrder> {
    const order = await this.orders.orderOf(orderId);
    if (order === null) {
      throw new RetailSaleOrderNotFoundError(orderId);
    }
    return order;
  }
}

/** Un refus, tel que la file le range. */
type Refusal = Pick<RetailSaleRefusedError, "reason" | "message">;

/** Ce qui se range ; tout le reste est une panne, et remonte. */
function refusalOf(error: unknown): Refusal {
  if (error instanceof RetailSaleRefusedError) {
    return error;
  }
  if (error instanceof InvalidRetailSaleAmountsError) {
    return { reason: "no_rate_detail", message: error.message };
  }
  throw error;
}

/**
 * La société qui vend. Une commande de particulier n'en nomme aucune : elle ne
 * se devine pas quand il y en a deux.
 */
function soleIssuerOf(order: RetailOrder, issuers: readonly Issuer[]): Issuer {
  const [issuer] = issuers;
  if (issuer === undefined) {
    throw new NoRetailSaleIssuerError(order.orderNumber);
  }
  if (issuers.length > 1) {
    throw new SeveralRetailSaleIssuersError(order.orderNumber, issuers.length);
  }
  return issuer;
}

function notASale(message: string): RetailSaleRetryView {
  return { outcome: "not_a_sale", message };
}
