import { Global, Module } from "@nestjs/common";

import { ApprovedProposalsReader } from "../lafoliecoffee/accounting/adjustments/domain/ports/approved-proposals.reader.js";
import { PrismaApprovedProposalsReader } from "../lafoliecoffee/accounting/adjustments/infrastructure/prisma-approved-proposals.reader.js";
import { OrderCorrectionsReader } from "../lafoliecoffee/delivery-notes/domain/ports/order-corrections.reader.js";
import { PrismaOrderCorrectionsReader } from "../lafoliecoffee/delivery-notes/infrastructure/prisma-order-corrections.reader.js";

/**
 * **Les rattrapages d'une commande, lus par la fiche du back-office**
 * (`le-pointage-et-les-rattrapages.md`) : chaque propriétaire publie la
 * lecture de ce qui est à lui — les bons de livraison leurs corrections, la
 * comptabilité ses propositions validées — et la requête de la fiche, côté
 * commandes, les compose avec les liens de complément qu'elle publie
 * elle-même. Relié ici, par les adaptateurs des propriétaires : les commandes
 * n'importent ni le module des bons, qui les importe, ni celui de la
 * comptabilité.
 */
@Global()
@Module({
  providers: [
    { provide: ApprovedProposalsReader, useClass: PrismaApprovedProposalsReader },
    { provide: OrderCorrectionsReader, useClass: PrismaOrderCorrectionsReader },
  ],
  exports: [ApprovedProposalsReader, OrderCorrectionsReader],
})
export class OrderAdjustmentReadingsModule {}
