import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import type { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import type { Journal } from "../../../../platform/journal/journal.js";
import type { PurchaseOrder } from "../domain/entities/purchase-order.js";
import { PurchaseOrderNotFoundError } from "../domain/errors/purchase-order-errors.js";
import type { PurchaseOrderRepository } from "../domain/ports/purchase-order.repository.js";
import { PURCHASE_ORDER_SUBJECT } from "../domain/purchase-order-facts.js";

/** Les ports d'un geste qui charge, mute et enregistre une commande. */
export interface OrderGesturePorts {
  readonly orders: PurchaseOrderRepository;
  readonly journal: Journal;
  readonly uow: UnitOfWork;
}

/** La commande, ou 404. */
export async function requireOrder(
  orders: PurchaseOrderRepository,
  id: string,
): Promise<PurchaseOrder> {
  const order = await orders.load(id);
  if (order === null) {
    throw new PurchaseOrderNotFoundError(id);
  }
  return order;
}

/** Enregistre la commande et inscrit le fait du geste, cité par la référence de la commande. */
export async function saveOrder(
  ports: Pick<OrderGesturePorts, "orders" | "journal">,
  order: PurchaseOrder,
  type: JournalFactType,
  detail: Readonly<Record<string, unknown>> = {},
): Promise<void> {
  await ports.orders.save(order);
  await inscribeOnOrder(ports.journal, order, type, detail);
}

/** Inscrit un fait sur une commande, citée par sa référence. */
export function inscribeOnOrder(
  journal: Journal,
  order: PurchaseOrder,
  type: JournalFactType,
  detail: Readonly<Record<string, unknown>>,
): Promise<void> {
  return journal.append({
    type,
    subjectType: PURCHASE_ORDER_SUBJECT,
    subjectId: order.id,
    payload: { subjectLabel: order.reference, ...detail },
  });
}

/**
 * Le cycle de tous les gestes simples sur une commande : charger, muter par
 * une méthode de l'agrégat, enregistrer et journaliser — dans une
 * transaction, et rien si la méthode dit que rien ne change.
 *
 * @param mutate rend le détail du fait, ou `null` si rien ne change.
 */
export async function mutateOrder(
  ports: OrderGesturePorts,
  orderId: string,
  type: JournalFactType,
  mutate: (order: PurchaseOrder) => Readonly<Record<string, unknown>> | null,
): Promise<void> {
  await ports.uow.run(async () => {
    const order = await requireOrder(ports.orders, orderId);
    const detail = mutate(order);
    if (detail !== null) {
      await saveOrder(ports, order, type, detail);
    }
  });
}
