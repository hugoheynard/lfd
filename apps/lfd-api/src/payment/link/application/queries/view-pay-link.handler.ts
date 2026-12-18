import { instantToLocal } from "@lfd/contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import type {
  PayableSubjectQuote,
  UnpayableSubjectQuote,
} from "../../../channels/subjects/linkable-subject.js";
import { LinkableSubjects } from "../../../channels/subjects/linkable-subjects.js";
import { SubjectNotLinkableError } from "../../domain/errors/pay-link-errors.js";
import { LivePayLinkLookup } from "../live-pay-link-lookup.js";
import { ViewPayLinkQuery } from "./view-pay-link.query.js";

/**
 * Ce que la page publique montre : le devis du sujet et, quand il est dû,
 * s'il est **en retard** — son échéance passée, au jour de Paris lu sur
 * l'horloge du serveur. Un lien n'expire pas à l'échéance : il reste
 * payable, la page le dit en retard.
 */
export type PayLinkPageQuote =
  (PayableSubjectQuote & { readonly overdue: boolean }) | UnpayableSubjectQuote;

/**
 * Rend le devis du sujet, lu à chaque ouverture (§2.3) : un sujet réglé ou
 * annulé se dit `payable: false`, sans 404 — le lien existe toujours.
 */
@QueryHandler(ViewPayLinkQuery)
export class ViewPayLinkHandler implements IQueryHandler<ViewPayLinkQuery, PayLinkPageQuote> {
  constructor(
    private readonly lookup: LivePayLinkLookup,
    private readonly linkables: LinkableSubjects,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {PayLinkNotFoundError} jeton inconnu ou lien révoqué.
   * @throws {SubjectNotLinkableError} le type du lien n'a plus d'implémenteur.
   */
  async execute(query: ViewPayLinkQuery): Promise<PayLinkPageQuote> {
    const link = await this.lookup.of(query.token);
    const linkable = this.linkables.forType(link.subjectType);
    if (linkable === null) {
      throw new SubjectNotLinkableError(link.subjectType);
    }
    const quote = await linkable.quote({ type: link.subjectType, id: link.subjectId });
    if (!quote.payable) {
      return quote;
    }
    const today = instantToLocal(this.clock.now()).day;
    return { ...quote, overdue: quote.dueOn !== null && quote.dueOn < today };
  }
}
