import type { InvoiceDossierOrder } from "../ports/invoice-dossier.reader.js";
import { simulateInvoiceDossier } from "./invoice-dossier.js";
import type { InvoiceDossier } from "./invoice-dossier.types.js";
import type { SeparateOrder } from "./separate-invoices.js";

/** La facture d'un bon : l'émise qui le porte, ou celle à venir qui le prendra. */
export interface DossierBill {
  /** Deux bons de même clé sont sur la même facture. */
  readonly key: string;
  /** Le numéro de la facture émise ; `null` : à venir. */
  readonly number: string | null;
  /** La commande qu'elle porte à part ; absente : la facture habituelle. */
  readonly separateOrder?: SeparateOrder;
  /** Le numéro d'engagement d'une facture à venir ; `null` sans. */
  readonly commitmentNumber: string | null;
}

/** Une facture du dossier : ses bons, et le calcul fait sur eux seuls. */
export interface BilledDossier {
  readonly bill: DossierBill;
  readonly orderReferences: readonly string[];
  readonly dossier: InvoiceDossier;
}

const USUAL_BILL: DossierBill = { key: "", number: null, commitmentNumber: null };

/**
 * **Une simulation par facture réelle** : chaque facture calcule sa TVA sur ses
 * seuls bons, comme l'émission. Une simulation de tout le cycle annoncerait un
 * total qui n'est celui d'aucune facture. L'habituelle d'abord, puis celles à
 * part, dans l'ordre de leur premier bon.
 */
export function billedDossiersOf(
  entries: readonly Pick<InvoiceDossierOrder, "order" | "bill">[],
): readonly BilledDossier[] {
  const groups = new Map<string, { bill: DossierBill; orders: InvoiceDossierOrder["order"][] }>();
  for (const { order, bill = USUAL_BILL } of entries) {
    const group = groups.get(bill.key) ?? { bill, orders: [] };
    group.orders.push(order);
    groups.set(bill.key, group);
  }
  const all = [...groups.values()].map(({ bill, orders }) => ({
    bill,
    orderReferences: orders.map((order) => order.reference),
    dossier: simulateInvoiceDossier(orders),
  }));
  return [
    ...all.filter(({ bill }) => bill.separateOrder === undefined),
    ...all.filter(({ bill }) => bill.separateOrder !== undefined),
  ];
}

/** « Facture FA-…-000012 — à part : CMD-7 » : ce qui la distingue, pour un export. */
export function billLabel({ number, separateOrder, commitmentNumber }: DossierBill): string {
  const nature =
    separateOrder === undefined ? "facture habituelle" : `à part : ${separateOrder.orderNumber}`;
  const commitment = commitmentNumber === null ? "" : ` — engagement ${commitmentNumber}`;
  return `${number === null ? "Facture à venir" : `Facture ${number}`} — ${nature}${commitment}`;
}
