import { Injectable } from "@nestjs/common";

import { EntitiesInService } from "../../../../../legal-entities/channels/readings/index.js";
import { IdGenerator } from "../../../../../platform/id/id-generator.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { CardInvoicingReader } from "../../../domain/ports/card-invoicing.reader.js";
import type { RetailSale } from "../../domain/entities/retail-sale.js";
import type { RetailSalesStart } from "../../domain/entities/retail-sales-start.js";
import {
  PastRetailSaleAfterStartError,
  PastRetailSaleAlreadyRecordedError,
  PastRetailSaleForProOrderError,
  PastRetailSaleNotDeducibleError,
  PastRetailSaleWithoutStartDateError,
} from "../../domain/errors/past-retail-sale-errors.js";
import { RetailOrderMoneyReader } from "../../domain/ports/retail-order.reader.js";
import {
  assertPaidForDelivery,
  deducedAmountsOf,
  settledBillingOf,
} from "../../domain/services/past-retail-sale.js";
import {
  deliveredAmountsOf,
  deliveredRatesOf,
  placedOnOf,
  type RetailOrder,
  type RetailOrderBilling,
  type RetailOrderMoney,
} from "../../domain/services/retail-order.js";
import { composeRetailSale } from "../../domain/services/retail-sale-composition.js";
import { soleIssuerOf } from "../../domain/services/retail-sale-issuer.js";
import type { RetailSaleAmounts } from "../../domain/value-objects/retail-sale-amounts.js";

/** La commande à juger, et ce que l'appelant en a lu. */
export interface PastRetailSaleCandidate {
  readonly order: RetailOrder;
  readonly alreadyRecorded: boolean;
  /**
   * La date de départ d'une société : verrouillée pour le geste, simplement lue
   * pour l'écran.
   */
  readonly startOf: (legalEntityId: string) => Promise<RetailSalesStart>;
  /** Qui l'enregistre ; absent pour l'écran, qui n'enregistre rien. */
  readonly staffId?: string;
}

/** La vente que le geste écrirait, et l'argent dont ses remboursements se lisent. */
export interface PastRetailSale {
  readonly sale: RetailSale;
  readonly money: RetailOrderMoney;
}

/**
 * **Cette commande d'avant la date de départ peut-elle avoir sa vente ?** — une
 * seule règle, pour l'écran qui offre le geste et pour le geste, qui la rejuge
 * sous le verrou. Tout y est jugé comme à l'enregistrement automatique
 * (`RetailSaleRecorder`), par les mêmes fonctions, sauf la date.
 */
@Injectable()
export class PastRetailSaleEligibility {
  constructor(
    private readonly entities: EntitiesInService,
    private readonly money: RetailOrderMoneyReader,
    private readonly delivered: CardInvoicingReader,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  /** @throws {BusinessError} le premier refus, nommé. */
  async judge(candidate: PastRetailSaleCandidate): Promise<PastRetailSale> {
    const { order, staffId } = candidate;
    const { orderId, orderNumber } = order;
    if (order.clientele !== "public") {
      throw new PastRetailSaleForProOrderError(orderNumber);
    }
    if (candidate.alreadyRecorded) {
      throw new PastRetailSaleAlreadyRecordedError(orderNumber);
    }
    const issuer = soleIssuerOf(orderNumber, await this.entities.list());
    const start = await candidate.startOf(issuer.id);
    if (start.startsOn === null) {
      throw new PastRetailSaleWithoutStartDateError(orderNumber, issuer.name);
    }
    if (start.covers(placedOnOf(order))) {
      throw new PastRetailSaleAfterStartError(orderNumber);
    }
    const billing = settledBillingOf(order);
    const money = await this.money.moneyOf(orderId);
    assertPaidForDelivery(order, billing, money);
    const sale = composeRetailSale({
      id: this.ids.next(),
      order,
      legalEntityId: issuer.id,
      billing,
      amounts: await this.amountsOf(order, billing),
      money,
      recordedAt: this.clock.now(),
      ...(staffId === undefined ? {} : { recordedByStaffId: staffId }),
    });
    return { sale, money };
  }

  /** Le détail figé quand il existe ; sinon celui que la commande redonne exactement. */
  private async amountsOf(
    order: RetailOrder,
    billing: RetailOrderBilling,
  ): Promise<RetailSaleAmounts> {
    if (deliveredRatesOf(order) !== null) {
      return deliveredAmountsOf(order);
    }
    const candidate = await this.delivered.candidate(order.orderId);
    if (candidate === null) {
      throw new PastRetailSaleNotDeducibleError(order.orderNumber);
    }
    return deducedAmountsOf(order.orderNumber, candidate.frozen, billing);
  }
}
