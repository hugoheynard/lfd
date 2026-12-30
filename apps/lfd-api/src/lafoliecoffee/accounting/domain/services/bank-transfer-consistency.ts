import type { InvoiceTrace, SettledOrderTrace } from "../ports/bank-transfer-trace.reader.js";

/**
 * Les écarts que le contrôle de cohérence sait nommer :
 * - `order_without_allocation` : un bon cite un virement que le bloc
 *   `payment` ne connaît pas pour sa facture (aucune part, ou la part d'un
 *   autre virement) ;
 * - `order_without_invoice` : un bon réglé par virement qu'aucune facture ne
 *   porte ;
 * - `allocation_unknown_invoice` : une part du bloc sur une facture que la
 *   facturation ne connaît pas ;
 * - `allocation_order_not_settled` : une part du bloc sur une facture dont un
 *   bon n'est pas réglé par ce virement ;
 * - `allocation_unknown_subject` : une part sur un sujet qui n'est pas une
 *   facture ;
 * - `orders_without_settlement` : un bon réglé par virement dont la facture
 *   n'a pas de ligne au registre du bloc `invoicing` (ou celle d'un autre
 *   virement) — l'écart que la fenêtre de transition peut créer ;
 * - `settlement_without_orders` : une facture que le registre du bloc
 *   `invoicing` dit réglée par un virement, sans que tous ses bons le soient
 *   par lui — l'écart qui la retirerait en silence de « à rapprocher » ;
 * - `standalone_without_settlement` : un virement enregistré règle une facture
 *   libre que le registre ne dit pas réglée par lui ;
 * - `standalone_without_allocation` : le registre dit une facture libre réglée
 *   par un virement qui, au bloc `payment`, ne la règle pas ;
 * - `standalone_still_collectable` : une facture libre réglée par un virement
 *   n'est pas sortie du prélèvement par lui — elle pourrait être encaissée deux
 *   fois.
 */
export type BankTransferGapKind =
  | "order_without_allocation"
  | "order_without_invoice"
  | "allocation_unknown_invoice"
  | "allocation_order_not_settled"
  | "allocation_unknown_subject"
  | "orders_without_settlement"
  | "settlement_without_orders"
  | "standalone_without_settlement"
  | "standalone_without_allocation"
  | "standalone_still_collectable";

/** Un écart entre la facturation et le bloc `payment`. Rien ne le corrige tout seul. */
export interface BankTransferGap {
  readonly kind: BankTransferGapKind;
  readonly transferId: string;
  /** La facture (ou le sujet) en cause ; `null` pour un bon sans facture. */
  readonly invoiceId: string | null;
  readonly invoiceNumber: string | null;
  /** Le bon en cause, quand l'écart en nomme un. */
  readonly orderId: string | null;
}

/** Ce que le bloc dit d'une facture : le virement qui la règle. */
export interface InvoiceAllocationFact {
  readonly invoiceId: string;
  readonly transferId: string;
}

/** Ce que le registre du bloc `invoicing` dit d'une facture : le virement qui la règle. */
export interface InvoiceSettlementFact {
  readonly invoiceId: string;
  readonly transferId: string;
}

/** Un virement que le bloc a enregistré : ses factures et ses autres sujets. */
export interface RecordedTransferFact {
  readonly transferId: string;
  readonly invoiceIds: readonly string[];
  /** Les sujets qui ne sont pas des factures, en `type/id`. */
  readonly otherSubjects: readonly string[];
}

/**
 * **Côté facturation** : chaque bon réglé par virement doit trouver, au bloc,
 * la part de ce virement sur sa facture.
 */
export function settledOrderGaps(
  orders: readonly SettledOrderTrace[],
  allocations: readonly InvoiceAllocationFact[],
): readonly BankTransferGap[] {
  const byInvoice = new Map(allocations.map((fact) => [fact.invoiceId, fact.transferId]));
  const gaps: BankTransferGap[] = [];
  for (const order of orders) {
    const base = {
      transferId: order.bankTransferId,
      invoiceId: order.invoiceId,
      invoiceNumber: order.invoiceNumber,
      orderId: order.orderId,
    };
    if (order.invoiceId === null) {
      gaps.push({ kind: "order_without_invoice", ...base });
    } else if (byInvoice.get(order.invoiceId) !== order.bankTransferId) {
      gaps.push({ kind: "order_without_allocation", ...base });
    }
  }
  return gaps;
}

/**
 * **Côté bloc** : chaque part d'un virement enregistré doit tomber sur une
 * facture connue, dont tous les bons sont réglés par ce virement.
 */
export function recordedTransferGaps(
  transfers: readonly RecordedTransferFact[],
  invoices: readonly InvoiceTrace[],
): readonly BankTransferGap[] {
  const byId = new Map(invoices.map((invoice) => [invoice.invoiceId, invoice]));
  const gaps: BankTransferGap[] = [];
  for (const transfer of transfers) {
    for (const subject of transfer.otherSubjects) {
      gaps.push(gap("allocation_unknown_subject", transfer.transferId, subject, null, null));
    }
    for (const invoiceId of transfer.invoiceIds) {
      const invoice = byId.get(invoiceId);
      if (invoice === undefined) {
        gaps.push(gap("allocation_unknown_invoice", transfer.transferId, invoiceId, null, null));
        continue;
      }
      // Sans bon par nature : `standaloneInvoiceGaps` la juge sur les registres.
      if (invoice.standalone) {
        continue;
      }
      const stray = invoice.orders.find(
        (order) => order.settledByTransferId !== transfer.transferId,
      );
      if (stray !== undefined || invoice.orders.length === 0) {
        gaps.push(
          gap(
            "allocation_order_not_settled",
            transfer.transferId,
            invoiceId,
            invoice.number,
            stray?.orderId ?? null,
          ),
        );
      }
    }
  }
  return gaps;
}

/**
 * **Côté bons, face au registre de la facture** : chaque bon réglé par
 * virement et porté par une facture trouve au registre le même virement.
 */
export function unsettledOrderGaps(
  orders: readonly SettledOrderTrace[],
  settlements: readonly InvoiceSettlementFact[],
): readonly BankTransferGap[] {
  const byInvoice = new Map(settlements.map((fact) => [fact.invoiceId, fact.transferId]));
  return orders.flatMap((order) =>
    order.invoiceId === null || byInvoice.get(order.invoiceId) === order.bankTransferId
      ? []
      : [
          gap(
            "orders_without_settlement",
            order.bankTransferId,
            order.invoiceId,
            order.invoiceNumber,
            order.orderId,
          ),
        ],
  );
}

/**
 * **Côté registre de la facture** : chaque règlement rangé par le bloc
 * `invoicing` doit tomber sur une facture dont tous les bons sont réglés par
 * ce virement.
 */
export function settlementGaps(
  settlements: readonly InvoiceSettlementFact[],
  invoices: readonly InvoiceTrace[],
): readonly BankTransferGap[] {
  const byId = new Map(invoices.map((invoice) => [invoice.invoiceId, invoice]));
  return settlements.flatMap((settlement) => {
    const invoice = byId.get(settlement.invoiceId);
    if (invoice?.standalone === true) {
      return [];
    }
    const stray = invoice?.orders.find(
      (order) => order.settledByTransferId !== settlement.transferId,
    );
    if (invoice !== undefined && invoice.orders.length > 0 && stray === undefined) {
      return [];
    }
    return [
      gap(
        "settlement_without_orders",
        settlement.transferId,
        settlement.invoiceId,
        invoice?.number ?? null,
        stray?.orderId ?? null,
      ),
    ];
  });
}

/**
 * **Les factures libres** : sans bon, l'argent reçu (bloc `payment`) et la
 * facture (bloc `invoicing`) doivent nommer le même virement, et son suivi au
 * prélèvement aussi quand elle en a un.
 */
export function standaloneInvoiceGaps(
  invoices: readonly InvoiceTrace[],
  allocations: readonly InvoiceAllocationFact[],
  settlements: readonly InvoiceSettlementFact[],
): readonly BankTransferGap[] {
  const allocated = new Map(allocations.map((fact) => [fact.invoiceId, fact.transferId]));
  const settled = new Map(settlements.map((fact) => [fact.invoiceId, fact.transferId]));
  return invoices
    .filter((invoice) => invoice.standalone)
    .flatMap(({ invoiceId, number, collection }) => {
      const received = allocated.get(invoiceId);
      const recorded = settled.get(invoiceId);
      if (received === recorded) {
        return received === undefined ||
          collection === undefined ||
          collection.settledByTransferId === received
          ? []
          : [gap("standalone_still_collectable", received, invoiceId, number, null)];
      }
      if (received !== undefined) {
        return [gap("standalone_without_settlement", received, invoiceId, number, null)];
      }
      return recorded === undefined
        ? []
        : [gap("standalone_without_allocation", recorded, invoiceId, number, null)];
    });
}

function gap(
  kind: BankTransferGapKind,
  transferId: string,
  invoiceId: string | null,
  invoiceNumber: string | null,
  orderId: string | null,
): BankTransferGap {
  return { kind, transferId, invoiceId, invoiceNumber, orderId };
}
