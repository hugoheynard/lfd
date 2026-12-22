import { Injectable } from "@nestjs/common";

import { AccountOrderSettlement } from "../../../orders/domain/ports/account-order-settlement.js";
import { OrderCollectionRepository } from "../../domain/ports/order-collection.repository.js";

/**
 * La comptabilité répond au solde d'une commande au compte : sa ligne
 * d'encaissement encore ouverte (`due` ou `excluded`) prend le montant facturable (plan E6c2, § 4
 * BLOQUANT 5). Sans ligne, rien à faire : elle naîtra du montant facturable
 * (`PrismaOrderCollectionRepository.load`).
 *
 * Implémente le port que la commande déclare ; relié dans
 * `appBootstrap/wiring/lafoliecoffee/account-order-engagement.module.ts`.
 */
@Injectable()
export class AccountOrderSettling extends AccountOrderSettlement {
  constructor(private readonly collections: OrderCollectionRepository) {
    super();
  }

  /**
   * Un solde à zéro passe une ligne ouverte en `nothing_due` ; une ligne
   * engagée garde son état.
   *
   * @throws {NothingDueOrderError} un solde positif sur une ligne `nothing_due`
   *         (terminal) : le solde n'est pas posé, et l'erreur le nomme.
   */
  async alignOnSettlement(orderId: string, amountCents: number, at: Date): Promise<void> {
    const existing = await this.collections.ofOrder(orderId);
    if (existing === null) {
      return;
    }
    const changed =
      amountCents === 0 && isOpen(existing.stateName)
        ? existing.becomeNothingDue(at)
        : existing.alignOnSettlement(amountCents, at);
    if (changed) {
      await this.collections.saveAll([existing]);
    }
  }
}

/** Une ligne libre de suivre son bon : ni engagée, ni close. */
function isOpen(state: string): boolean {
  return state === "due" || state === "excluded";
}
