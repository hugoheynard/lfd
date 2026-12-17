import type { StaffShelfStockView } from "@lfd/backoffice-contracts";
import { instantToLocal } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { DayShelfStock } from "../../../resupply/application/day-shelf-stock.js";
import { CounterImmediateWithoutStock } from "../../../resupply/domain/counter-immediate-without-stock.js";
import { GetStaffShelfStockQuery } from "./get-staff-shelf-stock.query.js";
import { PickupAddressNotFoundError } from "../../../pickup-addresses/domain/pickup-errors.js";
import { SiteDaySettingsReader } from "../../domain/ports/site-day-settings.reader.js";

/**
 * **Le reste du jour à une vitrine, pour la saisie de l'équipe** : lu par le
 * MÊME calcul que la garde de la passation (`DayShelfStock.at`, que
 * `ShelfCircuit.hold` juge sous verrou) — l'écran et le refus ne peuvent pas
 * dire deux restes. Sans verrou : c'est un affichage, la passation reste
 * seule juge.
 *
 * Toujours aujourd'hui, heure de Paris : une commande sur stock ne vise que
 * le jour même (`ensureSupplyFits`). Le réglage « vendre sans le stock reçu »
 * du point est servi, lu par le même port que la passation
 * (`CounterImmediateWithoutStock`) : il vaut pour toute saisie de l'équipe
 * (décidé par Hugo le 2026-12-13).
 *
 * @throws {PickupAddressNotFoundError} aucun reste, et aucun point à cet identifiant.
 */
@QueryHandler(GetStaffShelfStockQuery)
export class GetStaffShelfStockHandler implements IQueryHandler<
  GetStaffShelfStockQuery,
  StaffShelfStockView
> {
  constructor(
    private readonly stock: DayShelfStock,
    private readonly clock: Clock,
    private readonly withoutStock: CounterImmediateWithoutStock,
    private readonly sites: SiteDaySettingsReader,
  ) {}

  async execute(query: GetStaffShelfStockQuery): Promise<StaffShelfStockView> {
    const today = instantToLocal(this.clock.now()).day;
    const [lines, immediateWithoutStock] = await Promise.all([
      this.stock.at(query.siteId, today),
      this.withoutStock.allowsAt(query.siteId),
    ]);
    if (lines.length === 0 && !(await this.sites.forDay(today, [query.siteId])).has(query.siteId)) {
      throw new PickupAddressNotFoundError(query.siteId);
    }
    return {
      stock: lines.map((line) => ({
        sku: line.sku,
        label: line.label,
        saleUnit: line.saleUnit,
        receivedQuantity: line.receivedQuantity,
        estimatedStock: line.estimatedStock,
      })),
      immediateWithoutStock,
    };
  }
}
