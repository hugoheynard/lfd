import { Logger, Module, type OnModuleInit } from "@nestjs/common";

import { StaffCaches } from "./staff-caches.js";
import { AppConfig } from "../platform/config/app-config.js";
import { StartupReport } from "../platform/startup/startup-report.service.js";
import { GetStaffMeHandler } from "./directory/application/get-staff-me.handler.js";
import { InviteStaffUserHandler } from "./invitations/invite-staff-user.handler.js";
import { OpenStaffAccess } from "./invitations/open-staff-access.service.js";
import { ListStaffUsersHandler } from "./directory/application/list-staff-users.handler.js";
import { CreateStaffUserHandler } from "./directory/application/create-staff-user.handler.js";
import { RemoveStaffUserHandler } from "./directory/application/remove-staff-user.handler.js";
import { SetStaffStatusHandler } from "./directory/application/set-staff-status.handler.js";
import { UpdateStaffUserHandler } from "./directory/application/update-staff-user.handler.js";
import { PrismaStaffAccessResolver } from "./permissions/prisma-staff-access.resolver.js";
import { StaffEntryRefusal } from "./permissions/staff-entry-refusal.js";
import { StaffAccessCache } from "./permissions/staff-access-cache.port.js";
import { StaffIdentityPort } from "./invitations/staff-identity.port.js";
import { StaffNavPreferencesRepository } from "./directory/domain/staff-nav-preferences.repository.js";
import { UpdateStaffNavPrefsHandler } from "./directory/application/update-staff-nav-prefs.handler.js";
import { PrismaStaffNavPreferencesRepository } from "./directory/infrastructure/prisma-staff-nav-preferences.repository.js";
import { StaffUserRepository } from "./directory/domain/staff-user.repository.js";
import { Auth0StaffIdentity } from "./invitations/auth0-staff-identity.js";
import { DevStaffIdentity } from "./invitations/dev-staff-identity.js";
import { AdminMeController } from "./directory/http/admin-me.controller.js";
import { AdminStaffAccessPendingController } from "./invitations/admin-staff-access-pending.controller.js";
import { IssueStaffPasswordLinkHandler } from "./invitations/issue-staff-password-link.handler.js";
import { ListPendingStaffAccessHandler } from "./invitations/list-pending-staff-access.handler.js";
import { PendingStaffAccessReader } from "./invitations/pending-staff-access.reader.js";
import { PrismaPendingStaffAccessReader } from "./invitations/prisma-pending-staff-access.reader.js";
import { AdminStaffUsersController } from "./directory/http/admin-staff-users.controller.js";
import { PrismaStaffUserRepository } from "./directory/infrastructure/prisma-staff-user.repository.js";
import { StaffProfiles } from "./directory/infrastructure/staff-profiles.js";
import { AdminStaffRolesController } from "./permissions/http/admin-staff-roles.controller.js";
import { AdminCatalogRightTransferController } from "./permissions/http/admin-catalog-right-transfer.controller.js";
import { GetCatalogRightTransferHandler } from "./permissions/application/get-catalog-right-transfer.handler.js";
import { CatalogRightTransferReader } from "./permissions/domain/catalog-right-transfer.reader.js";
import { PrismaCatalogRightTransferReader } from "./permissions/infrastructure/prisma-catalog-right-transfer.reader.js";
import { ArchiveStaffRoleHandler } from "./permissions/application/archive-staff-role.handler.js";
import { CreateStaffRoleHandler } from "./permissions/application/create-staff-role.handler.js";
import { ListStaffRolesHandler } from "./permissions/application/list-staff-roles.handler.js";
import { RestoreStaffRoleHandler } from "./permissions/application/restore-staff-role.handler.js";
import { UpdateStaffRoleHandler } from "./permissions/application/update-staff-role.handler.js";
import { StaffRoleReader } from "./permissions/domain/staff-role.reader.js";
import { StaffRoleRepository } from "./permissions/domain/staff-role.repository.js";
import {
  PrismaStaffRoleReader,
  PrismaStaffRoleRepository,
} from "./permissions/infrastructure/prisma-staff-role.repository.js";

/**
 * **Annuaire staff** (back-office) — source de vérité locale des personnes qui
 * opèrent la suite + leur périmètre. Isolé : aucun couplage au domaine clients —
 * il partage la mécanique d'identité (`IdentityModule`), pas leurs contrats.
 *
 * Au boot, garantit l'**admin racine** (`ensureBootstrapAdmin`) : le 1er staff,
 * celui qui provisionne tous les autres. Il réapparaît même supprimé en base, et
 * la garde du repo interdit sa suppression/rétrogradation.
 */
@Module({
  controllers: [
    AdminStaffUsersController,
    AdminStaffRolesController,
    AdminCatalogRightTransferController,
    AdminStaffAccessPendingController,
    AdminMeController,
  ],
  providers: [
    { provide: PendingStaffAccessReader, useClass: PrismaPendingStaffAccessReader },
    ListPendingStaffAccessHandler,
    IssueStaffPasswordLinkHandler,
    { provide: StaffUserRepository, useClass: PrismaStaffUserRepository },
    // Le profil de `/admin/me`, gardé sous l'estampille `staff`.
    StaffProfiles,
    // Un port à part, et pas une méthode de plus sur l'annuaire : écrire un
    // réglage d'affichage n'a rien à voir avec l'identité ni le périmètre (ISP).
    { provide: StaffNavPreferencesRepository, useClass: PrismaStaffNavPreferencesRepository },
    // Les rôles définis. Le dépôt et la lecture sont DEUX ports (ISP) : l'écran
    // ne reçoit que des vues, jamais l'agrégat.
    { provide: StaffRoleRepository, useClass: PrismaStaffRoleRepository },
    { provide: StaffRoleReader, useClass: PrismaStaffRoleReader },
    ListStaffRolesHandler,
    CreateStaffRoleHandler,
    UpdateStaffRoleHandler,
    ArchiveStaffRoleHandler,
    RestoreStaffRoleHandler,
    // L'aperçu du transfert `b2b_catalog` → `lfc_catalog` (plan-droit-lfc-catalog.md, C2).
    { provide: CatalogRightTransferReader, useClass: PrismaCatalogRightTransferReader },
    GetCatalogRightTransferHandler,
    // L'adaptateur de résolution vit ICI, avec les tables qu'il lit ; c'est la
    // racine de composition qui le relie au port (cf. `StaffAccessModule`).
    PrismaStaffAccessResolver,
    StaffEntryRefusal,
    // Deux caches s'oublient ensemble (`StaffCaches`) : l'accès et l'index des
    // auteurs. L'annuaire ne les connaît que par ce port étroit.
    { provide: StaffAccessCache, useClass: StaffCaches },
    ListStaffUsersHandler,
    GetStaffMeHandler,
    UpdateStaffNavPrefsHandler,
    CreateStaffUserHandler,
    UpdateStaffUserHandler,
    RemoveStaffUserHandler,
    SetStaffStatusHandler,
    InviteStaffUserHandler,
    // Partagé par l'invitation ET la création — cf. son en-tête.
    OpenStaffAccess,
    {
      // Même arbitrage que côté client, et pour la même raison : le double de
      // dev n'apparaît QUE si le canal réel n'est pas configuré ET qu'on n'est
      // pas en production. En prod sans M2M, l'adaptateur Auth0 reste et refuse
      // clairement — on ne fabrique pas d'accès fantôme au back-office.
      provide: StaffIdentityPort,
      inject: [AppConfig, Auth0StaffIdentity, DevStaffIdentity],
      useFactory: (
        config: AppConfig,
        auth0: Auth0StaffIdentity,
        dev: DevStaffIdentity,
      ): StaffIdentityPort => {
        const configured = config.auth0ManagementCredentials() !== null;
        return configured || config.isProduction() ? auth0 : dev;
      },
    },
    Auth0StaffIdentity,
    DevStaffIdentity,
  ],
  // L'adaptateur sort pour que la racine puisse le relier au port.
  exports: [PrismaStaffAccessResolver],
})
export class StaffUsersModule implements OnModuleInit {
  private readonly logger = new Logger(StaffUsersModule.name);

  constructor(
    private readonly staff: StaffUserRepository,
    private readonly startup: StartupReport,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.staff.ensureBootstrapAdmin();
    } catch (error) {
      // On ne bloque PAS le boot : la garde anti-suppression + le prochain boot
      // ré-assurent l'admin racine. Un souci transitoire (db) ne tue pas l'API.
      this.logger.error("ensureBootstrapAdmin a échoué", error);
      // Mais on ne le garde pas pour nous non plus. Sans cette ligne, l'échec le
      // plus courant — une migration non appliquée — se manifeste plus tard par
      // un « Aucun accès » sur le compte administrateur, ce qui n'oriente vers
      // rien. Constaté le 2026-08-12, en production.
      this.startup.report({
        capability: "Porte de secours (admin racine)",
        setting: "BOOTSTRAP_ADMIN_EMAIL",
        consequence:
          "l'admin racine n'a pas pu être semé — cause la plus fréquente : une migration " +
          "non appliquée. Symptôme visible : « Aucun accès » à la connexion",
        severity: "blocking",
      });
    }
  }
}
