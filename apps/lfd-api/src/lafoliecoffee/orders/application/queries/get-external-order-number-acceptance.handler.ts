import type { MyExternalOrderNumberView } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { ExternalOrderNumberPolicy } from "../../domain/ports/external-order-number-policy.js";
import { GetExternalOrderNumberAcceptanceQuery } from "./get-external-order-number-acceptance.query.js";

/**
 * Le réglage effectif de la société qui commanderait, lu par le port même
 * de la passation (`ExternalOrderNumberPolicy`) : la valeur propre, sinon
 * l'héritage du principal, sinon non. L'écran ne peut donc pas afficher un
 * champ que la passation refuserait, ni taire un champ qu'elle accepte. Une
 * lecture d'affichage : le refus reste à la passation.
 */
@QueryHandler(GetExternalOrderNumberAcceptanceQuery)
export class GetExternalOrderNumberAcceptanceHandler implements IQueryHandler<
  GetExternalOrderNumberAcceptanceQuery,
  MyExternalOrderNumberView
> {
  constructor(private readonly policy: ExternalOrderNumberPolicy) {}

  async execute(query: GetExternalOrderNumberAcceptanceQuery): Promise<MyExternalOrderNumberView> {
    if (query.companyId === null) {
      return { accepted: false };
    }
    return { accepted: await this.policy.acceptsFor(query.companyId) };
  }
}
