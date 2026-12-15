import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import type { Journal } from "../../../../platform/journal/journal.js";
import { ShipmentNotFoundError } from "../../shipment/domain/errors/shipment-errors.js";
import { SHIPMENT_SUBJECT } from "../../shipment/domain/shipment-facts.js";
import type { LandedCost, LandedCosts } from "../domain/entities/landed-costs.js";
import type { LandedCostsRepository } from "../domain/ports/landed-costs.repository.js";

/** Les frais du conteneur, ou 404. */
export async function requireCosts(
  costs: LandedCostsRepository,
  shipmentId: string,
): Promise<LandedCosts> {
  const loaded = await costs.load(shipmentId);
  if (loaded === null) {
    throw new ShipmentNotFoundError(shipmentId);
  }
  return loaded;
}

/**
 * Enregistre les frais et inscrit le fait sous le conteneur : la nature,
 * jamais le montant. Le journal se lit sans le droit de la valeur.
 */
export async function saveCosts(
  ports: { readonly costs: LandedCostsRepository; readonly journal: Journal },
  costs: LandedCosts,
  type: JournalFactType,
  cost: LandedCost,
): Promise<void> {
  await ports.costs.save(costs);
  await ports.journal.append({
    type,
    subjectType: SHIPMENT_SUBJECT,
    subjectId: costs.shipmentId,
    payload: { subjectLabel: costs.shipmentReference, costId: cost.id, kind: cost.kind },
  });
}
