import { withCatalogueSnapshot } from "../../../catalog/application/catalogue-snapshot-scope.js";
import { Clock } from "../../../../platform/time/clock.js";
import type { OrderRevisionQuoteView } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import type { RevisableOrder } from "../../revision/domain/entities/order-revision.js";
import { OrderChangeNotQuotableError } from "../../domain/errors/order-change-quote-errors.js";
import { standingRevisionErrorOf } from "../../revision/domain/errors/order-revision-errors.js";
import type { RevisionVerdict } from "../../revision/domain/services/order-revisability.js";
import { OrderRevisabilityReading } from "../../revision/application/services/order-revisability-reading.js";
import { OrderRevising } from "../../revision/application/services/order-revising.service.js";
import { quoteViewOf } from "../../revision/application/services/revision-quote-view.js";
import { RevisionWall } from "../../revision/application/services/revision-wall.js";
import { admitStaffItemLimits } from "../../revision/domain/services/revision-item-limits.js";
import { QuoteOrderChangeRequestQuery } from "./quote-order-change-request.query.js";

/**
 * **Le devis d'une demande de modification** (voir
 * `documentation/commandes/modification/modifier-une-commande.md`, § 2.5 « La demande après l'heure limite » (M4) ; décision de
 * Hugo du 2026-10-23 : « oui montre le nouveau total au client »).
 *
 * Le mur du client (`RevisionWall`, celui de `GET /orders/:id` : hors mur,
 * `404`), puis LA règle de la modification lue pour le client — celle que
 * `ChangeableOrderReader` réduit pour `RequestOrderChange` : seul « trop
 * tard » (`past_cutoff`) est admis. Puis la MÊME recomposition que la
 * modification, aux règles de l'équipe, qui l'appliquera : prix d'origine
 * pour une ligne déjà présente, prix du jour pour une nouvelle.
 *
 * Indicatif : la demande ne range aucun montant, l'équipe recalcule à
 * l'application sur la commande telle qu'elle sera.
 */
@QueryHandler(QuoteOrderChangeRequestQuery)
export class QuoteOrderChangeRequestHandler implements IQueryHandler<
  QuoteOrderChangeRequestQuery,
  OrderRevisionQuoteView
> {
  constructor(
    private readonly wall: RevisionWall,
    private readonly reading: OrderRevisabilityReading,
    private readonly revising: OrderRevising,
    private readonly clock: Clock,
  ) {}

  /** Le devis lit le catalogue en mémoire ; rien n'est écrit ici. */
  execute(query: QuoteOrderChangeRequestQuery): Promise<OrderRevisionQuoteView> {
    return withCatalogueSnapshot(() => this.answer(query));
  }

  private async answer(query: QuoteOrderChangeRequestQuery): Promise<OrderRevisionQuoteView> {
    const author = { kind: "customer", userId: query.actorUserId } as const;
    const current = await this.wall.find(query.orderId, author);
    ensureRequestable(current, await this.reading.verdictOf(current, "customer", "request"));
    const quoted = await this.revising.quote(current, query.content, author, {
      requireChange: false,
      rulesOf: "staff",
      decidedAt: this.clock.now(),
    });
    // Le devis du client ne passe outre aucune limite de produit : il refuse
    // la ligne qu'elle ferme. Seule l'équipe qui applique la demande le peut,
    // avec le droit et un motif.
    admitStaffItemLimits(quoted.itemLimits, quoted.revision.state.lines);
    return quoteViewOf(current, quoted);
  }
}

/**
 * @throws {OrderChangeNotQuotableError} encore modifiable, ou au plan.
 * @throws le refus commun du geste (carte, engagée, annulée…), avec sa phrase.
 */
function ensureRequestable(order: RevisableOrder, verdict: RevisionVerdict): void {
  if (verdict.revisable) {
    throw new OrderChangeNotQuotableError(order.orderNumber, "still_revisable");
  }
  const { block } = verdict;
  switch (block.kind) {
    // Une commande sur stock que le circuit ne sert plus au client
    // (`shelf_closed`) : l'équipe l'applique sous ses propres gardes (lot L5).
    case "past_cutoff":
    case "shelf_closed":
      return;
    case "plan_closed":
      throw new OrderChangeNotQuotableError(order.orderNumber, "in_preparation");
    default:
      throw standingRevisionErrorOf(order.orderId, block);
  }
}
