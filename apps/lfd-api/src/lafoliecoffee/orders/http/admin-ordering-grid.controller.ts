import type { ClientOrderingFactsView } from "@lfd/contracts";
import { Controller, Get, Param } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { GetClientOrderingFactsQuery } from "../application/queries/get-client-ordering-facts.query.js";

/**
 * **« Voir pour un client »** de la page « Qui commande »
 * (`plan-qui-commande-et-comment.md`, § 3.7) : ce que le serveur sait d'une
 * société ou d'un particulier, que la grille place dans ses cases. Sous le
 * droit de la fiche client (`b2b_companies`, en lecture) : la page montre
 * l'ouverture, le crédit et la nature d'un client, rien de plus que sa fiche.
 */
@Controller("admin/ordering-grid")
@AdminSurface("b2b_companies")
export class AdminOrderingGridController {
  constructor(private readonly queries: QueryBus) {}

  /** `404` si la société n'existe pas. */
  @Get("companies/:companyId")
  company(@Param("companyId") companyId: string): Promise<ClientOrderingFactsView> {
    return this.queries.execute<GetClientOrderingFactsQuery, ClientOrderingFactsView>(
      new GetClientOrderingFactsQuery({ kind: "company", companyId }),
    );
  }

  /** `404` sans fiche ; `409` pour une fiche rattachée à une société ou désactivée. */
  @Get("particulars/:userId")
  particular(@Param("userId") userId: string): Promise<ClientOrderingFactsView> {
    return this.queries.execute<GetClientOrderingFactsQuery, ClientOrderingFactsView>(
      new GetClientOrderingFactsQuery({ kind: "particular", userId }),
    );
  }
}
