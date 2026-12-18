import { Global, Module } from "@nestjs/common";

import { ApprovedProposalsReader } from "../../../lafoliecoffee/accounting/adjustments/domain/ports/approved-proposals.reader.js";
import { PrismaApprovedProposalsReader } from "../../../lafoliecoffee/accounting/adjustments/infrastructure/prisma-approved-proposals.reader.js";
import { PendingProposalsReader } from "../../../lafoliecoffee/accounting/adjustments/domain/ports/pending-proposals.reader.js";
import { PrismaPendingProposalsReader } from "../../../lafoliecoffee/accounting/adjustments/infrastructure/prisma-pending-proposals.reader.js";
import { OrderAdjustmentTrailReader } from "../../../lafoliecoffee/accounting/adjustments/domain/ports/order-adjustment-trail.reader.js";
import { PrismaOrderAdjustmentTrailReader } from "../../../lafoliecoffee/accounting/adjustments/infrastructure/prisma-order-adjustment-trail.reader.js";
import { OrderCorrectionsReader } from "../../../lafoliecoffee/delivery-notes/domain/ports/order-corrections.reader.js";
import { PrismaOrderCorrectionsReader } from "../../../lafoliecoffee/delivery-notes/infrastructure/prisma-order-corrections.reader.js";

/**
 * **Les rattrapages d'une commande, lus par la fiche du back-office**
 * (`le-pointage-et-les-rattrapages.md`) : chaque propriétaire publie la
 * lecture de ce qui est à lui — les bons de livraison leurs corrections, la
 * comptabilité ses propositions validées et le fil de tous ses rattrapages —
 * et la requête de la fiche, côté
 * commandes, les compose avec les liens de complément qu'elle publie
 * elle-même. Relié ici, par les adaptateurs des propriétaires : les commandes
 * n'importent ni le module des bons, qui les importe, ni celui de la
 * comptabilité.
 *
 * Les bons de livraison y lisent aussi les propositions vivantes : un complément
 * visé par l'une d'elles ne se ramène pas sur le bon de son origine.
 */
@Global()
@Module({
  providers: [
    { provide: ApprovedProposalsReader, useClass: PrismaApprovedProposalsReader },
    { provide: PendingProposalsReader, useClass: PrismaPendingProposalsReader },
    { provide: OrderCorrectionsReader, useClass: PrismaOrderCorrectionsReader },
    { provide: OrderAdjustmentTrailReader, useClass: PrismaOrderAdjustmentTrailReader },
  ],
  exports: [
    ApprovedProposalsReader,
    PendingProposalsReader,
    OrderCorrectionsReader,
    OrderAdjustmentTrailReader,
  ],
})
export class OrderAdjustmentReadingsModule {}
