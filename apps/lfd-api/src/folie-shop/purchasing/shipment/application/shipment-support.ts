import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import type { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import type { Journal } from "../../../../platform/journal/journal.js";
import type { ActiveWarehousesReader } from "../../../stock/channels/index.js";
import type { Destination, Shipment } from "../domain/entities/shipment.js";
import { ShipmentNotFoundError } from "../domain/errors/shipment-errors.js";
import type { ShipmentRepository } from "../domain/ports/shipment.repository.js";
import { SHIPMENT_SUBJECT } from "../domain/shipment-facts.js";

/** Les ports d'un geste qui charge, mute et enregistre un conteneur. */
export interface ShipmentGesturePorts {
  readonly shipments: ShipmentRepository;
  readonly journal: Journal;
  readonly uow: UnitOfWork;
}

/** Le conteneur, ou 404. */
export async function requireShipment(
  shipments: ShipmentRepository,
  id: string,
): Promise<Shipment> {
  const shipment = await shipments.load(id);
  if (shipment === null) {
    throw new ShipmentNotFoundError(id);
  }
  return shipment;
}

/** Enregistre le conteneur et inscrit le fait du geste, cité par sa référence. */
export async function saveShipment(
  ports: Pick<ShipmentGesturePorts, "shipments" | "journal">,
  shipment: Shipment,
  type: JournalFactType,
  detail: Readonly<Record<string, unknown>> = {},
): Promise<void> {
  await ports.shipments.save(shipment);
  await ports.journal.append({
    type,
    subjectType: SHIPMENT_SUBJECT,
    subjectId: shipment.id,
    payload: { subjectLabel: shipment.reference, ...detail },
  });
}

/**
 * Le cycle des gestes simples : charger, muter par une méthode de l'agrégat,
 * enregistrer et journaliser, dans une transaction, et rien si la méthode dit
 * que rien ne change.
 *
 * @param mutate rend le détail du fait, ou `null` si rien ne change.
 */
export async function mutateShipment(
  ports: ShipmentGesturePorts,
  shipmentId: string,
  type: JournalFactType,
  mutate: (shipment: Shipment) => Readonly<Record<string, unknown>> | null,
): Promise<void> {
  await ports.uow.run(async () => {
    const shipment = await requireShipment(ports.shipments, shipmentId);
    const detail = mutate(shipment);
    if (detail !== null) {
      await saveShipment(ports, shipment, type, detail);
    }
  });
}

/** La destination lue par la porte du stock : son nom si c'est un entrepôt en service. */
export async function destinationOf(
  warehouses: ActiveWarehousesReader,
  id: string,
): Promise<Destination> {
  const names = await warehouses.namesOf([id]);
  return { id, name: names.get(id) ?? null };
}
