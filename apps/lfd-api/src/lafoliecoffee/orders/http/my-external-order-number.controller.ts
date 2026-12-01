import type { MyExternalOrderNumberView } from "@lfd/contracts";
import { Controller, Get } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { ActingCompany } from "../../../platform/auth/acting-company.decorator.js";
import { GetExternalOrderNumberAcceptanceQuery } from "../application/queries/get-external-order-number-acceptance.query.js";

/**
 * **Le champ « Votre référence de commande » de la boutique** —
 * `GET /me/external-order-number` : la société active accepte-t-elle une
 * référence ? La société vient du contexte de la requête, jamais de l'URL ;
 * sans société active, `{ accepted: false }`.
 */
@Controller("me/external-order-number")
export class MyExternalOrderNumberController {
  constructor(private readonly queries: QueryBus) {}

  @Get()
  accepted(@ActingCompany() companyId: string | null): Promise<MyExternalOrderNumberView> {
    return this.queries.execute<GetExternalOrderNumberAcceptanceQuery, MyExternalOrderNumberView>(
      new GetExternalOrderNumberAcceptanceQuery(companyId),
    );
  }
}
