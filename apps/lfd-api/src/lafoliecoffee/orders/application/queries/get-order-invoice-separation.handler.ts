import type { InvoiceSeparationView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { InHousePayerReader } from "../../../account/domain/ports/in-house-payer.reader.js";
import { OrderNotFoundError } from "../../domain/errors/order-errors.js";
import { AccountOrderEngagementReader } from "../../domain/ports/account-order-engagement.js";
import { ExpectedInvoicePeriodReader } from "../../domain/ports/expected-invoice-period.reader.js";
import { OrderInvoiceSeparationReader } from "../../domain/ports/order-invoice-separation.reader.js";
import { PayerCommitmentRequirements } from "../../domain/ports/payer-commitment-requirements.js";
import { QuotedOrdersReader } from "../../domain/ports/quoted-orders.reader.js";
import { readSeparationFacts } from "../services/separation-facts.js";
import { GetOrderInvoiceSeparationQuery } from "./get-order-invoice-separation.query.js";

const NOT_CONCERNED: InvoiceSeparationView = {
  concerned: false,
  separateOrder: null,
  refusal: null,
  expectedPeriodLabel: null,
  invoiceNumber: null,
};

/**
 * La carte « Facturation » d'une commande : sur quelle facture elle part, si le
 * choix peut changer — par la règle même du geste —, la période prévue, puis
 * le numéro de sa facture.
 *
 * @throws {OrderNotFoundError} commande inconnue.
 */
@QueryHandler(GetOrderInvoiceSeparationQuery)
export class GetOrderInvoiceSeparationHandler implements IQueryHandler<
  GetOrderInvoiceSeparationQuery,
  InvoiceSeparationView
> {
  constructor(
    private readonly separations: OrderInvoiceSeparationReader,
    private readonly engagement: AccountOrderEngagementReader,
    private readonly quoted: QuotedOrdersReader,
    private readonly requirements: PayerCommitmentRequirements,
    private readonly inHouse: InHousePayerReader,
    private readonly periods: ExpectedInvoicePeriodReader,
  ) {}

  async execute(query: GetOrderInvoiceSeparationQuery): Promise<InvoiceSeparationView> {
    const order = await this.separations.find(query.orderId);
    if (order === null) {
      throw new OrderNotFoundError(query.orderId);
    }
    const { engagement, quoted, requirements, inHouse } = this;
    const facts = await readSeparationFacts({ engagement, quoted, requirements, inHouse }, order);
    if (order.noPeriodInvoice(facts.payerInHouse) !== null) {
      return NOT_CONCERNED;
    }
    const standing = facts.standings.get(order.orderId)?.engagement ?? null;
    const invoiceNumber = standing?.kind === "invoiced" ? standing.invoiceNumber : null;
    return {
      concerned: true,
      separateOrder: order.separateOrder,
      refusal: order.refusalToChange(facts)?.message ?? null,
      expectedPeriodLabel:
        invoiceNumber === null ? await this.periods.periodLabelOf(order.orderId) : null,
      invoiceNumber,
    };
  }
}
