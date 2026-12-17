import { Module } from "@nestjs/common";

import { GetCompanyAccessHandler } from "./access/application/get-company-access.js";
import { GrantCompanyAccessHandler } from "./access/application/grant-company-access.js";
import { ListMyCompaniesHandler } from "./access/application/list-my-companies.js";
import { RevokeCompanyAccessHandler } from "./access/application/revoke-company-access.js";
import { CompanyAccessReader } from "./access/domain/ports/company-access.reader.js";
import { CompanyAccessRepository } from "./access/domain/ports/company-access.repository.js";
import { CompanyScopes } from "./access/domain/ports/company-scopes.js";
import { AdminManagedCompaniesController } from "./access/http/admin-managed-companies.controller.js";
import { AdminCompanyAccessController } from "./access/http/admin-company-access.controller.js";
import { PrismaCompanyAccessReader } from "./access/infrastructure/prisma-company-access.reader.js";
import { PrismaCompanyAccessRepository } from "./access/infrastructure/prisma-company-access.repository.js";
import { PrismaCompanyScopes } from "./access/infrastructure/prisma-company-scopes.js";

/**
 * **Le programme** — ce qui se prépare avant de vendre : lieux, thèmes,
 * événements, rendez-vous (`documentation/folie-event/plan-e1.md`, § 5), et le
 * mur entre sociétés qu'ils portent tous (§ 6).
 *
 * Les noms des sociétés et de l'équipe viennent des lectures publiées par
 * `legal-entities` et `staff`, dont les modules sont globaux.
 */
@Module({
  controllers: [AdminCompanyAccessController, AdminManagedCompaniesController],
  providers: [
    { provide: CompanyAccessRepository, useClass: PrismaCompanyAccessRepository },
    { provide: CompanyAccessReader, useClass: PrismaCompanyAccessReader },
    { provide: CompanyScopes, useClass: PrismaCompanyScopes },
    GrantCompanyAccessHandler,
    RevokeCompanyAccessHandler,
    GetCompanyAccessHandler,
    ListMyCompaniesHandler,
  ],
  // Le journal d'activité suit le même mur : `appBootstrap/` le lui relie.
  exports: [CompanyScopes],
})
export class FolieEventProgrammeModule {}
