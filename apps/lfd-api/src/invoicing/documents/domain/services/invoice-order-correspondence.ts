import {
  COMMERCIAL_INVOICE,
  type InvoiceHead,
} from "../../../invoice/domain/entities/invoice.types.js";

/**
 * **La correspondance des bons** — ce que la dernière page d'une facture dit
 * au client qui repointe ses bons de commande (plan
 * `reference-de-commande-du-client.md`, § 5).
 *
 * Les bons sont regroupés par la référence que le client leur a donnée, dans
 * l'ordre de la première commande de chaque référence (l'ordre de la pièce,
 * celui de la passation), « Sans référence » en dernier. Chaque groupe porte
 * le sous-total que son logiciel attend en face de son bon de commande, et
 * le pied le HT de la facture.
 *
 * Les montants sont les HT figés des bons (`pretaxCents`), dont la somme vaut
 * la base imposable : `Invoice.issue` le refuse autrement. Un avoir n'en a
 * pas (§ 5) : sa correspondance ne donne que les références.
 */
export interface OrderCorrespondence {
  readonly groups: readonly OrderCorrespondenceGroup[];
  /** Le HT de la facture ; `null` sur un avoir, qui ne donne aucun montant. */
  readonly totalPretaxCents: number | null;
}

export interface OrderCorrespondenceGroup {
  /** La référence du client ; `null` pour le groupe « Sans référence ». */
  readonly externalOrderNumber: string | null;
  readonly rows: readonly OrderCorrespondenceRow[];
  /** Σ des HT de ses bons ; `null` sur un avoir. */
  readonly subtotalCents: number | null;
}

export interface OrderCorrespondenceRow {
  /** `AAAA-MM-JJ`, ou `null` : réception non constatée à l'émission. */
  readonly receivedOn: string | null;
  /** Notre numéro de commande. */
  readonly reference: string;
  readonly deliveryNoteNumbers: readonly string[];
  /** Le HT du bon ; `null` sur un avoir. */
  readonly pretaxCents: number | null;
}

/**
 * La correspondance d'une pièce ; `null` quand aucun de ses bons ne porte de
 * référence — la page n'existe pas, et la pièce garde ses octets d'avant.
 */
export function orderCorrespondenceOf(
  state: Pick<InvoiceHead, "type" | "orders" | "vat">,
): OrderCorrespondence | null {
  if (!state.orders.some((order) => order.externalOrderNumber !== undefined)) {
    return null;
  }
  const withAmounts = state.type === COMMERCIAL_INVOICE;
  const byReference = new Map<string | null, OrderCorrespondenceRow[]>();
  for (const order of state.orders) {
    const key = order.externalOrderNumber ?? null;
    const rows = byReference.get(key) ?? [];
    rows.push({
      receivedOn: order.receivedOn,
      reference: order.reference,
      deliveryNoteNumbers: order.deliveryNoteNumbers ?? [],
      pretaxCents: withAmounts ? (order.pretaxCents ?? null) : null,
    });
    byReference.set(key, rows);
  }
  const unreferenced = byReference.get(null);
  byReference.delete(null);
  const groups = [...byReference.entries()].map(([key, rows]) => groupOf(key, rows));
  return {
    groups: unreferenced === undefined ? groups : [...groups, groupOf(null, unreferenced)],
    totalPretaxCents: withAmounts ? state.vat.taxableBaseCents : null,
  };
}

function groupOf(
  externalOrderNumber: string | null,
  rows: readonly OrderCorrespondenceRow[],
): OrderCorrespondenceGroup {
  const amounts = rows.map((row) => row.pretaxCents);
  const subtotalCents = amounts.every((cents): cents is number => cents !== null)
    ? amounts.reduce((total, cents) => total + cents, 0)
    : null;
  return { externalOrderNumber, rows, subtotalCents };
}
