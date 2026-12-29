import type { EventLinkedOrder } from "../../../channels/commerce/index.js";
import { KnownLinkedOrders } from "../../../event/application/commands/__tests__/commerce-doubles.js";
import type { EventGesture } from "../../../event/domain/entities/event-order-book.js";
import { SupplyOrderFile, type SupplyOrderLink } from "../../domain/entities/supply-order-file.js";
import { type LiveSupplyLink, LiveSupplyLinks } from "../../domain/ports/live-supply-links.js";
import { SupplyOrderFileRepository } from "../../domain/ports/supply-order-file.repository.js";
import { OpenSupplyOrders } from "../services/open-supply-orders.js";

/** Les liens en vigueur en mémoire, un par couple ; il garde ce qui se referme. */
export class InMemorySupplyOrders extends SupplyOrderFileRepository {
  readonly live = new Map<string, SupplyOrderLink>();
  readonly released: SupplyOrderLink[] = [];
  /** Qui a posé chaque lien, et quand. */
  readonly gestures: EventGesture[] = [];

  load(eventOrderId: string, supplierId: string): Promise<SupplyOrderFile> {
    const live = this.live.get(`${eventOrderId}/${supplierId}`) ?? null;
    return Promise.resolve(SupplyOrderFile.rehydrate(eventOrderId, supplierId, live));
  }

  save(file: SupplyOrderFile): Promise<void> {
    if (file.released !== null) {
      this.released.push(file.released.link);
    }
    if (file.attached !== null) {
      this.gestures.push(file.attached.gesture);
    }
    if (file.live !== null) {
      this.live.set(`${file.eventOrderId}/${file.supplierId}`, file.live);
    }
    return Promise.resolve();
  }
}

class KnownSupplyLinks extends LiveSupplyLinks {
  constructor(private readonly known: readonly LiveSupplyLink[]) {
    super();
  }

  ofEvent(): Promise<readonly LiveSupplyLink[]> {
    return Promise.resolve(this.known);
  }
}

/** Une commande liée, à faire ; son numéro suit son identifiant. */
export function linkedOrder(over: Partial<EventLinkedOrder> = {}): EventLinkedOrder {
  return { orderId: "ord_1", orderNumber: "LFC-1", day: "2026-12-05", state: "open", ...over };
}

/** Les commandes de l'atelier d'un événement ; aucune par défaut. */
export function supplyOrders(
  links: readonly LiveSupplyLink[] = [],
  orders: readonly EventLinkedOrder[] = [],
): OpenSupplyOrders {
  return new OpenSupplyOrders(new KnownSupplyLinks(links), new KnownLinkedOrders(orders));
}
