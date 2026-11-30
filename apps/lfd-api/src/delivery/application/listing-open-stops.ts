import { Injectable } from "@nestjs/common";

import {
  DeliveryOrderStatesReader,
  OpenStopsReader,
  type OpenStopsPage,
} from "../channels/commerce/index.js";
import { OpenStopRowsReader } from "../domain/ports/open-stop-rows.reader.js";

/**
 * **Les arrêts restés ouverts**, tels que la livraison les publie pour les
 * rattrapages de la comptabilité (`le-pointage-et-les-rattrapages.md`).
 *
 * Deux lectures, par lot : la page des arrêts sur les tables de la livraison
 * (comptée et paginée par la base), puis l'état de leurs commandes au
 * commerce, pour la page seulement. Une commande que le commerce ne connaît
 * plus se lit « à remettre », comme à la clôture sans remise.
 */
@Injectable()
export class ListingOpenStops extends OpenStopsReader {
  constructor(
    private readonly rows: OpenStopRowsReader,
    private readonly states: DeliveryOrderStatesReader,
  ) {
    super();
  }

  async page(
    today: string,
    window: { readonly offset: number; readonly limit: number },
    search: string | null = null,
  ): Promise<OpenStopsPage> {
    const { rows, total } = await this.rows.page(today, window, search);
    const known = await this.states.statesOf([...new Set(rows.map((row) => row.orderId))]);
    const stateOf = new Map(known.map((row) => [row.orderId, row.state]));
    return {
      stops: rows.map((row) => ({ ...row, orderState: stateOf.get(row.orderId) ?? "open" })),
      total,
    };
  }
}
