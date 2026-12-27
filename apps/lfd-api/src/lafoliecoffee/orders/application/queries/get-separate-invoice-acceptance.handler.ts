import type { MySeparateInvoiceView } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { accountStanding } from "../../../shared/account-settlement/account-settlement.js";
import { OrderCompanyNotFoundError } from "../../domain/errors/order-errors.js";
import { OrderGuardReader } from "../../domain/ports/order-guard.reader.js";
import { OrderPayerReader } from "../../domain/ports/order-payer.reader.js";
import { PayerCommitmentRequirements } from "../../domain/ports/payer-commitment-requirements.js";
import { SeparateInvoiceChoicePolicy } from "../../domain/ports/separate-invoice-choice-policy.js";
import { orderPayerInHouseOf, orderPayerOrNull } from "../../domain/services/order-payer.js";
import { separateInvoiceTermsFor } from "../services/separate-invoice-choice.js";
import { GetSeparateInvoiceAcceptanceQuery } from "./get-separate-invoice-acceptance.query.js";

const REFUSED: MySeparateInvoiceView = { accepted: false };

/**
 * La case du panier, jugée par les règles mêmes de la passation : le payeur
 * qu'elle retiendrait, le choix qui lui est ouvert, puis le compte qui règle
 * (`accountStanding`) — une case montrée n'est pas refusée ensuite. Une lecture
 * d'affichage : ce que la passation refuserait rend `accepted: false`.
 *
 * @throws {OrderCompanyNotFoundError} la société n'existe pas.
 */
@QueryHandler(GetSeparateInvoiceAcceptanceQuery)
export class GetSeparateInvoiceAcceptanceHandler implements IQueryHandler<
  GetSeparateInvoiceAcceptanceQuery,
  MySeparateInvoiceView
> {
  constructor(
    private readonly payers: OrderPayerReader,
    private readonly choices: SeparateInvoiceChoicePolicy,
    private readonly requirements: PayerCommitmentRequirements,
    private readonly guard: OrderGuardReader,
    private readonly clock: Clock,
  ) {}

  async execute(query: GetSeparateInvoiceAcceptanceQuery): Promise<MySeparateInvoiceView> {
    const { companyId } = query;
    if (companyId === null) {
      return REFUSED;
    }
    const standing = await this.payers.standingAt(companyId, this.clock.now());
    if (standing === null) {
      throw new OrderCompanyNotFoundError(companyId);
    }
    const payerId = orderPayerOrNull(standing);
    const terms = await separateInvoiceTermsFor(
      { payerId, inHouse: orderPayerInHouseOf(standing) },
      { choices: this.choices, requirements: this.requirements },
    );
    if (terms === null) {
      return REFUSED;
    }
    return { accepted: (await accountStanding(this.guard, { companyId, payerId })) === "granted" };
  }
}
