import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import type { LeadScoreView } from "@lfd/backoffice-contracts";
import { ArchivedCompaniesReader } from "../../domain/ports/archived-companies.reader.js";
import { LeadScoreReader } from "../../domain/ports/lead-score.reader.js";
import { cockpitQueue } from "../cockpit-queue.js";
import { GetCockpitQuery } from "./get-cockpit.query.js";

/** Lit la queue top-5 du read-model, sans les comptes supprimés depuis. */
@QueryHandler(GetCockpitQuery)
export class GetCockpitHandler implements IQueryHandler<GetCockpitQuery, LeadScoreView[]> {
  constructor(
    private readonly reader: LeadScoreReader,
    private readonly archived: ArchivedCompaniesReader,
  ) {}

  execute(): Promise<LeadScoreView[]> {
    return cockpitQueue(this.reader, this.archived);
  }
}
