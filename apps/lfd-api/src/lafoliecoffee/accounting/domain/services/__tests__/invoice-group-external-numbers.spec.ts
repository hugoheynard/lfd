import { withCurrentExternalNumbers } from "../invoice-group-under-lock.js";
import {
  invoiceGroupKey,
  type InvoiceableOrder,
  type PayerInvoicePlan,
} from "../monthly-invoicing.js";
import { frozenOrder, mandate } from "./collection-fixtures.js";

/**
 * **La référence du client relue sous le verrou** (§ 5 de la doc
 * `reference-de-commande-du-client.md`) : la valeur relue est celle que la
 * facture fige, et aucun bon ne quitte son groupe pour elle. Les dates ne
 * sont comparées à rien : aucune horloge n'est lue.
 */

const PLACED = new Date("2026-09-15T08:00:00.000Z");

function bon(id: string, externalOrderNumber?: string): InvoiceableOrder {
  return {
    orderId: id,
    orderNumber: `ORD-${id}`,
    companyId: "c_port",
    placedAt: PLACED,
    receivedOn: "2026-09-16",
    billedCompanyId: null,
    frozen: frozenOrder(`ORD-${id}`, PLACED),
    deliveryNoteNumbers: [],
    budgetCommitment: null,
    notPointed: false,
    adjustmentPendingSince: null,
    ...(externalOrderNumber === undefined ? {} : { externalOrderNumber }),
  };
}

const GROUP: PayerInvoicePlan = {
  payerId: "c_port",
  means: "sepa_debit",
  mandate: mandate("c_port"),
  budgetCommitment: null,
  billable: [bon("a", "PO-778"), bon("b"), bon("c", "PO-779")],
  unbillable: [bon("z", "PO-900")],
};

const keyOf = (group: PayerInvoicePlan): string =>
  invoiceGroupKey(group.payerId, group.mandate?.mandateId ?? null, group.budgetCommitment);

describe("withCurrentExternalNumbers — la course § 5", () => {
  const reread = withCurrentExternalNumbers(
    GROUP,
    new Map<string, string | null>([
      ["a", "PO-778-CORRIGÉE"],
      ["b", "PO-NEUVE"],
      ["c", null],
      ["z", "PO-900"],
    ]),
  );

  it("le bon part avec la valeur relue : corrigée, posée ou effacée", () => {
    expect(reread.billable.map((order) => order.externalOrderNumber)).toEqual([
      "PO-778-CORRIGÉE",
      "PO-NEUVE",
      undefined,
    ]);
    expect(reread.billable[2]).not.toHaveProperty("externalOrderNumber");
  });

  it("aucun bon ne sort, et la clé de la facture ne bouge pas", () => {
    expect(reread.billable.map((order) => order.orderId)).toEqual(["a", "b", "c"]);
    expect(reread.unbillable.map((order) => order.orderId)).toEqual(["z"]);
    expect(keyOf(reread)).toBe(keyOf(GROUP));
  });

  it("un bon absent de la relecture garde la sienne", () => {
    const partial = withCurrentExternalNumbers(GROUP, new Map([["b", "PO-NEUVE"]]));

    expect(partial.billable.map((order) => order.externalOrderNumber)).toEqual([
      "PO-778",
      "PO-NEUVE",
      "PO-779",
    ]);
  });
});
