import type { CompanyScope } from "../../../access/domain/company-scope.js";
import type { ProgrammeStatus } from "../../../shared/domain/seen-version.js";
import type { VenueSnapshot } from "../entities/venue.js";

export interface VenueFilters {
  readonly status: ProgrammeStatus;
  readonly legalEntityId?: string | undefined;
}

/** La lecture, bornée aux sociétés de la personne. */
export abstract class VenueReader {
  abstract list(filters: VenueFilters, scope: CompanyScope): Promise<readonly VenueSnapshot[]>;
  abstract one(id: string, scope: CompanyScope): Promise<VenueSnapshot | null>;
}
