import {
  htFromTtc,
  invoiceVatBreakdown,
  millicentsFromCents,
  splitCents,
  type InvoiceVatBreakdown,
} from "@lfd/money";

import { PIECE_UNIT } from "../../../../invoicing/channels/body/index.js";
import type { InvoiceDocumentLine } from "../../../../invoicing/channels/documents/index.js";
import { DomainError } from "../../../../platform/shared/errors/app-error.js";

/** Un billet tel que la facture le porte : son libellé, son prix payé TTC et son taux. */
export interface InvoicedTicket {
  readonly label: string;
  readonly priceCents: number;
  /** Le taux imprimé sur le billet (`5.5`) ; `null` sur un billet gratuit. */
  readonly vatRatePercent: number | null;
}

/** Le corps d'une facture de billets : une ligne par billet payant, et sa ventilation. */
export interface PurchaseInvoiceBody {
  readonly lines: readonly InvoiceDocumentLine[];
  readonly vat: InvoiceVatBreakdown;
}

/** Un billet en millièmes d'unité : une pièce. */
const ONE_PIECE_THOUSANDTHS = 1_000;
/** Les hors-taxes essayés autour du hors-taxe déduit, pour retomber sur le TTC encaissé. */
const HT_NUDGES = [0, -1, 1] as const;

/** Une facture de billets que la ventilation ne peut pas porter telle qu'encaissée. */
export class PurchaseInvoiceBodyError extends DomainError {
  constructor(reason: string) {
    super("folie_event.invoice.body", reason);
  }
}

/**
 * **Le corps de la facture d'une commande** (`plan-e5.md`, § 6.6 et § 12.5),
 * pur : une ligne par billet payant, au prix payé et au taux imprimés sur le
 * billet. **Le TTC encaissé fait foi** : par taux, le hors-taxe est celui dont
 * la ventilation de la facture (TVA = arrondi de la base × taux, EN 16931)
 * retombe exactement sur le TTC des billets ; il se répartit ensuite entre
 * les billets au prorata de leur prix. Rien n'est arrondi en silence : un TTC
 * qu'aucun hors-taxe ne rejoint est refusé, nommé.
 *
 * @throws {PurchaseInvoiceBodyError} un billet payant sans taux, des billets
 *         qui ne font pas le total payé, ou un TTC que la ventilation ne rejoint pas.
 */
export function purchaseInvoiceBody(
  tickets: readonly InvoicedTicket[],
  paidCents: number,
): PurchaseInvoiceBody {
  const priced = tickets.filter(({ priceCents }) => priceCents > 0);
  const sum = priced.reduce((total, { priceCents }) => total + priceCents, 0);
  if (priced.length === 0 || sum !== paidCents) {
    throw new PurchaseInvoiceBodyError(
      `les billets de la commande font ${String(sum)} c pour ${String(paidCents)} c encaissés : la facture ne s'émet pas sur un autre montant que celui payé.`,
    );
  }
  const lines: InvoiceDocumentLine[] = [];
  for (const [rate, group] of byRate(priced)) {
    lines.push(...linesOfRate(rate, group));
  }
  const vat = breakdownOf(lines);
  return { lines, vat };
}

function byRate(
  tickets: readonly InvoicedTicket[],
): ReadonlyMap<number, readonly InvoicedTicket[]> {
  const groups = new Map<number, InvoicedTicket[]>();
  for (const ticket of tickets) {
    const rate = ticket.vatRatePercent;
    if (rate === null) {
      throw new PurchaseInvoiceBodyError(
        `le billet « ${ticket.label} » est payant sans taux de TVA : donnez un taux à l'événement, puis reprenez la facture.`,
      );
    }
    groups.set(rate, [...(groups.get(rate) ?? []), ticket]);
  }
  return groups;
}

function linesOfRate(rate: number, tickets: readonly InvoicedTicket[]): InvoiceDocumentLine[] {
  const ttc = tickets.reduce((total, { priceCents }) => total + priceCents, 0);
  const ht = reachingHt(ttc, rate);
  const weights = new Map(tickets.map((ticket, index) => [index, BigInt(ticket.priceCents)]));
  const parts = splitCents(ht, weights);
  return tickets.map((ticket, index) => {
    const amountCents = parts.get(index) ?? 0;
    return {
      label: ticket.label,
      unitCode: PIECE_UNIT,
      quantityThousandths: ONE_PIECE_THOUSANDTHS,
      unitPriceMillicents: millicentsFromCents(amountCents),
      vatRate: rate,
      amountCents,
    };
  });
}

/** Le hors-taxe dont la ventilation de la facture retombe sur ce TTC. */
function reachingHt(ttcCents: number, rate: number): number {
  const ht = htReaching(ttcCents, rate);
  if (ht === null) {
    throw new PurchaseInvoiceBodyError(
      `aucun hors-taxe ne fait ${String(ttcCents)} c TTC à ${String(rate)} % au centime près : la facture attend une règle d'arrondi décidée avec le cabinet.`,
    );
  }
  return ht;
}

function htReaching(ttcCents: number, rate: number): number | null {
  const deduced = htFromTtc(ttcCents, rate);
  const found = HT_NUDGES.map((nudge) => deduced + nudge).find(
    (ht) => breakdownOf([{ amountCents: ht, vatRate: rate }]).totalCents === ttcCents,
  );
  return found ?? null;
}

/** Une facture d'un seul billet peut-elle porter ce prix TTC, au centime près ? */
export function isInvoiceablePrice(ttcCents: number, rate: number): boolean {
  return htReaching(ttcCents, rate) !== null;
}

function breakdownOf(
  lines: readonly Pick<InvoiceDocumentLine, "amountCents" | "vatRate">[],
): InvoiceVatBreakdown {
  return invoiceVatBreakdown({
    goods: lines.map(({ amountCents, vatRate }) => ({ htCents: amountCents, vatRate })),
    allowances: [],
    charges: [],
  });
}
