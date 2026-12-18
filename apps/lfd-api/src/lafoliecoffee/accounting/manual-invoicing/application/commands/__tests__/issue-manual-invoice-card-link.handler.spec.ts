import { BUYER } from "../../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { BTOB_SALES_ACTIVITY_ID } from "../../../domain/entities/accounting-activity.js";
import type { IssueManualInvoicePayload } from "@lfd/backoffice-contracts";
import type { CollectionMeans } from "../../../../domain/value-objects/collection-means.js";
import { IssueManualInvoiceCommand } from "../issue-manual-invoice.command.js";
import { ENTITY, TODAY, manualWorld } from "./manual-invoice-doubles.js";

/**
 * La facture libre « au compte » d'un payeur à la carte par lien
 * (`plan-facture-payee-par-lien.md`, § 5.2) : elle fige le 48 sans déjà payé,
 * à l'échéance du virement, et son lien s'ouvre dans la transaction.
 */

const LINE = {
  label: "Coffret",
  quantityThousandths: 2_000,
  unitPriceMillicents: 2_000_000,
  vatRate: 5.5,
};

function onAccount(): IssueManualInvoicePayload {
  return {
    legalEntityId: ENTITY,
    activityId: BTOB_SALES_ACTIVITY_ID,
    buyer: { kind: "company", companyId: BUYER.companyId },
    deliveredOn: TODAY,
    payment: { choice: "on_account" },
    entries: [{ kind: "line", line: LINE }],
  };
}

function command(
  payload: IssueManualInvoicePayload,
  key = "key_card_1",
): IssueManualInvoiceCommand {
  return new IssueManualInvoiceCommand(payload, "staff_1", key);
}

function meansEntry(means: CollectionMeans) {
  return {
    id: "means_1",
    means,
    reason: "à sa demande",
    effectiveFrom: new Date(0),
    cancelledAt: null,
    createdAt: new Date(0),
    createdByStaffId: "staff_1",
    cancelledByStaffId: null,
  };
}

describe("IssueManualInvoiceHandler — au compte, carte par lien", () => {
  it("fige le 48 sans déjà payé, à l'échéance du virement", async () => {
    const w = manualWorld();
    w.means.entries = [meansEntry("card_link")];

    await w.handler.execute(command(onAccount()));

    expect(w.invoices.inserted[0]?.toState()).toMatchObject({
      paymentMeans: { code: "48" },
      prepayment: null,
      dueOn: "2026-12-26",
    });
  });

  it("ouvre le lien de la facture, au nom de l'acheteur, par le système", async () => {
    const w = manualWorld();
    w.means.entries = [meansEntry("card_link")];

    await w.handler.execute(command(onAccount()));

    const invoice = w.invoices.inserted[0]?.toState();
    expect(w.payLinks.opened).toEqual([
      {
        subject: { type: "invoice", id: invoice?.id },
        request: {
          origin: "lafoliecoffee",
          payerLabel: invoice?.buyer.name,
          by: "system",
          byLabel: null,
        },
      },
    ]);
  });

  it("n'ouvre aucun lien pour une facture au virement", async () => {
    const w = manualWorld();
    w.means.entries = [meansEntry("bank_transfer")];

    await w.handler.execute(command(onAccount()));

    expect(w.payLinks.opened).toEqual([]);
  });

  it("rejouée sous la même intention, n'ouvre pas de second lien", async () => {
    const w = manualWorld();
    w.means.entries = [meansEntry("card_link")];

    await w.handler.execute(command(onAccount()));
    await w.handler.execute(command(onAccount()));

    expect(w.invoices.inserted).toHaveLength(1);
    expect(w.payLinks.opened).toHaveLength(1);
  });
});
