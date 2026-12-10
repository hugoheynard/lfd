import { Global, Module } from "@nestjs/common";

import { CreditorFreeze } from "./channels/gestures/creditor-freeze.js";
import { LegalEntities } from "./channels/gestures/legal-entities.js";
import { CreditorAccountOf } from "./channels/readings/creditor-account-of.js";
import { EntitiesInService } from "./channels/readings/entities-in-service.js";
import { EntityIds } from "./channels/readings/entity-ids.js";
import { EntityLogo } from "./channels/readings/entity-logo.js";
import { EntityNames } from "./channels/readings/entity-names.js";
import { EntityRecords } from "./channels/readings/entity-records.js";
import { PrintableIdentity } from "./channels/readings/printable-identity.js";
import { AssignCreditorIdentifierHandler } from "./creditor/application/commands/assign-creditor-identifier.handler.js";
import { CancelPendingCreditorAccountHandler } from "./creditor/application/commands/cancel-pending-creditor-account.handler.js";
import { ConfirmCreditorAccountHandler } from "./creditor/application/commands/confirm-creditor-account.handler.js";
import { SetCreditorAccountHandler } from "./creditor/application/commands/set-creditor-account.handler.js";
import { RingCreditorAccountReview } from "./creditor/application/handlers/ring-creditor-account-review.handler.js";
import { AdminCreditorAccountReviewController } from "./creditor/http/admin-creditor-account-review.controller.js";
import { AdminCreditorAccountController } from "./creditor/http/admin-creditor-account.controller.js";
import { PrismaCreditorAccountOf } from "./creditor/infrastructure/prisma-creditor-account-of.js";
import { PrismaCreditorFreeze } from "./creditor/infrastructure/prisma-creditor-freeze.js";
import { CorrectLegalEntityHandler } from "./entity/application/commands/correct-legal-entity.handler.js";
import { RemoveLegalEntityLogoHandler } from "./entity/application/commands/remove-legal-entity-logo.handler.js";
import { SetLegalEntityArchivedHandler } from "./entity/application/commands/set-legal-entity-archived.handler.js";
import { SetLegalEntityLogoHandler } from "./entity/application/commands/set-legal-entity-logo.handler.js";
import { DeclareLegalEntityGesture } from "./entity/application/declare-legal-entity.js";
import { GetLegalEntityLogoHandler } from "./entity/application/queries/get-legal-entity-logo.handler.js";
import { GetLegalEntityRecordHandler } from "./entity/application/queries/get-legal-entity-record.handler.js";
import { ListLegalEntityRecordsHandler } from "./entity/application/queries/list-legal-entity-records.handler.js";
import { LegalEntityRepository } from "./entity/domain/ports/legal-entity.repository.js";
import { AdminLegalEntityIdentityController } from "./entity/http/admin-legal-entity-identity.controller.js";
import { AdminLegalEntityLogoController } from "./entity/http/admin-legal-entity-logo.controller.js";
import { AdminLegalEntityRecordsController } from "./entity/http/admin-legal-entity-records.controller.js";
import { PrismaEntitiesInService } from "./entity/infrastructure/prisma-entities-in-service.js";
import { PrismaEntityIds } from "./entity/infrastructure/prisma-entity-ids.js";
import { PrismaEntityLogo } from "./entity/infrastructure/prisma-entity-logo.js";
import { PrismaEntityNames } from "./entity/infrastructure/prisma-entity-names.js";
import { PrismaEntityRecords } from "./entity/infrastructure/prisma-entity-records.js";
import { PrismaLegalEntityRepository } from "./entity/infrastructure/prisma-legal-entity.repository.js";
import { PrismaPrintableIdentity } from "./entity/infrastructure/prisma-printable-identity.js";

/**
 * **Le bloc `legal-entities`** — la société qui vend et encaisse : son
 * identité, son logo, sa mise en service, son compte créancier et le gel du
 * titulaire (`documentation/comptabilite/facturation/plan-legal-entities.md`,
 * § 2.1).
 *
 * **Global**, comme le bloc `mail` : un bloc métier n'a le droit d'importer
 * que le canal (`legal-entities/channels/`), jamais ce module ; la racine de
 * composition l'importe une fois, et les ports du canal se résolvent partout.
 * Le dépôt de l'agrégat n'en sort pas.
 *
 * Ses écrans gardent leurs adresses (`admin/accounting/legal-entities`) : les
 * contrôleurs du bloc y portent ce qui touche la société ; ceux de
 * l'application, la fiche composée, la déclaration et les réglages (§ 3). La
 * fiche de la société seule se lit aussi sous `admin/legal-entities`, servie
 * par le bloc.
 */
@Global()
@Module({
  controllers: [
    AdminLegalEntityIdentityController,
    AdminLegalEntityLogoController,
    AdminLegalEntityRecordsController,
    AdminCreditorAccountController,
    AdminCreditorAccountReviewController,
  ],
  providers: [
    { provide: LegalEntityRepository, useClass: PrismaLegalEntityRepository },
    { provide: CreditorFreeze, useClass: PrismaCreditorFreeze },
    { provide: LegalEntities, useClass: DeclareLegalEntityGesture },
    { provide: PrintableIdentity, useClass: PrismaPrintableIdentity },
    { provide: EntitiesInService, useClass: PrismaEntitiesInService },
    { provide: CreditorAccountOf, useClass: PrismaCreditorAccountOf },
    { provide: EntityRecords, useClass: PrismaEntityRecords },
    { provide: EntityLogo, useClass: PrismaEntityLogo },
    { provide: EntityNames, useClass: PrismaEntityNames },
    { provide: EntityIds, useClass: PrismaEntityIds },
    CorrectLegalEntityHandler,
    SetLegalEntityArchivedHandler,
    SetLegalEntityLogoHandler,
    RemoveLegalEntityLogoHandler,
    GetLegalEntityLogoHandler,
    GetLegalEntityRecordHandler,
    ListLegalEntityRecordsHandler,
    AssignCreditorIdentifierHandler,
    SetCreditorAccountHandler,
    ConfirmCreditorAccountHandler,
    CancelPendingCreditorAccountHandler,
    RingCreditorAccountReview,
  ],
  exports: [
    CreditorFreeze,
    LegalEntities,
    PrintableIdentity,
    EntitiesInService,
    CreditorAccountOf,
    EntityRecords,
    EntityLogo,
    EntityNames,
    EntityIds,
  ],
})
export class LegalEntitiesModule {}
