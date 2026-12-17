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
import { PosterCarriers } from "./posters/domain/poster-carriers.js";
import { PrismaPosterCarriers } from "./posters/infrastructure/prisma-poster-carriers.js";
import { PosterMediaCarriers } from "./posters/media/poster-media-carriers.js";
import { ProgrammeDesk } from "./shared/application/programme-desk.js";
import { ArchiveThemeHandler } from "./theme/application/archive-theme.js";
import { CorrectThemeHandler } from "./theme/application/correct-theme.js";
import { DeclareThemeHandler } from "./theme/application/declare-theme.js";
import { DuplicateThemeHandler } from "./theme/application/duplicate-theme.js";
import { GetThemeHandler } from "./theme/application/get-theme.js";
import { ListThemesHandler } from "./theme/application/list-themes.js";
import { RestoreThemeHandler } from "./theme/application/restore-theme.js";
import { ThemeReader } from "./theme/domain/ports/theme.reader.js";
import { PrismaThemeReader } from "./theme/infrastructure/prisma-theme.reader.js";
import { ThemeRepository } from "./theme/domain/ports/theme.repository.js";
import { PrismaThemeRepository } from "./theme/infrastructure/prisma-theme.repository.js";
import { AdminEventThemesController } from "./theme/http/admin-event-themes.controller.js";
import { ArchiveVenueHandler } from "./venue/application/archive-venue.js";
import { CorrectVenueHandler } from "./venue/application/correct-venue.js";
import { DeclareVenueHandler } from "./venue/application/declare-venue.js";
import { GetVenueHandler } from "./venue/application/get-venue.js";
import { ListVenuesHandler } from "./venue/application/list-venues.js";
import { RestoreVenueHandler } from "./venue/application/restore-venue.js";
import { VenueReader } from "./venue/domain/ports/venue.reader.js";
import { PrismaVenueReader } from "./venue/infrastructure/prisma-venue.reader.js";
import { VenueRepository } from "./venue/domain/ports/venue.repository.js";
import { PrismaVenueRepository } from "./venue/infrastructure/prisma-venue.repository.js";
import { AdminEventVenuesController } from "./venue/http/admin-event-venues.controller.js";

/**
 * **Le programme** — ce qui se prépare avant de vendre : lieux, thèmes,
 * événements, rendez-vous (`documentation/folie-event/plan-e1.md`, § 5), et le
 * mur entre sociétés qu'ils portent tous (§ 6).
 *
 * Les noms des sociétés et de l'équipe viennent des lectures publiées par
 * `legal-entities` et `staff`, dont les modules sont globaux.
 */
@Module({
  controllers: [
    AdminCompanyAccessController,
    AdminManagedCompaniesController,
    AdminEventVenuesController,
    AdminEventThemesController,
  ],
  providers: [
    { provide: CompanyAccessRepository, useClass: PrismaCompanyAccessRepository },
    { provide: CompanyAccessReader, useClass: PrismaCompanyAccessReader },
    { provide: CompanyScopes, useClass: PrismaCompanyScopes },
    GrantCompanyAccessHandler,
    RevokeCompanyAccessHandler,
    GetCompanyAccessHandler,
    ListMyCompaniesHandler,
    ProgrammeDesk,
    { provide: PosterCarriers, useClass: PrismaPosterCarriers },
    PosterMediaCarriers,
    ArchiveThemeHandler,
    CorrectThemeHandler,
    DeclareThemeHandler,
    DuplicateThemeHandler,
    GetThemeHandler,
    ListThemesHandler,
    RestoreThemeHandler,
    { provide: ThemeReader, useClass: PrismaThemeReader },
    { provide: ThemeRepository, useClass: PrismaThemeRepository },
    ArchiveVenueHandler,
    CorrectVenueHandler,
    DeclareVenueHandler,
    GetVenueHandler,
    ListVenuesHandler,
    RestoreVenueHandler,
    { provide: VenueReader, useClass: PrismaVenueReader },
    { provide: VenueRepository, useClass: PrismaVenueRepository },
  ],
  // Le journal d'activité suit le même mur, et la médiathèque demande qui
  // montre une image : `appBootstrap/` les relie.
  exports: [CompanyScopes, PosterMediaCarriers],
})
export class FolieEventProgrammeModule {}
