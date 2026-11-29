import { Module } from "@nestjs/common";

import { ConfirmHandoverHandler } from "./application/commands/confirm-handover.handler.js";
import { ConfirmManualHandoverHandler } from "./application/commands/confirm-manual-handover.handler.js";
import { ReceiveTransferAtCounterHandler } from "./application/commands/receive-transfer-at-counter.handler.js";
import { ReceiveTransferByIdAtCounterHandler } from "./application/commands/receive-transfer-by-id-at-counter.handler.js";
import { EraseHandoverProofsHandler } from "./application/commands/erase-handover-proofs.handler.js";
import { PurgeHandoverProofsOlderThanHandler } from "./application/commands/purge-handover-proofs-older-than.handler.js";
import { GetDeliveryRunSheetHandler } from "./application/queries/get-delivery-run-sheet.handler.js";
import { GetHandoverByOrderHandler } from "./application/queries/get-handover-by-order.handler.js";
import { GetHandoverQueueHandler } from "./application/queries/get-handover-queue.handler.js";
import { GetCockpitHandoversHandler } from "./application/queries/get-cockpit-handovers.handler.js";
import { HandoverCockpitController } from "./http/handover-cockpit.controller.js";
import { GetHandoverHandler } from "./application/queries/get-handover.handler.js";
import { HandoverCounterView } from "./application/services/handover-counter-view.js";
import { HandoverQueueReading } from "./application/services/handover-queue-reading.service.js";
import { AttestingCounterHandoverDesk } from "./application/services/attesting-counter-handover.desk.js";
import { AttestingHandoverAdjustmentDesk } from "./application/services/attesting-handover-adjustment.desk.js";
import { PreviewingCounterHandoverReader } from "./application/services/previewing-counter-handover.reader.js";
import { HandoverAttestation } from "./application/services/handover-attestation.service.js";
import { RecordOrdersBroughtBack } from "./application/handlers/record-orders-brought-back.handler.js";
import { RecordRoundDeparted } from "./application/handlers/record-round-departed.handler.js";
import { HandoverDepartureHolds } from "./application/services/handover-departure-holds.js";
import { HandoverDoorstepAttestor } from "./application/services/handover-doorstep-attestor.js";
import { HandoverDeclaredAttestor } from "./application/services/handover-declared-attestor.js";
import { HandoverProofErasure } from "./application/services/handover-proof-erasure.js";
import { HandedOverOrdersReader } from "./domain/ports/handed-over-orders.reader.js";
import { HandoverAttestationsReader } from "./domain/ports/handover-attestations.reader.js";
import { HandoverProofEraser } from "./domain/ports/handover-proof.eraser.js";
import { HandoverProofRepository } from "./domain/ports/handover-proof.repository.js";
import { OrderDepartureRepository } from "./domain/ports/order-departure.repository.js";
import { OrderHandoverRepository } from "./domain/ports/order-handover.repository.js";
import { DeliveryRunSheetController } from "./http/delivery-run-sheet.controller.js";
import { HandoverController } from "./http/handover.controller.js";
import { HandoverSupervisionController } from "./http/handover-supervision.controller.js";
import { PrismaHandedOverOrdersReader } from "./infrastructure/prisma-handed-over-orders.reader.js";
import { PrismaHandoverAttestationsReader } from "./infrastructure/prisma-handover-attestations.reader.js";
import { PrismaHandoverProofEraser } from "./infrastructure/prisma-handover-proof.eraser.js";
import { PrismaHandoverProofRepository } from "./infrastructure/prisma-handover-proof.repository.js";
import { PrismaOrderDepartureRepository } from "./infrastructure/prisma-order-departure.repository.js";
import { PrismaOrderHandoverRepository } from "./infrastructure/prisma-order-handover.repository.js";
import { DayVersionsModule } from "../platform/day-versions/day-versions.module.js";

/**
 * **Le retrait.**
 *
 * Il ne déclare PAS `HandoverSubjectReader` : c'est le port qu'il publie et
 * que le commerce implémente, relié dans la racine de composition. Le brancher
 * ici obligerait ce module à connaître `b2b`, ce que la matrice interdit — et ce
 * serait franchir la frontière par la porte de service.
 *
 * ⚠️ Il ne déclare pas non plus `AttestedHandoversReader`, pour la raison
 * INVERSE : ce port-là est déclaré par la **production**, et c'est le retrait qui
 * l'implémente. L'adaptateur est donc fourni ailleurs, dans le module de
 * composition qui relie les deux — un contexte ne s'enregistre pas lui-même
 * comme implémentation du port d'un autre.
 *
 * `HandoverDepartureHolds` (2026-10-01, BQ), puis
 * `HandoverDoorstepAttestor` (B1, la remise à la porte), sont
 * fournis ET exportés ici, sous leur propre classe : ce sont les réponses du
 * retrait au canal de la livraison. C'est `appBootstrap` qui les branche sur
 * les jetons de la livraison (`useExisting`) — pas ce module.
 *
 * Le départ et le retour d'une tournée arrivent en faits DURABLES
 * (`RecordRoundDeparted`, `RecordOrdersBroughtBack` — `plan-depart-durable.md`,
 * DD1, 2026-10-06) : des `@DurableHandler` du retrait, plus aucun port
 * d'annonce que la livraison appellerait en mémoire.
 *
 * La purge et l'effacement des pièces de remise (2026-10-01) sont câblés au
 * bus, SANS route ni minuterie : rien ne les déclenche encore
 * (`documentation/livraisons/livreur/a-la-porte.md`).
 */
@Module({
  imports: [DayVersionsModule],
  controllers: [
    HandoverController,
    HandoverSupervisionController,
    HandoverCockpitController,
    DeliveryRunSheetController,
  ],
  providers: [
    ConfirmHandoverHandler,
    ConfirmManualHandoverHandler,
    ReceiveTransferAtCounterHandler,
    ReceiveTransferByIdAtCounterHandler,
    EraseHandoverProofsHandler,
    PurgeHandoverProofsOlderThanHandler,
    HandoverProofErasure,
    GetDeliveryRunSheetHandler,
    GetHandoverByOrderHandler,
    GetHandoverHandler,
    GetHandoverQueueHandler,
    HandoverQueueReading,
    GetCockpitHandoversHandler,
    HandoverAttestation,
    HandoverCounterView,
    { provide: OrderHandoverRepository, useClass: PrismaOrderHandoverRepository },
    { provide: HandoverAttestationsReader, useClass: PrismaHandoverAttestationsReader },
    { provide: OrderDepartureRepository, useClass: PrismaOrderDepartureRepository },
    { provide: HandedOverOrdersReader, useClass: PrismaHandedOverOrdersReader },
    { provide: HandoverProofRepository, useClass: PrismaHandoverProofRepository },
    { provide: HandoverProofEraser, useClass: PrismaHandoverProofEraser },
    HandoverDepartureHolds,
    HandoverDoorstepAttestor,
    // Le rattrapage d'un arrêt, relié par `DeliveryHandoverFeedModule`.
    HandoverDeclaredAttestor,
    AttestingCounterHandoverDesk,
    // Le rattrapage de la comptabilité (P3), relié par `CommerceHandoverAdjustmentModule`.
    AttestingHandoverAdjustmentDesk,
    // Son aperçu, sans verrou (C1b, 2026-11-03), relié par `CommerceCounterHandoverModule`.
    PreviewingCounterHandoverReader,
    RecordRoundDeparted,
    RecordOrdersBroughtBack,
  ],
  exports: [
    HandoverDepartureHolds,
    HandoverDoorstepAttestor,
    HandoverDeclaredAttestor,
    AttestingCounterHandoverDesk,
    AttestingHandoverAdjustmentDesk,
    PreviewingCounterHandoverReader,
  ],
})
export class HandoverModule {}
