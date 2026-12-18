import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { inMemoryIntents } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { Invoice, issueInput } from "../../../../channels/__tests__/invoicing-fixtures.js";
import { BANK_CARD, InvoiceNumber } from "../../../../channels/body/index.js";
import { AcquittedInvoiceUnpaidDeclarationError } from "../../../domain/errors/invoice-payment-declaration-errors.js";
import {
  InvoicePaymentDeclarationLog,
  type InvoicePaymentDeclaration,
} from "../../../domain/ports/invoice-payment-declarations.js";
import { MemoryInvoiceReader } from "../../../domain/ports/__tests__/memory-invoice-reader.js";
import { DeclareInvoicePaymentCommand } from "../declare-invoice-payment.command.js";
import { DeclareInvoicePaymentHandler } from "../declare-invoice-payment.handler.js";

class MemoryDeclarations extends InvoicePaymentDeclarationLog {
  readonly rows: InvoicePaymentDeclaration[] = [];
  record(declaration: InvoicePaymentDeclaration): Promise<void> {
    this.rows.push(declaration);
    return Promise.resolve();
  }
}

/** Un instant seulement recopié dans le geste, jamais comparé à l'horloge réelle. */
const NOW = new Date("2026-10-20T10:00:00.000Z");
const TTC = Invoice.issue(issueInput()).toState().vat.totalCents;

function cardInvoice(id: string, rank: number, prepaidCents: number): Invoice {
  const input = issueInput({ id, number: InvoiceNumber.compose("LFD", 2026, rank) });
  return Invoice.issue({
    ...input,
    paymentMeans: { code: BANK_CARD },
    prepayment: { amountCents: prepaidCents, paidOn: input.issuedOn, roundingCents: 0 },
  });
}

const ACQUITTED = cardInvoice("inv_card", 1, TTC);
const PARTLY_PREPAID = cardInvoice("inv_free", 2, TTC - 1);

function declare(log: MemoryDeclarations): DeclareInvoicePaymentHandler {
  return new DeclareInvoicePaymentHandler(
    new MemoryInvoiceReader([ACQUITTED, PARTLY_PREPAID]),
    log,
    new DirectUnitOfWork(),
    inMemoryIntents(),
    new FixedClock(NOW),
    new FixedIdGenerator(),
  );
}

describe("DeclareInvoicePaymentHandler — la facture acquittée", () => {
  it("refuse « impayée » sur une facture payée par carte à la commande, sans rien inscrire", async () => {
    const log = new MemoryDeclarations();
    const refusal = declare(log).execute(
      new DeclareInvoicePaymentCommand("inv_card", "unpaid", "s_1", "k1"),
    );

    await expect(refusal).rejects.toBeInstanceOf(AcquittedInvoiceUnpaidDeclarationError);
    await expect(refusal).rejects.toMatchObject({
      code: "invoicing.invoice.acquitted_cannot_be_unpaid",
    });
    expect(log.rows).toHaveLength(0);
  });

  it("accepte « payée » sur la même facture", async () => {
    const log = new MemoryDeclarations();
    await declare(log).execute(new DeclareInvoicePaymentCommand("inv_card", "paid", "s_1", "k1"));

    expect(log.rows.map((row) => [row.invoiceId, row.state])).toEqual([["inv_card", "paid"]]);
  });

  it("accepte « impayée » sur une facture carte qui n'est pas prépayée en entier", async () => {
    const log = new MemoryDeclarations();
    await declare(log).execute(new DeclareInvoicePaymentCommand("inv_free", "unpaid", "s_1", "k1"));

    expect(log.rows.map((row) => [row.invoiceId, row.state])).toEqual([["inv_free", "unpaid"]]);
  });
});
