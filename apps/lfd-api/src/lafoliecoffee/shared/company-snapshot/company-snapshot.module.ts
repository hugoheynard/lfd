import { Module } from "@nestjs/common";

import { CompanySnapshots } from "./domain/company-snapshot.js";
import { StampedCompanySnapshots } from "./infrastructure/stamped-company-snapshots.js";

/**
 * La société en mémoire, pour les contextes du bloc qui lisent une société
 * par son identifiant. Une seule instance : une seule mémoire.
 */
@Module({
  providers: [{ provide: CompanySnapshots, useClass: StampedCompanySnapshots }],
  exports: [CompanySnapshots],
})
export class CompanySnapshotModule {}
