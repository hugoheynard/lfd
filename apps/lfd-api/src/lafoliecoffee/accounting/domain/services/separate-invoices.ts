import type { InvoiceableOrder, PayerInvoicePlan, PayerOrders } from "./monthly-invoicing.js";
import { closureHasPassed } from "./pending-order-cycle.js";
import type { PayerCommitmentSheet } from "./public-commitment-blocker.js";

/**
 * **La commande facturée à part** (plan
 * `documentation/comptabilite/facturation/plan-facturer-une-commande-a-part.md`,
 * § 4.2), sa partie pure : quand la marque vaut, et à quelle clôture une
 * facture à part peut partir. Ni horloge, ni port.
 *
 * La marque est l'identifiant de la commande qui donne sa facture : le sien
 * pour la commande mise à part, celui de l'origine pour ses compléments et son
 * reliquat. Elle entre dans `invoiceGroupKey` : une marque, une facture.
 */

/** Une commande mise à part, nommée pour l'écran. */
export interface SeparateOrder {
  readonly orderId: string;
  readonly orderNumber: string;
}

/**
 * Un payeur qui donne son numéro sur le devis de période n'a qu'un devis par
 * clôture (la base n'en admet pas deux) : ses marques ne valent rien.
 */
export function separationIsNeutral(
  payerId: string,
  sheets: ReadonlyMap<string, PayerCommitmentSheet>,
): boolean {
  return sheets.get(payerId)?.timing === "on_period_quote";
}

/**
 * Les bons par payeur, marques neutralisées là où elles ne valent rien —
 * AVANT `planMonthlyInvoices`, par quiconque range des bons en factures :
 * sans quoi le second groupe d'un payeur sur devis disparaîtrait sans un mot.
 */
export function withNeutralSeparations(
  payers: readonly PayerOrders[],
  sheets: ReadonlyMap<string, PayerCommitmentSheet>,
): readonly PayerOrders[] {
  return payers.map((payer) =>
    separationIsNeutral(payer.payerId, sheets) ? withoutSeparations(payer) : payer,
  );
}

/** Les bons d'un payeur, sans aucune marque : la facture d'un devis de période est unique. */
export function withoutSeparations(payer: PayerOrders): PayerOrders {
  return { ...payer, orders: payer.orders.map(unseparated) };
}

function unseparated(order: InvoiceableOrder): InvoiceableOrder {
  const { separateOrderId: _ignored, ...rest } = order;
  return rest;
}

/** Ce que l'émission sait de la clôture qu'elle tente. */
export interface ClosureStanding {
  readonly closesAt: Date;
  /** La dernière clôture où la facture est passée (`InvoicingProgress`). */
  readonly lastRunClosure: Date | null;
  /** Les commandes à part dont le refus est rangé à cette clôture. */
  readonly blockedSeparateOrders: ReadonlySet<string>;
}

/**
 * **Les factures qui partent à cette clôture.** Une facture à part ne part à
 * une clôture déjà passée que si son refus y est rangé : elle attend sinon la
 * clôture suivante de son payeur, comme `pendingOrderIsInCycle` l'annonce —
 * les deux lisent {@link closureHasPassed}. Elle ne se perd jamais : la
 * première clôture du payeur où la facture n'est pas passée la prend.
 *
 * Conséquence assumée : une émission interrompue puis reprise laisse les
 * factures à part qu'elle n'avait pas atteintes à la clôture suivante.
 *
 * Le refus se retrouve par la commande, pas par la clé entière : corriger un
 * mandat ou un engagement après un refus change la clé, pas la facture due.
 *
 * Les factures habituelles ne sont pas concernées.
 */
export function invoicesLeavingAt(
  invoices: readonly PayerInvoicePlan[],
  standing: ClosureStanding,
): readonly PayerInvoicePlan[] {
  if (!closureHasPassed(standing.closesAt, standing.lastRunClosure)) {
    return invoices;
  }
  return invoices.filter(
    ({ separateOrderId }) =>
      separateOrderId === undefined || standing.blockedSeparateOrders.has(separateOrderId),
  );
}
