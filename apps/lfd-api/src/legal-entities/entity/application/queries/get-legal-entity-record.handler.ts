import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";
import type { LegalEntityRecordView } from "@lfd/contracts";

import { StaffAuthorDirectory } from "../../../../staff/directory/domain/staff-author-directory.js";
import { EntityRecords } from "../../../channels/readings/entity-records.js";
import { LegalEntityNotFoundError } from "../../domain/errors/legal-entity-errors.js";
import { GetLegalEntityRecordQuery } from "./legal-entity-queries.js";
import { proposerReferences, toLegalEntityRecordView } from "./legal-entity-record-view.js";

/**
 * La fiche d'une société, lue par son bloc seul.
 *
 * Refuse en 404 plutôt que de rendre `null` : l'écran vient d'un lien, et
 * « cette entité n'existe pas » est une réponse. Le port rend `null` ; c'est
 * le handler qui dit ce que l'absence veut dire ici.
 */
@QueryHandler(GetLegalEntityRecordQuery)
export class GetLegalEntityRecordHandler implements IQueryHandler<
  GetLegalEntityRecordQuery,
  LegalEntityRecordView
> {
  constructor(
    private readonly records: EntityRecords,
    private readonly authors: StaffAuthorDirectory,
  ) {}

  async execute(query: GetLegalEntityRecordQuery): Promise<LegalEntityRecordView> {
    const record = await this.records.of(query.legalEntityId);
    if (record === null) {
      throw new LegalEntityNotFoundError(query.legalEntityId);
    }
    const authors = await this.authors.identify(proposerReferences([record]));
    return toLegalEntityRecordView(record, authors);
  }
}
