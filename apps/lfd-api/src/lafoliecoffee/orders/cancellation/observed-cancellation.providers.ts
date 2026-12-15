import type { Provider } from "@nestjs/common";

import { OrderRowsLock } from "../../accounting/domain/ports/order-rows-lock.js";
import { PrismaOrderRowsLock } from "../../accounting/infrastructure/prisma-order-rows-lock.js";
import { MovedGestureOrderCancelling } from "./application/services/moved-gesture-order-cancelling.js";
import { ObservedCancellationJudge } from "./application/services/observed-cancellation-judge.js";
import { ObservedOrderClosing } from "./application/services/observed-order-closing.js";
import { CapturedCardReader } from "./domain/ports/captured-card.reader.js";
import { DuplicatePartyReader } from "./domain/ports/duplicate-party.reader.js";
import { MovedGestureOrderCanceller } from "./domain/ports/moved-gesture-order.canceller.js";
import { MovedGestureOrderRepository } from "./domain/ports/moved-gesture-order.repository.js";
import { ObservedOrderClosure } from "./domain/ports/observed-order-closure.js";
import { PaymentCapturedCardReader } from "./infrastructure/payment-captured-card.reader.js";
import { PrismaDuplicatePartyReader } from "./infrastructure/prisma-duplicate-party.reader.js";
import { PrismaMovedGestureOrderRepository } from "./infrastructure/prisma-moved-gesture-order.repository.js";

/**
 * Les providers de l'**annulation constatée** (lot V1,
 * `documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`) : le port publié et son implémentation, la garde du doublon, ce
 * qui a été encaissé, et le verrou des lignes `orders` par ordre
 * d'identifiant — l'adaptateur même de l'émission mensuelle, pour que les
 * deux gestes prennent les mêmes lignes dans le même ordre. À part du module,
 * qui dépasse déjà la taille d'un fichier. Le noyau (`OrderCancellation`) est
 * déclaré avec le geste staff.
 *
 * Et l'annulation d'un complément « geste commercial » ramené sur le bon de son
 * origine, publiée à la revue du bon remis (`MovedGestureOrderCanceller`).
 */
export const OBSERVED_CANCELLATION_PROVIDERS: readonly Provider[] = [
  ObservedCancellationJudge,
  { provide: ObservedOrderClosure, useClass: ObservedOrderClosing },
  { provide: DuplicatePartyReader, useClass: PrismaDuplicatePartyReader },
  { provide: CapturedCardReader, useClass: PaymentCapturedCardReader },
  { provide: OrderRowsLock, useClass: PrismaOrderRowsLock },
  { provide: MovedGestureOrderRepository, useClass: PrismaMovedGestureOrderRepository },
  { provide: MovedGestureOrderCanceller, useClass: MovedGestureOrderCancelling },
];
