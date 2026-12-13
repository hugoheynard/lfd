import type { StaffShelfStockView } from "@lfd/backoffice-contracts";
import { instantToLocal } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { DayShelfStock } from "../../../resupply/application/day-shelf-stock.js";
import { GetStaffShelfStockQuery } from "./get-staff-shelf-stock.query.js";

/**
 * **Le reste du jour à une vitrine, pour la saisie de l'équipe** : lu par le
 * MÊME calcul que la garde de la passation (`DayShelfStock.at`, que
 * `ShelfCircuit.hold` juge sous verrou) — l'écran et le refus ne peuvent pas
 * dire deux restes. Sans verrou : c'est un affichage, la passation reste
 * seule juge.
 *
 * Toujours aujourd'hui, heure de Paris : une commande sur stock ne vise que
 * le jour même (`ensureSupplyFits`). Le réglage « vendre sans le stock reçu »
 * du comptoir n'est pas lu : le commercial compte toujours.
 */
@QueryHandler(GetStaffShelfStockQuery)
export class GetStaffShelfStockHandler implements IQueryHandler<
  GetStaffShelfStockQuery,
  StaffShelfStockView
> {
  constructor(
    private readonly stock: DayShelfStock,
    private readonly clock: Clock,
  ) {}

  async execute(query: GetStaffShelfStockQuery): Promise<StaffShelfStockView> {
    const today = instantToLocal(this.clock.now()).day;
    const lines = await this.stock.at(query.siteId, today);
    return {
      stock: lines.map((line) => ({
        sku: line.sku,
        label: line.label,
        saleUnit: line.saleUnit,
        receivedQuantity: line.receivedQuantity,
        estimatedStock: line.estimatedStock,
      })),
    };
  }
}
