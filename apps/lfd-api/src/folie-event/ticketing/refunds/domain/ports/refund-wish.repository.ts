import type { RefundWish } from "../refund-wish.js";

/**
 * **Les demandes de remboursement, en écriture** (`plan-e5.md`, § 12.5),
 * dans la transaction du geste, la commande déjà verrouillée. Une demande
 * tranchée ne change plus (déclencheur) : `save` n'écrit qu'une demande
 * encore en attente.
 */
export abstract class RefundWishRepository {
  /** La demande en attente de ce billet ; `null` : aucune. */
  abstract pendingOfTicket(ticketId: string): Promise<RefundWish | null>;

  /** Une demande neuve ; une autre en attente sur le même billet fait échouer la transaction. */
  abstract add(wish: RefundWish): Promise<void>;

  /** Les demandes sous ces identifiants, dans les sociétés données (le mur), sans verrou. */
  abstract byIds(ids: readonly string[], legalEntityIds: readonly string[]): Promise<RefundWish[]>;

  /** Les demandes en attente d'une commande parmi ces identifiants, `FOR UPDATE`. */
  abstract pendingForUpdate(purchaseId: string, ids: readonly string[]): Promise<RefundWish[]>;

  /** @returns `false` : elle n'était plus en attente, rien n'est écrit. */
  abstract save(wish: RefundWish): Promise<boolean>;
}
