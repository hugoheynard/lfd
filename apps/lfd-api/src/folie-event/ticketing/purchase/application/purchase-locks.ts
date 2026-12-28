import { Injectable } from "@nestjs/common";

import { EventLocks, type LockedEvent } from "../../../programme/channels/index.js";
import { PurchaseReader } from "../domain/ports/purchase.reader.js";
import { PurchaseRepository } from "../domain/ports/purchase.repository.js";
import { PurchaseNotFoundError } from "../domain/purchase-errors.js";
import type { Purchase } from "../domain/purchase.js";

/** Une commande sous son verrou, et l'événement tel qu'il était sous le sien. */
export interface LockedPurchase {
  readonly purchase: Purchase;
  readonly event: LockedEvent;
}

/**
 * **Le verrou d'une commande** (`plan-e5.md`, § 6.0) : l'événement EN PARTAGE
 * d'abord, puis la commande `FOR UPDATE`. C'est ce que `lockSubject` prend
 * pour `payment`, avant ses propres lignes, et ce que l'encaissement et le
 * balayage prennent en premier : une annulation de soirée (l'événement en
 * exclusif) et un encaissement se sérialisent sur l'événement, jamais en croix.
 * Dans la transaction de l'appelant ; idempotent dans une même transaction.
 */
@Injectable()
export class PurchaseLocks {
  constructor(
    private readonly reader: PurchaseReader,
    private readonly locks: EventLocks,
    private readonly purchases: PurchaseRepository,
  ) {}

  /** @throws {PurchaseNotFoundError} aucune commande sous cet identifiant. */
  async lock(purchaseId: string): Promise<LockedPurchase> {
    const seen = await this.reader.byId(purchaseId);
    const event = seen === null ? null : await this.locks.share(seen.eventId);
    const purchase = event === null ? null : await this.purchases.loadForUpdate(purchaseId);
    if (event === null || purchase === null) {
      throw new PurchaseNotFoundError();
    }
    return { purchase, event };
  }
}
