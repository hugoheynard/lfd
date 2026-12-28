import { PurchaseRefundWishes } from "../../domain/ports/purchase-refund-wishes.reader.js";
import { RefundWishRepository } from "../../domain/ports/refund-wish.repository.js";
import { RefundWish, type RefundWishSnapshot } from "../../domain/refund-wish.js";

/** Les demandes en mémoire, comme en base : une seule en attente par billet. */
export class Wishes extends RefundWishRepository {
  readonly rows = new Map<string, RefundWishSnapshot>();

  pendingOfTicket(ticketId: string): Promise<RefundWish | null> {
    const found = [...this.rows.values()].find(
      (row) => row.ticketId === ticketId && row.state === "pending",
    );
    return Promise.resolve(found === undefined ? null : RefundWish.restore(found));
  }

  add(wish: RefundWish): Promise<void> {
    const row = wish.snapshot();
    const clash = [...this.rows.values()].some(
      ({ ticketId, state }) => ticketId === row.ticketId && state === "pending",
    );
    if (clash) {
      return Promise.reject(new RangeError("refund_wish_one_pending_per_ticket"));
    }
    this.rows.set(row.id, row);
    return Promise.resolve();
  }

  byIds(ids: readonly string[], legalEntityIds: readonly string[]): Promise<RefundWish[]> {
    return Promise.resolve(
      [...this.rows.values()]
        .filter(
          ({ id, legalEntityId }) => ids.includes(id) && legalEntityIds.includes(legalEntityId),
        )
        .map((row) => RefundWish.restore(row)),
    );
  }

  pendingForUpdate(purchaseId: string, ids: readonly string[]): Promise<RefundWish[]> {
    return Promise.resolve(
      [...this.rows.values()]
        .filter(
          (row) => row.purchaseId === purchaseId && ids.includes(row.id) && row.state === "pending",
        )
        .map((row) => RefundWish.restore(row)),
    );
  }

  save(wish: RefundWish): Promise<boolean> {
    const row = wish.snapshot();
    if (this.rows.get(row.id)?.state !== "pending") {
      return Promise.resolve(false);
    }
    this.rows.set(row.id, row);
    return Promise.resolve(true);
  }

  /** Les demandes, par état. */
  states(): readonly string[] {
    return [...this.rows.values()].map(({ state, lapseReason }) => lapseReason ?? state);
  }
}

/** Les billets en attente d'une commande, lus dans le double des demandes. */
export class PendingFromWishes extends PurchaseRefundWishes {
  constructor(private readonly wishes: Wishes) {
    super();
  }

  pendingTicketIds(purchaseId: string, legalEntityId: string): Promise<ReadonlySet<string>> {
    return Promise.resolve(
      new Set(
        [...this.wishes.rows.values()]
          .filter(
            (row) =>
              row.purchaseId === purchaseId &&
              row.legalEntityId === legalEntityId &&
              row.state === "pending",
          )
          .map(({ ticketId }) => ticketId),
      ),
    );
  }
}
