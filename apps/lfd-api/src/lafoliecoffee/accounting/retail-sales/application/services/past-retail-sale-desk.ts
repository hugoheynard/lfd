import type { PastRetailSaleView } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { BusinessError, DomainError } from "../../../../../platform/shared/errors/app-error.js";
import { RetailSalesStart } from "../../domain/entities/retail-sales-start.js";
import { RetailOrderReader } from "../../domain/ports/retail-order.reader.js";
import { RetailSaleRepository } from "../../domain/ports/retail-sale.repository.js";
import { RetailSalesStateReader } from "../../domain/ports/retail-sales-state.reader.js";
import { PastRetailSaleEligibility } from "./past-retail-sale-eligibility.js";

/**
 * Ce que la fiche commande affiche d'« Enregistrer la vente passée » : le jour
 * que l'écriture portera, ou la raison qui l'empêche. Ne verrouille ni n'écrit
 * rien ; le geste rejuge.
 */
@Injectable()
export class PastRetailSaleDesk {
  constructor(
    private readonly orders: RetailOrderReader,
    private readonly sales: RetailSaleRepository,
    private readonly state: RetailSalesStateReader,
    private readonly eligibility: PastRetailSaleEligibility,
  ) {}

  /** `null` : le geste n'a pas lieu d'être — commande de pro, ou vente enregistrée. */
  async of(orderId: string): Promise<PastRetailSaleView | null> {
    const order = await this.orders.orderOf(orderId);
    if (order?.clientele !== "public" || (await this.sales.load(orderId)) !== null) {
      return null;
    }
    try {
      const { sale } = await this.eligibility.judge({
        order,
        alreadyRecorded: false,
        startOf: async (legalEntityId) =>
          RetailSalesStart.fromState({
            legalEntityId,
            startsOn: (await this.state.startsOn()).get(legalEntityId) ?? null,
          }),
      });
      return { refusal: null, entryDay: sale.toState().settledOn };
    } catch (error: unknown) {
      if (error instanceof BusinessError || error instanceof DomainError) {
        return { refusal: error.message, entryDay: null };
      }
      throw error;
    }
  }
}
