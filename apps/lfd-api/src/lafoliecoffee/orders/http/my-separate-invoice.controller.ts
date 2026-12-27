import type { MySeparateInvoiceView } from "@lfd/contracts";
import { Controller, Get } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { ActingCompany } from "../../../platform/auth/acting-company.decorator.js";
import { GetSeparateInvoiceAcceptanceQuery } from "../application/queries/get-separate-invoice-acceptance.query.js";

/**
 * **La case « Facturer cette commande à part » du panier** —
 * `GET /me/separate-invoice`. La société vient du contexte de la requête,
 * jamais de l'URL ; sans société active, `{ accepted: false }`.
 */
@Controller("me/separate-invoice")
export class MySeparateInvoiceController {
  constructor(private readonly queries: QueryBus) {}

  @Get()
  accepted(@ActingCompany() companyId: string | null): Promise<MySeparateInvoiceView> {
    return this.queries.execute<GetSeparateInvoiceAcceptanceQuery, MySeparateInvoiceView>(
      new GetSeparateInvoiceAcceptanceQuery(companyId),
    );
  }
}
