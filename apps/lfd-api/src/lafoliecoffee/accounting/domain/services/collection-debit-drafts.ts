import type { SepaScheme } from "../value-objects/sepa-scheme.js";
import type {
  AssemblyInput,
  DebitDraft,
  DebitGroup,
  ManualInvoicesShare,
} from "./collection-assembly.js";
import { frozenOf } from "./collectable-order-frozen.js";
import { simulateInvoiceDossier } from "./invoice-dossier.js";
import { SEQUENCE_ORDER, sequenceTypeOf } from "./pain008-document.js";

/**
 * **Les lignes à venir d'un assemblage** — sorties de `collection-assembly.ts`
 * pour qu'il reste lisible : par schéma, dans l'ordre des rangs ; le montant
 * d'une ligne de factures est Σ de leurs TTC (E4), celui d'une ligne d'arrêté
 * le TTC de la facture calculée UNE fois sur ses bons (F2).
 */

export function debitsByScheme(
  groups: readonly DebitGroup[],
  input: AssemblyInput,
): ReadonlyMap<SepaScheme, readonly DebitDraft[]> {
  const drafts = groups.map((group) => draftOf(group, input));
  const result = new Map<SepaScheme, readonly DebitDraft[]>();
  for (const scheme of ["CORE", "B2B"] as const) {
    const ofScheme = drafts.filter((draft) => draft.mandate.scheme === scheme);
    if (ofScheme.length > 0) {
      result.set(scheme, inRankOrder(ofScheme));
    }
  }
  return result;
}

function draftOf(group: DebitGroup, input: AssemblyInput): DebitDraft {
  const orders = [...group.orders].sort((left, right) =>
    left.orderNumber.localeCompare(right.orderNumber),
  );
  const ordersTotalCents = orders.reduce((sum, order) => sum + order.totalCents, 0);
  const common = {
    payerId: group.payerId,
    debtorName: nameOf(group.payerId, input.companyNames),
    mandate: group.mandate,
    orders,
    priorOrderCount: priorOrderCount(orders, input.payerPeriodStartsAt(group.payerId)),
  };
  if (group.invoices !== null) {
    const invoices = [...group.invoices].sort((left, right) =>
      left.number.localeCompare(right.number),
    );
    return {
      ...common,
      settles: { kind: "invoices", invoices },
      amountCents: invoices.reduce((sum, invoice) => sum + invoice.totalCents, 0),
      ordersTotalCents,
      manualInvoices: manualShareOf(invoices),
    };
  }
  const dossier = simulateInvoiceDossier(orders.map(frozenOf));
  return {
    ...common,
    settles: { kind: "statement", invoice: dossier.invoice },
    amountCents: dossier.invoice.totalCents,
    ordersTotalCents: dossier.ordersTotalCents,
    manualInvoices: { count: 0, totalCents: 0 },
  };
}

/** Une facture sans bon est une facture libre. */
function manualShareOf(
  invoices: readonly { readonly orderIds: readonly string[]; readonly totalCents: number }[],
): ManualInvoicesShare {
  const manual = invoices.filter((invoice) => invoice.orderIds.length === 0);
  return {
    count: manual.length,
    totalCents: manual.reduce((sum, invoice) => sum + invoice.totalCents, 0),
  };
}

/** L'écart d'une ligne : ce qui est prélevé, moins ses bons et ses factures libres. */
export function gapCentsOf(
  debit: Pick<DebitDraft, "amountCents" | "ordersTotalCents" | "manualInvoices">,
): number {
  return debit.amountCents - debit.ordersTotalCents - debit.manualInvoices.totalCents;
}

/** Les bons d'avant la période du payeur : repris d'un cycle antérieur. */
function priorOrderCount(orders: readonly { readonly placedAt: Date }[], startsAt: Date): number {
  return orders.filter((order) => order.placedAt < startsAt).length;
}

/** RCUR puis OOFF (l'ordre des blocs du fichier), puis par nom, puis par id. */
function inRankOrder(drafts: readonly DebitDraft[]): readonly DebitDraft[] {
  const byName = [...drafts].sort(
    (left, right) =>
      left.debtorName.localeCompare(right.debtorName, "fr") ||
      left.payerId.localeCompare(right.payerId),
  );
  return SEQUENCE_ORDER.flatMap((sequence) =>
    byName.filter((draft) => sequenceTypeOf(draft.mandate.paymentType) === sequence),
  );
}

/** Le nom du payeur ; son id si l'annuaire ne le connaît pas — jamais un nom inventé. */
export function nameOf(companyId: string, names: ReadonlyMap<string, string>): string {
  return names.get(companyId) ?? companyId;
}
