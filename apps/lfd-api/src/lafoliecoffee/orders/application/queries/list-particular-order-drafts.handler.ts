import type {
  ParticularOrderDraftPayload,
  ParticularOrderDraftSummaryContent,
  ParticularOrderDraftSummaryView,
} from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { StaffAuthorDirectory } from "../../../../staff/directory/domain/staff-author-directory.js";
import { counterParticularCardOf } from "../../../account/application/counter-particular-card.js";
import { ParticularRecordsReader } from "../../../account/domain/ports/particular-records.reader.js";
import { ParticularNoShowCountsReader } from "../../domain/ports/particular-no-show-counts.reader.js";
import { ParticularOrderDraftRepository } from "../../domain/ports/particular-order-draft.repository.js";
import { draftItemCount } from "../../domain/services/draft-item-count.js";
import { ListParticularOrderDraftsQuery } from "./list-particular-order-drafts.query.js";

/**
 * Les brouillons de particuliers en attente, montrés avant la recherche de la
 * personne : une saisie interrompue se signale sans qu'on se souvienne pour qui.
 * La personne sort telle que la recherche la montre, coordonnées masquées ; une
 * fiche qui n'est plus celle d'un particulier sort de la liste, on ne commanderait
 * plus pour elle ici.
 */
@QueryHandler(ListParticularOrderDraftsQuery)
export class ListParticularOrderDraftsHandler implements IQueryHandler<
  ListParticularOrderDraftsQuery,
  readonly ParticularOrderDraftSummaryView[]
> {
  constructor(
    private readonly drafts: ParticularOrderDraftRepository,
    private readonly particulars: ParticularRecordsReader,
    private readonly noShows: ParticularNoShowCountsReader,
    private readonly staff: StaffAuthorDirectory,
  ) {}

  async execute(): Promise<readonly ParticularOrderDraftSummaryView[]> {
    const pending = await this.drafts.pending();
    if (pending.length === 0) {
      return [];
    }
    const buyerIds = pending.map((draft) => draft.buyerUserId);
    const [people, counts, authors] = await Promise.all([
      this.particulars.recordsOf(buyerIds),
      this.noShows.countsOf(buyerIds),
      this.staff.identify(pending.map((draft) => draft.savedByStaffId)),
    ]);
    return pending.flatMap((draft) => {
      const person = people.get(draft.buyerUserId);
      return person === undefined
        ? []
        : [
            {
              person: counterParticularCardOf(person, counts.get(person.id) ?? 0),
              content: draft.payload === null ? null : contentOf(draft.payload),
              savedAt: draft.savedAt.toISOString(),
              savedByName: authors.nameOf(draft.savedByStaffId),
            },
          ];
    });
  }
}

function contentOf(payload: ParticularOrderDraftPayload): ParticularOrderDraftSummaryContent {
  // Le créneau d'un retrait est choisi ; l'heure d'une livraison, tapée et
  // peut-être incomplète, ne s'affiche pas comme convenue.
  const pickup = payload.fulfillmentMethod === "pickup";
  return {
    itemCount: draftItemCount(payload.lines),
    fulfillmentMethod: payload.fulfillmentMethod,
    pickupAddressId: pickup ? payload.pickupAddressId : null,
    requestedDeliveryDate: payload.requestedDeliveryDate,
    requestedWindow: pickup ? payload.requestedWindow : null,
    estimatedTotalCents: payload.estimatedTotalCents,
  };
}
