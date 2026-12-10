import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";
import type { LegalEntityRecordView } from "@lfd/contracts";

import { StaffAuthorDirectory } from "../../../../staff/directory/domain/staff-author-directory.js";
import { EntityRecords } from "../../../channels/readings/entity-records.js";
import { ListLegalEntityRecordsQuery } from "./legal-entity-queries.js";
import { proposerReferences, toLegalEntityRecordView } from "./legal-entity-record-view.js";

/**
 * Toutes les sociétés, dans l'ordre du port (en service d'abord, puis par
 * nom). Les auteurs des comptes en attente se résolvent en une lecture pour
 * toute la liste, pas une par fiche.
 */
@QueryHandler(ListLegalEntityRecordsQuery)
export class ListLegalEntityRecordsHandler implements IQueryHandler<
  ListLegalEntityRecordsQuery,
  readonly LegalEntityRecordView[]
> {
  constructor(
    private readonly records: EntityRecords,
    private readonly authors: StaffAuthorDirectory,
  ) {}

  async execute(): Promise<readonly LegalEntityRecordView[]> {
    const records = await this.records.list();
    const authors = await this.authors.identify(proposerReferences(records));
    return records.map((record) => toLegalEntityRecordView(record, authors));
  }
}
