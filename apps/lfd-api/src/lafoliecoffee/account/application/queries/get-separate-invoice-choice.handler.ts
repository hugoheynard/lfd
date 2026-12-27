import type { SeparateInvoiceChoiceView } from "@lfd/contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { CompanyNotFoundError } from "../../domain/errors/account-errors.js";
import { SeparateInvoiceChoiceReader } from "../../domain/ports/separate-invoice-choice.reader.js";
import { GetSeparateInvoiceChoiceQuery } from "./get-separate-invoice-choice.query.js";

/**
 * Le réglage pour la carte de la fiche client, et le principal chez qui il
 * s'ouvre quand la société ne paie pas ses factures.
 *
 * @throws {CompanyNotFoundError} la société n'existe pas.
 */
@QueryHandler(GetSeparateInvoiceChoiceQuery)
export class GetSeparateInvoiceChoiceHandler implements IQueryHandler<
  GetSeparateInvoiceChoiceQuery,
  SeparateInvoiceChoiceView
> {
  constructor(
    private readonly choices: SeparateInvoiceChoiceReader,
    private readonly clock: Clock,
  ) {}

  async execute(query: GetSeparateInvoiceChoiceQuery): Promise<SeparateInvoiceChoiceView> {
    const view = await this.choices.read(query.companyId, this.clock.now());
    if (view === null) {
      throw new CompanyNotFoundError(query.companyId);
    }
    return view;
  }
}
