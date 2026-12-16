import { simulateInvoiceDossier } from "../../../domain/services/invoice-dossier.js";
import type { InvoiceableOrder } from "../../../domain/services/monthly-invoicing.js";
import type { BoardGroup } from "./closure-board-group.js";

/** Une facture à venir : les bons qu'elle prendrait aujourd'hui, et ses montants. */
export interface UpcomingInvoice {
  readonly billable: readonly InvoiceableOrder[];
  readonly htCents: number;
  readonly vatCents: number;
  readonly ttcCents: number;
}

/**
 * **Ce que serait la facture d'un groupe, émise maintenant** — le calcul même
 * de l'émission, sur ses seuls bons facturables. La procédure de prélèvement et
 * « À pointer » le partagent : deux écrans qui chiffreraient chacun la même
 * facture finiraient par se contredire. La somme des bons n'en tient pas lieu,
 * la TVA se calcule une fois sur la facture.
 */
export function upcomingInvoiceOf(group: BoardGroup): UpcomingInvoice {
  const billable = group.orders.filter((row) => row.billable).map((row) => row.order);
  const { vat } = simulateInvoiceDossier(billable.map((order) => order.frozen)).invoice;
  return {
    billable,
    htCents: vat.taxableBaseCents,
    vatCents: vat.vatCents,
    ttcCents: vat.totalCents,
  };
}
