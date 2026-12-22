import { MemoryInvoiceById } from "../../../../../invoicing/channels/__tests__/invoice-reader-doubles.js";
import {
  Invoice,
  issueInput,
} from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { BANK_CARD, SEPA_CREDIT_TRANSFER } from "../../../../../invoicing/channels/body/index.js";
import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import {
  authorsKnownAs,
  FixedStaffAuthorDirectory,
} from "../../../../../staff/directory/domain/__tests__/fixed-staff-author-directory.js";
import { InvoiceNotFoundError } from "../../../domain/errors/invoice-access-errors.js";
import {
  InvoiceAlreadySettledByCardError,
  InvoiceNotPaidByLinkError,
} from "../../../domain/errors/invoice-card-link-errors.js";
import { GetInvoiceCardLinkHandler } from "../../queries/get-invoice-card-link.handler.js";
import { GetInvoiceCardLinkQuery } from "../../queries/get-invoice-card-link.query.js";
import {
  FixedCardSettlements,
  RecordingInvoicePayLinks,
  invoiceCardLinks,
} from "../../services/__tests__/invoice-pay-link-doubles.js";
import { ReopenInvoiceCardLinkCommand } from "../reopen-invoice-card-link.command.js";
import { ReopenInvoiceCardLinkHandler } from "../reopen-invoice-card-link.handler.js";
import { RevokeInvoiceCardLinkCommand } from "../revoke-invoice-card-link.command.js";
import { RevokeInvoiceCardLinkHandler } from "../revoke-invoice-card-link.handler.js";
import { FixedRetentions, PaymentRemainders } from "./invoice-card-link-doubles.js";

/**
 * Le lien d'une facture sur sa fiche staff (`plan-facture-payee-par-lien.md`,
 * § 5.3) : le lire, le révoquer, le rouvrir — comme une demande libre. Les
 * dates ne sont comparées qu'entre elles.
 */
const SETTLED_AT = new Date("2026-10-20T09:30:00.000Z");

function world() {
  const card = Invoice.issue(
    issueInput({ id: "inv_card", paymentMeans: { code: BANK_CARD }, prepayment: null }),
  );
  const transfer = Invoice.issue(
    issueInput({ id: "inv_transfer", paymentMeans: { code: SEPA_CREDIT_TRANSFER } }),
  );
  const invoices = new MemoryInvoiceById([card, transfer]);
  const links = new RecordingInvoicePayLinks();
  const settlements = new FixedCardSettlements();
  const retentions = new FixedRetentions();
  const remainders = new PaymentRemainders();
  const uow = new DirectUnitOfWork();
  const authors = new FixedStaffAuthorDirectory(
    authorsKnownAs({ firstName: "Camille", lastName: "Compta" }, "staff_compta"),
  );
  return {
    card,
    links,
    settlements,
    retentions,
    remainders,
    read: (id = "inv_card") =>
      new GetInvoiceCardLinkHandler(
        invoices,
        invoiceCardLinks(settlements, links),
        retentions,
        remainders,
      ).execute(new GetInvoiceCardLinkQuery(id)),
    revoke: (id = "inv_card") =>
      new RevokeInvoiceCardLinkHandler(invoices, links, uow).execute(
        new RevokeInvoiceCardLinkCommand(id, "adresse envoyée au mauvais contact", "staff_compta"),
      ),
    reopen: (id = "inv_card") =>
      new ReopenInvoiceCardLinkHandler(invoices, settlements, links, authors, uow).execute(
        new ReopenInvoiceCardLinkCommand(id, "staff_compta"),
      ),
  };
}

describe("le lien d'une facture sur sa fiche", () => {
  it("rouvert, il est au nom du staff, et se lit sur la fiche", async () => {
    const w = world();

    await w.reopen();

    expect(w.links.opened[0]?.request).toEqual({
      origin: "lafoliecoffee",
      payerLabel: w.card.toState().buyer.name,
      by: "staff_compta",
      byLabel: "Camille Compta",
    });
    const view = await w.read();
    expect(view).toEqual({
      cardToPay: true,
      settledOn: null,
      url: w.links.live.get("invoice:inv_card"),
      overpaidCents: 0,
    });
  });

  it("révoqué, la fiche ne sert plus d'adresse ; rouvert, un lien neuf", async () => {
    const w = world();
    await w.reopen();

    await w.revoke();
    expect((await w.read()).url).toBeNull();

    await w.reopen();
    expect((await w.read()).url).not.toBeNull();
  });

  it("une facture réglée par son lien ne se rouvre pas", async () => {
    const w = world();
    w.settlements.settled.set("inv_card", {
      invoiceId: "inv_card",
      cardPaymentId: "cp_1",
      amountCents: 10_000,
      refundedCents: 0,
      settledAt: SETTLED_AT,
    });

    await expect(w.reopen()).rejects.toThrow(InvoiceAlreadySettledByCardError);
    expect(w.links.opened).toEqual([]);
  });

  it("réglée avec un trop-perçu : la fiche le chiffre", async () => {
    const w = world();
    w.settlements.settled.set("inv_card", {
      invoiceId: "inv_card",
      cardPaymentId: "cp_1",
      amountCents: 10_000,
      refundedCents: 0,
      settledAt: SETTLED_AT,
    });
    w.retentions.byInvoice.set("inv_card", {
      invoiceId: "inv_card",
      number: w.card.number,
      cardPaymentId: "cp_1",
      keptCents: 9_000,
    });
    w.remainders.remainders.set("cp_1", 10_000);

    expect(await w.read()).toEqual({
      cardToPay: true,
      settledOn: "2026-10-20",
      url: null,
      overpaidCents: 1_000,
    });
  });

  it("une facture d'un autre moyen : rien à lire, et les gestes sont refusés", async () => {
    const w = world();

    expect((await w.read("inv_transfer")).cardToPay).toBe(false);
    await expect(w.reopen("inv_transfer")).rejects.toThrow(InvoiceNotPaidByLinkError);
    await expect(w.revoke("inv_transfer")).rejects.toThrow(InvoiceNotPaidByLinkError);
  });

  it("une pièce inconnue : 404", async () => {
    await expect(world().read("inv_x")).rejects.toThrow(InvoiceNotFoundError);
  });
});
