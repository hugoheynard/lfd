import { Module } from "@nestjs/common";

import { BrandModule } from "../../platform/brand/brand.module.js";
import { DELIVERED_CORRECTION_PROVIDERS } from "./delivered-correction.providers.js";
import { DeliveredCorrectionDesk } from "./domain/ports/delivered-correction.desk.js";
import { DeliveredReviewStateReader } from "./domain/ports/delivered-review-state.reader.js";
import { DeliveredReviewDesk } from "./domain/ports/delivered-review.desk.js";
import { SubstitutionDesk } from "./domain/ports/substitution.desk.js";
import { HandedOverNoteVersionReader } from "./domain/ports/handed-over-note-version.reader.js";
import { PrismaHandedOverNoteVersionReader } from "./infrastructure/prisma-handed-over-note-version.reader.js";
import { OrdersModule } from "../orders/orders.module.js";
import { GetCounterCarrierNotePdfHandler } from "./application/queries/get-counter-carrier-note-pdf.handler.js";
import { GetAdminClientNotePdfHandler } from "./application/queries/get-admin-client-note-pdf.handler.js";
import { GetCarrierNotePdfHandler } from "./application/queries/get-carrier-note-pdf.handler.js";
import { GetCarrierNoteSpecimenHandler } from "./application/queries/get-carrier-note-specimen.handler.js";
import { GetClientNotePdfHandler } from "./application/queries/get-client-note-pdf.handler.js";
import { GetClientNoteSpecimenHandler } from "./application/queries/get-client-note-specimen.handler.js";
import { GetInHouseNoteSpecimenHandler } from "./application/queries/get-in-house-note-specimen.handler.js";
import { GetDeliveryNoteVersionPdfHandler } from "./application/queries/get-delivery-note-version-pdf.handler.js";
import { DeliveryNoteVersionRecorder } from "./application/services/delivery-note-version-recorder.js";
import { DeliveryNoteVersionKeeper } from "./domain/ports/delivery-note-version.keeper.js";
import { DeliveryNoteVersionWriter } from "./domain/ports/delivery-note-version.writer.js";
import {
  DeliveryNoteVersionRenderedReader,
  DeliveryNoteVersionsReader,
} from "./domain/ports/delivery-note-versions.reader.js";
import { PrismaDeliveryNoteVersionWriter } from "./infrastructure/prisma-delivery-note-version.writer.js";
import {
  PrismaDeliveryNoteVersionRenderedReader,
  PrismaDeliveryNoteVersionsReader,
} from "./infrastructure/prisma-delivery-note-versions.reader.js";
import { ListOrderDeliveryNotesHandler } from "./application/queries/list-order-delivery-notes.handler.js";
import { HandedOverClientNotes } from "./application/services/handed-over-client-notes.js";
import { HandedOverClientNotesReader } from "./domain/ports/handed-over-client-notes.reader.js";
import { DeliveryNoteDocuments } from "./application/services/delivery-note-documents.js";
import { DeliveryNoteReader } from "./domain/ports/delivery-note.reader.js";
import { AdminDeliveryNoteSpecimensController } from "./http/admin-delivery-note-specimens.controller.js";
import { AdminCounterDeliveryNotesController } from "./http/admin-counter-delivery-notes.controller.js";
import { AdminOrderDeliveryNotesController } from "./http/admin-order-delivery-notes.controller.js";
import { DeliveryNotesController } from "./http/delivery-notes.controller.js";
import { PrismaDeliveryNoteReader } from "./infrastructure/prisma-delivery-note.reader.js";
import { DeliveryNoteDiscountPartsReader } from "./domain/ports/delivery-note-discount-parts.reader.js";
import { PrismaDeliveryNoteDiscountPartsReader } from "./infrastructure/prisma-delivery-note-discount-parts.reader.js";
import { ReconcileDeliveryNotesHandler } from "./application/commands/reconcile-delivery-notes.handler.js";
import { AdminDeliveryNotesController } from "./http/admin-delivery-notes.controller.js";
import { DeliveryNotesReconcileController } from "./http/delivery-notes-reconcile.controller.js";
import { DeliveryNotePlanner } from "./application/services/delivery-note-planner.js";
import { DeliveryNoteAligner } from "./application/services/delivery-note-aligner.js";
import { DeliveryNoteDepartureRecorder } from "./application/services/delivery-note-departure-recorder.js";
import { DeliveryNoteDiscountWriter } from "./domain/ports/delivery-note-discount.writer.js";
import { PrismaDeliveryNoteDiscountWriter } from "./infrastructure/prisma-delivery-note-discount.writer.js";
import { DeliveryNoteFollower } from "./application/services/delivery-note-follower.js";
import { DeliveryNoteRepository } from "./domain/ports/delivery-note.repository.js";
import { PrismaDeliveryNoteRepository } from "./infrastructure/prisma-delivery-note.repository.js";
import { OnRemainderPacked } from "./application/handlers/on-remainder-packed.handler.js";
import { OnRemainderHandedOver } from "./application/handlers/on-remainder-handed-over.handler.js";
import { ReissueNotesOnExternalNumberCorrected } from "./application/handlers/reissue-notes-on-external-number-corrected.handler.js";
import { RecordDeliveryNotePrintHandler } from "./application/commands/record-delivery-note-print.handler.js";
import { PrismaDeliveryNoteReprintsReader } from "./infrastructure/prisma-delivery-note-reprints.reader.js";
import { OrderBillingCloser } from "./application/services/order-billing-closer.js";
import { OrderEngagementAnswer } from "./application/services/order-engagement-answer.js";
import { SupplementNoteBirth } from "./application/services/supplement-note-birth.js";
import { SupplementOriginNotes } from "./application/services/supplement-origin-notes.js";
import { ProductionDeliveryNotesBornReader } from "./infrastructure/production-delivery-notes-born.reader.js";
import {
  ProductionPlannedDeliveryNotesReader,
  ProductionSpecimenDeliveryNoteReader,
} from "./infrastructure/production-planned-delivery-notes.reader.js";

/**
 * **Les bons de livraison** — plan
 * plan E1 (`documentation/commandes/bon-de-livraison.md`).
 *
 * Le BL prévu naît à l'arrêt du plan et s'annule avec sa commande (E1) ;
 * depuis E5a, il s'imprime — transport et chiffré — depuis la fiche commande,
 * l'espace client et la planche des documents. Importe `OrdersModule` pour
 * les ports de lecture que la commande déclare (`OrderLinesForDeliveryNote`,
 * `OrderProgressForDeliveryNote`, `OrdersToReconcileDeliveryNotes`) : il lit
 * la commande par eux, jamais dans ses tables. `DeliveryNoteFollower` répond
 * au port `DeliveryNoteFollowing`, relié dans
 * `appBootstrap/wiring/packing/delivery-note-planning.module.ts` (plan E2, § 8.3).
 *
 * Il publie aussi le guichet du livré corrigé (`DeliveredCorrectionDesk`),
 * que la validation à deux de la comptabilité injecte
 * (`le-pointage-et-les-rattrapages.md`), et répond à ce que le complément
 * constaté après coup déclare (§§ 35 et 36) : le bon de l'origine, son
 * engagement, et le bon du complément né remis. Et le guichet du remplacement
 * d'un article (`SubstitutionDesk`, § 35, partie 7), qui compose les deux.
 */
@Module({
  imports: [OrdersModule, BrandModule],
  controllers: [
    DeliveryNotesReconcileController,
    AdminDeliveryNotesController,
    AdminOrderDeliveryNotesController,
    AdminCounterDeliveryNotesController,
    DeliveryNotesController,
    AdminDeliveryNoteSpecimensController,
  ],
  providers: [
    ReconcileDeliveryNotesHandler,
    RecordDeliveryNotePrintHandler,
    OnRemainderPacked,
    OnRemainderHandedOver,
    // La référence de commande du client corrigée : chaque bon vivant prend
    // une version neuve (`reference-de-commande-du-client.md`, § 4).
    ReissueNotesOnExternalNumberCorrected,
    ListOrderDeliveryNotesHandler,
    GetCarrierNotePdfHandler,
    GetAdminClientNotePdfHandler,
    GetDeliveryNoteVersionPdfHandler,
    GetCounterCarrierNotePdfHandler,
    GetClientNotePdfHandler,
    GetCarrierNoteSpecimenHandler,
    GetClientNoteSpecimenHandler,
    GetInHouseNoteSpecimenHandler,
    DeliveryNoteDocuments,
    // Ce qui a été livré, chiffré : lu par le reçu d'une vente à un particulier.
    { provide: HandedOverClientNotesReader, useClass: HandedOverClientNotes },
    { provide: DeliveryNoteRepository, useClass: PrismaDeliveryNoteRepository },
    { provide: DeliveryNoteVersionKeeper, useClass: DeliveryNoteVersionRecorder },
    { provide: DeliveryNoteVersionWriter, useClass: PrismaDeliveryNoteVersionWriter },
    { provide: DeliveryNoteVersionsReader, useClass: PrismaDeliveryNoteVersionsReader },
    {
      provide: DeliveryNoteVersionRenderedReader,
      useClass: PrismaDeliveryNoteVersionRenderedReader,
    },
    { provide: DeliveryNoteReader, useClass: PrismaDeliveryNoteReader },
    {
      provide: DeliveryNoteDiscountPartsReader,
      useClass: PrismaDeliveryNoteDiscountPartsReader,
    },
    DeliveryNotePlanner,
    DeliveryNoteAligner,
    DeliveryNoteDepartureRecorder,
    { provide: DeliveryNoteDiscountWriter, useClass: PrismaDeliveryNoteDiscountWriter },
    DeliveryNoteFollower,
    OrderBillingCloser,
    PrismaDeliveryNoteReprintsReader,
    ProductionDeliveryNotesBornReader,
    ProductionPlannedDeliveryNotesReader,
    ProductionSpecimenDeliveryNoteReader,
    ...DELIVERED_CORRECTION_PROVIDERS,
    // Le complément constaté après coup (§§ 35 et 36) : ce que les commandes
    // déclarent et que les bons de livraison répondent, relié dans
    // `appBootstrap/wiring/packing/delivery-note-planning.module.ts`.
    SupplementNoteBirth,
    SupplementOriginNotes,
    OrderEngagementAnswer,
    // La version du bon remis, que le brouillon du remplacement lit (§ 6.4).
    { provide: HandedOverNoteVersionReader, useClass: PrismaHandedOverNoteVersionReader },
  ],
  exports: [
    HandedOverClientNotesReader,
    HandedOverNoteVersionReader,
    DeliveredCorrectionDesk,
    SubstitutionDesk,
    DeliveredReviewDesk,
    DeliveredReviewStateReader,
    DeliveryNoteFollower,
    SupplementNoteBirth,
    SupplementOriginNotes,
    OrderEngagementAnswer,
    PrismaDeliveryNoteReprintsReader,
    ProductionDeliveryNotesBornReader,
    ProductionPlannedDeliveryNotesReader,
    ProductionSpecimenDeliveryNoteReader,
  ],
})
export class DeliveryNotesModule {}
