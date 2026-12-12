import { BUYER } from "../../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { InvalidCreditNoteError } from "../../../../../../invoicing/channels/body/index.js";
import { BTOB_SALES_ACTIVITY_ID } from "../../../domain/entities/accounting-activity.js";
import {
  ManualCreditAmountNotPositiveError,
  ManualCreditExceedsRemainingError,
  ManualInvoiceToCreditNotFoundError,
  OfferedManualInvoiceCreditError,
} from "../../../domain/errors/manual-credit-note-errors.js";
import type { CreditManualInvoicePayload } from "../../credit-manual-invoice.payload.js";
import type { IssueManualInvoicePayload } from "../../issue-manual-invoice.payload.js";
import { CreditManualInvoiceCommand } from "../credit-manual-invoice.command.js";
import { IssueManualInvoiceCommand } from "../issue-manual-invoice.command.js";
import { ENTITY, EVENTS_ACTIVITY, NOW, TODAY, manualWorld } from "./manual-invoice-doubles.js";

/**
 * **L'avoir d'une facture libre** (`plan-facture-libre.md`, § 2.6 bis) :
 * l'émission réelle du bloc sur des mémoires. Les dates ne sont comparées
 * qu'entre elles : l'horloge est figée.
 */

const LINE = {
  label: "Coffret",
  quantityThousandths: 2_000,
  unitPriceMillicents: 2_000_000,
  vatRate: 20,
};

function invoicePayload(
  overrides: Partial<IssueManualInvoicePayload> = {},
): IssueManualInvoicePayload {
  return {
    legalEntityId: ENTITY,
    activityId: EVENTS_ACTIVITY,
    buyer: { kind: "company", companyId: BUYER.companyId },
    deliveredOn: TODAY,
    payment: { choice: "transfer" },
    entries: [{ kind: "line", line: LINE }],
    ...overrides,
  };
}

let intent = 0;
function key(): string {
  intent += 1;
  return `intent_credit_${String(intent)}`;
}

async function issued(w: ReturnType<typeof manualWorld>, payload = invoicePayload()) {
  return w.handler.execute(new IssueManualInvoiceCommand(payload, "staff_1", key()));
}

function credit(
  invoiceId: string,
  payload: CreditManualInvoicePayload,
  intentKey = key(),
): CreditManualInvoiceCommand {
  return new CreditManualInvoiceCommand(invoiceId, payload, "staff_1", intentKey);
}

describe("CreditManualInvoiceHandler", () => {
  it("émet un avoir partiel sous l'activité de sa facture, et pose ses faits", async () => {
    const w = manualWorld();
    const invoiceId = await issued(w);

    const id = await w.credit.execute(credit(invoiceId, { amountCents: 1_200, reason: "Casse" }));

    const note = w.invoices.inserted.find((piece) => piece.id === id)?.toState();
    expect(note).toMatchObject({ type: "381", correctedInvoiceId: invoiceId, issuedOn: TODAY });
    expect(note?.vat.totalCents).toBe(1_200);
    expect(w.recorder.recorded).toContainEqual({
      invoiceId: id,
      activityId: EVENTS_ACTIVITY,
      recordedAt: NOW,
    });
    expect(w.events.factTypes()).toEqual([
      "invoice.issued",
      "invoice.manually_issued",
      "invoice.credit_note_issued",
      "invoice.manual_credit_note_issued",
    ]);
    expect(w.events.traced.at(-1)?.journalFact().payload).toMatchObject({
      scope: "partial",
      reason: "Casse",
      totalCents: 1_200,
      invoice: { id: invoiceId },
    });
  });

  it("l'avoir total après un partiel solde la facture", async () => {
    const w = manualWorld();
    const invoiceId = await issued(w);
    const total = w.invoices.inserted[0]?.totalTtcCents ?? 0;
    await w.credit.execute(credit(invoiceId, { amountCents: 1_000, reason: "Casse" }));

    const id = await w.credit.execute(credit(invoiceId, { total: true, reason: "Annulation" }));

    expect(w.invoices.inserted.find((piece) => piece.id === id)?.totalTtcCents).toBe(total - 1_000);
  });

  it("refuse au-delà du reste, en disant le reste", async () => {
    const w = manualWorld();
    const invoiceId = await issued(w);
    await w.credit.execute(credit(invoiceId, { total: true, reason: "Annulation" }));

    await expect(
      w.credit.execute(credit(invoiceId, { amountCents: 1, reason: "Encore" })),
    ).rejects.toBeInstanceOf(ManualCreditExceedsRemainingError);
  });

  it("refuse une facture offerte", async () => {
    const w = manualWorld();
    const invoiceId = await issued(
      w,
      invoicePayload({ activityId: BTOB_SALES_ACTIVITY_ID, payment: { choice: "offered" } }),
    );

    await expect(
      w.credit.execute(credit(invoiceId, { total: true, reason: "Annulation" })),
    ).rejects.toBeInstanceOf(OfferedManualInvoiceCreditError);
  });

  it("refuse un montant nul", async () => {
    const w = manualWorld();
    const invoiceId = await issued(w);

    await expect(
      w.credit.execute(credit(invoiceId, { amountCents: 0, reason: "Rien" })),
    ).rejects.toBeInstanceOf(ManualCreditAmountNotPositiveError);
  });

  it("refuse un avoir sans motif", async () => {
    const w = manualWorld();
    const invoiceId = await issued(w);

    await expect(
      w.credit.execute(credit(invoiceId, { amountCents: 100, reason: "  " })),
    ).rejects.toBeInstanceOf(InvalidCreditNoteError);
  });

  it("refuse une pièce qui n'est pas une facture libre, et l'avoir d'un avoir", async () => {
    const w = manualWorld();
    const invoiceId = await issued(w);
    const noteId = await w.credit.execute(credit(invoiceId, { amountCents: 100, reason: "Casse" }));

    await expect(
      w.credit.execute(credit("inconnue", { total: true, reason: "Annulation" })),
    ).rejects.toBeInstanceOf(ManualInvoiceToCreditNotFoundError);
    await expect(
      w.credit.execute(credit(noteId, { total: true, reason: "Annulation" })),
    ).rejects.toBeInstanceOf(ManualInvoiceToCreditNotFoundError);
  });

  it("rejouée avec la même intention, rend le même avoir sans en émettre un second", async () => {
    const w = manualWorld();
    const invoiceId = await issued(w);
    const same = key();

    const first = await w.credit.execute(
      credit(invoiceId, { amountCents: 500, reason: "Casse" }, same),
    );
    const again = await w.credit.execute(
      credit(invoiceId, { amountCents: 500, reason: "Casse" }, same),
    );

    expect(again).toBe(first);
    expect(w.invoices.inserted.filter((piece) => piece.isCreditNote)).toHaveLength(1);
  });
});
