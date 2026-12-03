import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { inMemoryIntents } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { Invoice } from "../../../../../invoicing/invoice/domain/entities/invoice.js";
import { issueInput } from "../../../../../invoicing/invoice/domain/entities/__tests__/invoice-fixtures.js";
import { InvoiceNotFoundError } from "../../../../../invoicing/invoice/domain/errors/invoice-not-found.error.js";
import {
  InvoiceDownloadLog,
  type InvoiceDownload,
} from "../../../../../invoicing/invoice/domain/ports/invoice-download-log.js";
import {
  InvoicePaymentDeclarationLog,
  type InvoicePaymentDeclaration,
} from "../../../../../invoicing/invoice/domain/ports/invoice-payment-declarations.js";
import { MemoryInvoiceReader } from "../../services/__tests__/issued-invoice-doubles.js";
import { DeclareInvoicePaymentCommand } from "../../../../../invoicing/invoice/application/commands/declare-invoice-payment.command.js";
import { DeclareInvoicePaymentHandler } from "../../../../../invoicing/invoice/application/commands/declare-invoice-payment.handler.js";
import { RecordInvoiceDownloadCommand } from "../../../../../invoicing/invoice/application/commands/record-invoice-download.command.js";
import { RecordInvoiceDownloadHandler } from "../../../../../invoicing/invoice/application/commands/record-invoice-download.handler.js";

class MemoryDownloads extends InvoiceDownloadLog {
  readonly rows: InvoiceDownload[] = [];
  record(downloads: readonly InvoiceDownload[]): Promise<void> {
    this.rows.push(...downloads);
    return Promise.resolve();
  }
}

class MemoryDeclarations extends InvoicePaymentDeclarationLog {
  readonly rows: InvoicePaymentDeclaration[] = [];
  record(declaration: InvoicePaymentDeclaration): Promise<void> {
    this.rows.push(declaration);
    return Promise.resolve();
  }
}

const NOW = new Date("2026-10-20T10:00:00.000Z");
const INVOICE = Invoice.issue(issueInput());

function declare(log: MemoryDeclarations, invoices = [INVOICE]): DeclareInvoicePaymentHandler {
  return new DeclareInvoicePaymentHandler(
    new MemoryInvoiceReader(invoices),
    log,
    new DirectUnitOfWork(),
    inMemoryIntents(),
    new FixedClock(NOW),
    new FixedIdGenerator(),
  );
}

describe("DeclareInvoicePaymentHandler", () => {
  it("inscrit un geste par déclaration, jamais un état réécrit", async () => {
    const log = new MemoryDeclarations();
    const handler = declare(log);
    await handler.execute(new DeclareInvoicePaymentCommand("inv_1", "unpaid", "s_1", "k1"));
    await handler.execute(new DeclareInvoicePaymentCommand("inv_1", "paid", "s_1", "k2"));

    expect(log.rows.map((row) => [row.state, row.staffId, row.at])).toEqual([
      ["unpaid", "s_1", NOW],
      ["paid", "s_1", NOW],
    ]);
  });

  it("un double clic de même clé n'inscrit qu'un geste", async () => {
    const log = new MemoryDeclarations();
    const handler = declare(log);
    await handler.execute(new DeclareInvoicePaymentCommand("inv_1", "unpaid", "s_1", "k1"));
    await handler.execute(new DeclareInvoicePaymentCommand("inv_1", "unpaid", "s_1", "k1"));

    expect(log.rows).toHaveLength(1);
  });

  it("refuse une pièce inconnue sans rien inscrire", async () => {
    const log = new MemoryDeclarations();
    await expect(
      declare(log).execute(new DeclareInvoicePaymentCommand("inv_x", "unpaid", "s_1", "k1")),
    ).rejects.toBeInstanceOf(InvoiceNotFoundError);
    expect(log.rows).toHaveLength(0);
  });
});

describe("RecordInvoiceDownloadHandler", () => {
  function record(log: MemoryDownloads): RecordInvoiceDownloadHandler {
    return new RecordInvoiceDownloadHandler(
      new MemoryInvoiceReader([INVOICE]),
      log,
      new DirectUnitOfWork(),
      inMemoryIntents(),
      new FixedClock(NOW),
      new FixedIdGenerator(),
    );
  }

  it("une ligne par pièce d'un zip, doublons ôtés", async () => {
    const log = new MemoryDownloads();
    await record(log).execute(new RecordInvoiceDownloadCommand(["inv_1", "inv_1"], "s_1", "k1"));

    expect(log.rows.map((row) => [row.invoiceId, row.staffId, row.at])).toEqual([
      ["inv_1", "s_1", NOW],
    ]);
  });

  it("une pièce inconnue refuse tout le lot", async () => {
    const log = new MemoryDownloads();
    await expect(
      record(log).execute(new RecordInvoiceDownloadCommand(["inv_1", "inv_x"], "s_1", "k1")),
    ).rejects.toBeInstanceOf(InvoiceNotFoundError);
    expect(log.rows).toHaveLength(0);
  });
});
