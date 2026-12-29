import type { EventGesture } from "../../../event/domain/entities/event-order-book.js";
import { SupplyAlreadyOrderedError } from "../errors/supply-order-errors.js";

/** Un lien, tel que la base le garde. */
export interface SupplyOrderLink {
  readonly id: string;
  readonly purchaseOrderId: string;
  /** La commande du commerce — opaque. */
  readonly orderId: string;
}

/** Ce que le commerce dit de la commande du lien en vigueur. */
export interface LinkedOrderStanding {
  readonly orderNumber: string;
  readonly state: "open" | "done" | "cancelled";
}

/**
 * **Les commandes passées à un fournisseur pour une commande de l'événement** : une
 * seule en vigueur, toutes versions du bon confondues. Elle ne laisse sa place
 * qu'annulée ; son lien se referme alors, il ne s'efface pas.
 */
export class SupplyOrderFile {
  private releasedNow: { readonly link: SupplyOrderLink; readonly gesture: EventGesture } | null =
    null;
  private attachedNow: { readonly link: SupplyOrderLink; readonly gesture: EventGesture } | null =
    null;

  private constructor(
    readonly eventOrderId: string,
    readonly supplierId: string,
    private current: SupplyOrderLink | null,
  ) {}

  static rehydrate(
    eventOrderId: string,
    supplierId: string,
    live: SupplyOrderLink | null,
  ): SupplyOrderFile {
    return new SupplyOrderFile(eventOrderId, supplierId, live);
  }

  get live(): SupplyOrderLink | null {
    return this.current;
  }

  /** Le lien refermé depuis le chargement. */
  get released() {
    return this.releasedNow;
  }

  /** Le lien posé depuis le chargement. */
  get attached() {
    return this.attachedNow;
  }

  /**
   * `linked` : la commande du lien en vigueur. Une commande que le commerce ne connaît
   * plus ne libère rien : on ne sait pas qu'elle est annulée.
   *
   * @throws {SupplyAlreadyOrderedError} elle n'est pas annulée.
   */
  assertFree(linked: LinkedOrderStanding | null): void {
    if (this.current === null || linked?.state === "cancelled") {
      return;
    }
    throw new SupplyAlreadyOrderedError(
      linked === null ? null : { orderNumber: linked.orderNumber, isDone: linked.state === "done" },
    );
  }

  /** @throws {SupplyAlreadyOrderedError} la commande en vigueur n'est pas annulée. */
  attach(link: SupplyOrderLink, linked: LinkedOrderStanding | null, gesture: EventGesture): void {
    this.assertFree(linked);
    if (this.current !== null) {
      this.releasedNow = { link: this.current, gesture };
    }
    this.current = link;
    this.attachedNow = { link, gesture };
  }
}
