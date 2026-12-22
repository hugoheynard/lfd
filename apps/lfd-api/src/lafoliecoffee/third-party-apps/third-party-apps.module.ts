import { Module } from "@nestjs/common";

import { ArchiveThirdPartyAppHandler } from "./application/commands/archive-third-party-app.handler.js";
import { CreateThirdPartyAppHandler } from "./application/commands/create-third-party-app.handler.js";
import { RenameThirdPartyAppHandler } from "./application/commands/rename-third-party-app.handler.js";
import { UnarchiveThirdPartyAppHandler } from "./application/commands/unarchive-third-party-app.handler.js";
import { ListThirdPartyAppsHandler } from "./application/queries/list-third-party-apps.handler.js";
import { ThirdPartyAppChoices } from "./domain/ports/third-party-app-choices.js";
import { ThirdPartyAppListRepository } from "./domain/ports/third-party-app-list.repository.js";
import { ThirdPartyAppListing } from "./domain/ports/third-party-app-listing.js";
import { AdminThirdPartyAppsController } from "./http/admin-third-party-apps.controller.js";
import { PrismaThirdPartyAppChoices } from "./infrastructure/prisma-third-party-app-choices.js";
import { PrismaThirdPartyAppListRepository } from "./infrastructure/prisma-third-party-app-list.repository.js";
import { PrismaThirdPartyAppListing } from "./infrastructure/prisma-third-party-app-listing.js";

/**
 * **Les applications tierces** — la liste réglable des applications qui
 * encaissent à notre place (`commande-particulier-reglee-en-boutique.md`, § 8.2).
 * Possède `public.third_party_apps` et n'exporte que sa lecture publiée,
 * `ThirdPartyAppChoices`, que la passation des commandes lit.
 */
@Module({
  controllers: [AdminThirdPartyAppsController],
  providers: [
    CreateThirdPartyAppHandler,
    RenameThirdPartyAppHandler,
    ArchiveThirdPartyAppHandler,
    UnarchiveThirdPartyAppHandler,
    ListThirdPartyAppsHandler,
    { provide: ThirdPartyAppListRepository, useClass: PrismaThirdPartyAppListRepository },
    { provide: ThirdPartyAppListing, useClass: PrismaThirdPartyAppListing },
    { provide: ThirdPartyAppChoices, useClass: PrismaThirdPartyAppChoices },
  ],
  exports: [ThirdPartyAppChoices],
})
export class ThirdPartyAppsModule {}
