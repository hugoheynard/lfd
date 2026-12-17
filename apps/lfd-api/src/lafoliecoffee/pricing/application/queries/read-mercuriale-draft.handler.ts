import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";
import type { MercurialeDraftView } from "@lfd/contracts";

import { StaffAuthorDirectory } from "../../../../staff/directory/domain/staff-author-directory.js";
import { MercurialeDraftStore } from "../ports/mercuriale-draft.store.js";
import { ReadMercurialeDraftQuery } from "./read-mercuriale-draft.query.js";
import { CompanySnapshots } from "../../../shared/company-snapshot/domain/company-snapshot.js";
import { requireKnownClient } from "../../../shared/company-snapshot/domain/known-client.js";

/**
 * Le brouillon d'un client, avec le NOM de qui l'a touché en dernier — une
 * négociation se reprend souvent à deux (`architecture-journalisation.md` §12,
 * D3).
 */
@QueryHandler(ReadMercurialeDraftQuery)
export class ReadMercurialeDraftHandler implements IQueryHandler<
  ReadMercurialeDraftQuery,
  MercurialeDraftView | null
> {
  constructor(
    private readonly drafts: MercurialeDraftStore,
    private readonly staffAuthors: StaffAuthorDirectory,
    private readonly companies: CompanySnapshots,
  ) {}

  async execute(query: ReadMercurialeDraftQuery): Promise<MercurialeDraftView | null> {
    const draft = await this.drafts.forCompany(query.companyId);
    if (draft === null) {
      await requireKnownClient(this.companies, query.companyId);
      return null;
    }
    const authors = await this.staffAuthors.identify([draft.updatedBy]);
    return { ...draft, updatedByName: authors.nameOf(draft.updatedBy) };
  }
}
