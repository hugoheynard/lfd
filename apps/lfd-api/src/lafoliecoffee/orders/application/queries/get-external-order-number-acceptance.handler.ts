import type { MyExternalOrderNumberView } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { ExternalOrderNumberPolicy } from "../../domain/ports/external-order-number-policy.js";
import { GetExternalOrderNumberAcceptanceQuery } from "./get-external-order-number-acceptance.query.js";
import { CompanySnapshots } from "../../../shared/company-snapshot/domain/company-snapshot.js";
import { requireKnownClient } from "../../../shared/company-snapshot/domain/known-client.js";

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
  constructor(
    private readonly policy: ExternalOrderNumberPolicy,
    private readonly companies: CompanySnapshots,
  ) {}

  async execute(query: GetExternalOrderNumberAcceptanceQuery): Promise<MyExternalOrderNumberView> {
    if (query.companyId === null) {
      return { accepted: false };
    }
    const accepted = await this.policy.acceptsFor(query.companyId);
    if (!accepted) {
      await requireKnownClient(this.companies, query.companyId);
    }
    return { accepted };
  }
}
