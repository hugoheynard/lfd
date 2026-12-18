import { Global, Module } from "@nestjs/common";

import { DeliveryNotesModule } from "../../../lafoliecoffee/delivery-notes/delivery-notes.module.js";
import { DeliveryNoteFollower } from "../../../lafoliecoffee/delivery-notes/application/services/delivery-note-follower.js";
import { DeliveryNoteFollowing } from "../../../lafoliecoffee/orders/domain/ports/delivery-note-following.js";
import { OrderEngagementAnswer } from "../../../lafoliecoffee/delivery-notes/application/services/order-engagement-answer.js";
import { SupplementNoteBirth } from "../../../lafoliecoffee/delivery-notes/application/services/supplement-note-birth.js";
import { SupplementOriginNotes } from "../../../lafoliecoffee/delivery-notes/application/services/supplement-origin-notes.js";
import { OrderEngagementReader } from "../../../lafoliecoffee/orders/supplement/domain/ports/order-engagement.reader.js";
import { OriginNotesReader } from "../../../lafoliecoffee/orders/supplement/domain/ports/origin-handed-over-note.reader.js";
import { SupplementDeliveryNote } from "../../../lafoliecoffee/orders/supplement/domain/ports/supplement-delivery-note.js";
import { PrismaDeliveryNoteReprintsReader } from "../../../lafoliecoffee/delivery-notes/infrastructure/prisma-delivery-note-reprints.reader.js";
import { PrismaShortfallAftermathReader } from "../../../lafoliecoffee/orders/infrastructure/prisma-shortfall-aftermath.reader.js";
import {
  DeliveryNoteReprintsReader,
  ShortfallAftermathReader,
} from "../../../packing/channels/commerce/index.js";

/**
 * Le fil qui relie **la commande à son bon de livraison** (plan
 * plan E1 (`documentation/commandes/bon-de-livraison.md`)).
 *
 * La commande déclare ce dont elle a besoin — prévoir le BL à l'arrêt du
 * plan, le préparer, le remettre, l'annuler avec elle : UN port,
 * `DeliveryNoteFollowing` (plan E2 (`documentation/commandes/bon-de-livraison.md`), § 8.3) — et
 * les bons de livraison y répondent. Le câblage
 * vit ici pour la même raison que `LoyaltyVoucherModule` : `DeliveryNotesModule`
 * importe `OrdersModule` pour lire la commande, et l'import inverse ferait un
 * cycle. `@Global` : le consommateur est `orders`.
 *
 * ⚠️ `lint:context-boundaries` ne regarde pas l'intérieur de `b2b` : cette
 * frontière tient par discipline, pas par la porte.
 */
@Global()
@Module({
  imports: [DeliveryNotesModule],
  providers: [
    { provide: DeliveryNoteFollowing, useExisting: DeliveryNoteFollower },
    // Le poste de colisage demande quels BL sont à réimprimer (plan E6, § 14) :
    // le colisage déclare, les bons de livraison répondent.
    { provide: DeliveryNoteReprintsReader, useExisting: PrismaDeliveryNoteReprintsReader },
    // Le reste abandonné et le BL d'un départ décidé (2026-10-25) : le
    // colisage déclare, la commande répond.
    { provide: ShortfallAftermathReader, useClass: PrismaShortfallAftermathReader },
    // Le complément constaté après coup (`le-pointage-et-les-rattrapages.md`) : les commandes déclarent, les bons de livraison répondent
    // — le bon de l'origine, son engagement, le bon du complément né remis.
    { provide: OriginNotesReader, useExisting: SupplementOriginNotes },
    { provide: OrderEngagementReader, useExisting: OrderEngagementAnswer },
    { provide: SupplementDeliveryNote, useExisting: SupplementNoteBirth },
  ],
  exports: [
    DeliveryNoteFollowing,
    DeliveryNoteReprintsReader,
    ShortfallAftermathReader,
    OriginNotesReader,
    OrderEngagementReader,
    SupplementDeliveryNote,
  ],
})
export class DeliveryNotePlanningModule {}
