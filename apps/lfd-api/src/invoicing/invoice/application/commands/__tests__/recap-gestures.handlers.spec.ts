import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { inMemoryIntents } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { Invoice } from "../../../../channels/__tests__/invoicing-fixtures.js";
import { issueInput } from "../../../../channels/__tests__/invoicing-fixtures.js";
import { NoUnpaidDeclarationToWithdrawError } from "../../../domain/errors/invoice-payment-declaration-errors.js";
import { InvoiceNotFoundError } from "../../../../channels/body/index.js";
import {
  InvoiceDownloadLog,
  type InvoiceDownload,
} from "../../../domain/ports/invoice-download-log.js";
import { MemoryDeclarations } from "../../../domain/ports/__tests__/memory-payment-declarations.js";
import { MemoryInvoiceReader } from "../../../domain/ports/__tests__/memory-invoice-reader.js";
import { DeclareInvoicePaymentCommand } from "../declare-invoice-payment.command.js";
import { DeclareInvoicePaymentHandler } from "../declare-invoice-payment.handler.js";
import { RecordInvoiceDownloadCommand } from "../record-invoice-download.command.js";
import { RecordInvoiceDownloadHandler } from "../record-invoice-download.handler.js";

class MemoryDownloads extends InvoiceDownloadLog {
  readonly rows: InvoiceDownload[] = [];
  record(downloads: readonly InvoiceDownload[]): Promise<void> {
    this.rows.push(...downloads);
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
    log.reader(),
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

  it("garde le motif d'un impayé, et aucun motif ailleurs", async () => {
    const log = new MemoryDeclarations();
    const handler = declare(log);
    await handler.execute(
      new DeclareInvoicePaymentCommand("inv_1", "unpaid", "s_1", "k1", "delivery_dispute"),
    );
    await handler.execute(new DeclareInvoicePaymentCommand("inv_1", "withdrawn", "s_2", "k2"));

    expect(log.rows.map((row) => [row.state, row.reason, row.staffId])).toEqual([
      ["unpaid", "delivery_dispute", "s_1"],
      ["withdrawn", null, "s_2"],
    ]);
  });

  it("la même clé avec un autre motif est refusée, pas prise pour un rejeu", async () => {
    const log = new MemoryDeclarations();
    const handler = declare(log);
    await handler.execute(
      new DeclareInvoicePaymentCommand("inv_1", "unpaid", "s_1", "k1", "bank_rejection"),
    );
    await expect(
      handler.execute(new DeclareInvoicePaymentCommand("inv_1", "unpaid", "s_1", "k1", "other")),
    ).rejects.toMatchObject({ code: "intent.key_reused" });
    expect(log.rows).toHaveLength(1);
  });

  it("refuse de retirer sans impayé déclaré, et de retirer deux fois", async () => {
    const log = new MemoryDeclarations();
    const handler = declare(log);
    const withdraw = (key: string) =>
      handler.execute(new DeclareInvoicePaymentCommand("inv_1", "withdrawn", "s_1", key));

    await expect(withdraw("k1")).rejects.toBeInstanceOf(NoUnpaidDeclarationToWithdrawError);
    await handler.execute(new DeclareInvoicePaymentCommand("inv_1", "unpaid", "s_1", "k2"));
    await withdraw("k3");
    await expect(withdraw("k4")).rejects.toBeInstanceOf(NoUnpaidDeclarationToWithdrawError);
    expect(log.rows.map((row) => row.state)).toEqual(["unpaid", "withdrawn"]);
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
