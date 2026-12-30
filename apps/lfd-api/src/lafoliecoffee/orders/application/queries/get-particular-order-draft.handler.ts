import type { ParticularOrderDraftView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { StaffAuthorDirectory } from "../../../../staff/directory/domain/staff-author-directory.js";
import { ParticularStandingReader } from "../../../account/domain/ports/particular-standing.reader.js";
import { ParticularOrderDraftRepository } from "../../domain/ports/particular-order-draft.repository.js";
import { ensureParticular } from "../services/particular-buyer-wall.js";
import { GetParticularOrderDraftQuery } from "./get-particular-order-draft.query.js";

/**
 * Rend le brouillon d'un particulier, ou `null` s'il n'en a pas.
 *
 * @throws {CounterParticularNotFoundError} aucun brouillon, et aucune fiche à cet identifiant.
 */
@QueryHandler(GetParticularOrderDraftQuery)
export class GetParticularOrderDraftHandler implements IQueryHandler<
  GetParticularOrderDraftQuery,
  ParticularOrderDraftView | null
> {
  constructor(
    private readonly drafts: ParticularOrderDraftRepository,
    private readonly particulars: ParticularStandingReader,
    private readonly staff: StaffAuthorDirectory,
  ) {}

  async execute({
    buyerUserId,
  }: GetParticularOrderDraftQuery): Promise<ParticularOrderDraftView | null> {
    const draft = await this.drafts.find(buyerUserId);
    if (draft === null) {
      await ensureParticular(this.particulars, buyerUserId);
      return null;
    }
    const authors = await this.staff.identify([draft.savedByStaffId]);
    return {
      ...draft.payload,
      buyerUserId,
      savedAt: draft.savedAt.toISOString(),
      savedByName: authors.nameOf(draft.savedByStaffId),
    };
  }
}
