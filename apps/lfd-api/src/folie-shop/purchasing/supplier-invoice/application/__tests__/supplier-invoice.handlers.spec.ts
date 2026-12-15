import { SupplierNotFoundError } from "../../../supplier/domain/errors/supplier-errors.js";
import { invoiceItem } from "../../domain/entities/__tests__/invoice-fixtures.js";
import {
  InvoicedItemNotFoundError,
  InvoiceGapsPendingError,
  InvoiceNumberTakenError,
  SupplierInvoiceClosedError,
  SupplierInvoiceNotFoundError,
} from "../../domain/errors/supplier-invoice-errors.js";
import type { InvoiceGapKind } from "../../domain/services/invoice-gaps.js";
import {
  AcceptSupplierInvoiceGapCommand,
  AcceptSupplierInvoiceGapHandler,
} from "../accept-supplier-invoice-gap.js";
import {
  CancelSupplierInvoiceCommand,
  CancelSupplierInvoiceHandler,
} from "../cancel-supplier-invoice.js";
import {
  ChangeSupplierInvoiceDetailsCommand,
  ChangeSupplierInvoiceDetailsHandler,
} from "../change-supplier-invoice-details.js";
import {
  DraftSupplierInvoiceCommand,
  DraftSupplierInvoiceHandler,
} from "../draft-supplier-invoice.js";
import { GetSupplierInvoiceHandler, GetSupplierInvoiceQuery } from "../get-supplier-invoice.js";
import {
  RemoveSupplierInvoiceLineCommand,
  RemoveSupplierInvoiceLineHandler,
} from "../remove-supplier-invoice-line.js";
import {
  SetSupplierInvoiceLineCommand,
  SetSupplierInvoiceLineHandler,
} from "../set-supplier-invoice-line.js";
import {
  ValidateSupplierInvoiceCommand,
  ValidateSupplierInvoiceHandler,
} from "../validate-supplier-invoice.js";
import { invoiceWorld, type InvoiceWorld } from "./supplier-invoice-doubles.js";

/** Le jour de l'horloge des doubles. */
const TODAY = "1970-01-01";
let keys = 0;

const draft = (w: InvoiceWorld, number = "NB-001", key = `k-${String((keys += 1))}`) =>
  new DraftSupplierInvoiceHandler(
    w.invoices,
    w.suppliers,
    w.numbers,
    w.journal,
    w.uow,
    w.ids,
    w.clock,
    w.intents,
  ).execute(
    new DraftSupplierInvoiceCommand(
      { supplierId: "sup-1", number, issuedOn: TODAY, currencyCode: "USD" },
      "staff-1",
      key,
    ),
  );
const setLine = (w: InvoiceWorld, id: string, pieces: number, price: number, item = "i1") =>
  new SetSupplierInvoiceLineHandler(w.invoices, w.items, w.journal, w.uow).execute(
    new SetSupplierInvoiceLineCommand(id, item, pieces, price),
  );
const accept = (w: InvoiceWorld, id: string, kind: InvoiceGapKind, pieces: number) =>
  new AcceptSupplierInvoiceGapHandler(
    w.invoices,
    w.items,
    w.figures,
    w.journal,
    w.uow,
    w.clock,
  ).execute(new AcceptSupplierInvoiceGapCommand(id, "i1", { kind, pieces, reason: "hausse 0,40" }));
const validate = (w: InvoiceWorld, id: string) =>
  new ValidateSupplierInvoiceHandler(
    w.invoices,
    w.hold,
    w.figures,
    w.desk,
    w.supplierReader,
    w.journal,
    w.uow,
    w.clock,
  ).execute(new ValidateSupplierInvoiceCommand(id));
const read = (w: InvoiceWorld, id: string) =>
  new GetSupplierInvoiceHandler(w.reader, w.items, w.figures).execute(
    new GetSupplierInvoiceQuery(id),
  );

/** Dix pièces commandées à 4,50 $, toutes reçues. */
function world(): InvoiceWorld {
  const w = invoiceWorld();
  w.items.rows.set("i1", invoiceItem());
  w.received.byItem.set("i1", [{ receiptId: "r1", pieces: 10 }]);
  return w;
}

describe("les factures fournisseur — la saisie", () => {
  it("une intention n'en ouvre qu'une ; le journal cite le fournisseur", async () => {
    const w = world();
    const id = await draft(w, "NB-001", "same");
    expect(await draft(w, "NB-001", "same")).toBe(id);
    expect(w.invoices.rows.size).toBe(1);
    expect(w.journal.facts).toMatchObject([
      {
        type: "folie_shop_supplier_invoice.drafted",
        payload: { subjectLabel: "NB-001", supplierId: "sup-1", currencyCode: "USD" },
      },
    ]);
  });

  it("un numéro ne sert qu'une fois par fournisseur, sans égard à la casse ; annulée, elle le rend", async () => {
    const w = world();
    const first = await draft(w);
    await expect(draft(w, "nb-001")).rejects.toBeInstanceOf(InvoiceNumberTakenError);
    await new CancelSupplierInvoiceHandler(w.invoices, w.journal, w.uow, w.clock).execute(
      new CancelSupplierInvoiceCommand(first),
    );
    const second = await draft(w, "nb-001");
    await draft(w, "NB-002");
    const rename = new ChangeSupplierInvoiceDetailsHandler(
      w.invoices,
      w.numbers,
      w.journal,
      w.uow,
      w.clock,
    );
    await rename.execute(new ChangeSupplierInvoiceDetailsCommand(second, "NB-001", TODAY));
    await expect(
      rename.execute(new ChangeSupplierInvoiceDetailsCommand(second, "NB-002", TODAY)),
    ).rejects.toBeInstanceOf(InvoiceNumberTakenError);
    expect(w.invoices.rows.get(second)?.number).toBe("NB-001");
  });

  it("rend 404 pour un fournisseur, une facture ou un article inconnus", async () => {
    const w = world();
    w.suppliers.rows.clear();
    await expect(draft(w)).rejects.toBeInstanceOf(SupplierNotFoundError);
    await expect(read(w, "x")).rejects.toBeInstanceOf(SupplierInvoiceNotFoundError);
    const other = world();
    const id = await draft(other);
    await expect(setLine(other, id, 1, 1, "i9")).rejects.toBeInstanceOf(InvoicedItemNotFoundError);
  });

  it("une ligne se pose et se retire ; renvoyée, elle n'écrit rien, et le journal tait le prix", async () => {
    const w = world();
    const id = await draft(w);
    await setLine(w, id, 10, 777);
    await setLine(w, id, 10, 777);
    await new RemoveSupplierInvoiceLineHandler(w.invoices, w.items, w.journal, w.uow).execute(
      new RemoveSupplierInvoiceLineCommand(id, "i1"),
    );
    expect(w.journal.types().slice(1)).toEqual([
      "folie_shop_supplier_invoice.line_set",
      "folie_shop_supplier_invoice.line_removed",
    ]);
    expect(JSON.stringify(w.journal.facts)).not.toContain("777");
    expect(w.invoices.rows.get(id)?.lines).toEqual([]);
  });
});

describe("les factures fournisseur — la validation", () => {
  it("lit le reçu et le déjà facturé APRÈS le verrou des commandes, puis écrit au stock", async () => {
    const w = world();
    const id = await draft(w);
    await setLine(w, id, 10, 490);
    await accept(w, id, "price", 10);
    w.calls.length = 0;
    await validate(w, id);
    expect(w.calls).toEqual([
      "invoice.load",
      "orders.hold",
      "received.read",
      "validated.read",
      "stock.priceGaps",
      "invoice.save",
    ]);
    expect(w.desk.priceGaps).toEqual([
      [
        id,
        [{ receiptId: "r1", orderItemId: "i1", pieces: 10, unitGapMinor: 40, currencyExponent: 2 }],
      ],
    ]);
    expect(w.journal.facts.at(-1)).toMatchObject({
      type: "folie_shop_supplier_invoice.validated",
      payload: { supplierId: "sup-1", pieces: 10 },
    });
    expect(JSON.stringify(w.journal.facts)).not.toMatch(/hausse|490|0,40/);
    await expect(validate(w, id)).rejects.toBeInstanceOf(SupplierInvoiceClosedError);
    expect(w.desk.priceGaps).toHaveLength(1);
  });

  it("sans écart de prix, le stock n'est pas appelé", async () => {
    const w = world();
    const id = await draft(w);
    await setLine(w, id, 10, 450);
    await validate(w, id);
    expect(w.desk.priceGaps).toEqual([]);
    expect(w.invoices.rows.get(id)?.status).toBe("validated");
  });

  it("une autre facture validée entre-temps change l'écart : son acceptation ne vaut plus", async () => {
    const w = world();
    const [first, second] = [await draft(w, "A"), await draft(w, "B")];
    await setLine(w, first, 4, 450);
    await setLine(w, second, 10, 450);
    await accept(w, first, "uninvoiced", 6);
    await validate(w, first);
    await expect(validate(w, second)).rejects.toBeInstanceOf(InvoiceGapsPendingError);
    expect(w.invoices.rows.get(second)?.status).toBe("draft");
    await accept(w, second, "unreceived", 4);
    await validate(w, second);
  });

  it("validée, la fiche garde le rapprochement de ce jour-là", async () => {
    const w = world();
    const id = await draft(w);
    await setLine(w, id, 8, 450);
    expect((await read(w, id)).lines).toMatchObject([
      { received: 10, gaps: [{ kind: "uninvoiced", pieces: 2, accepted: null }] },
    ]);
    await accept(w, id, "uninvoiced", 2);
    await validate(w, id);
    w.received.byItem.set("i1", [{ receiptId: "r1", pieces: 25 }]);
    expect(await read(w, id)).toMatchObject({
      totalMinor: 3_600,
      currencyExponent: 2,
      lines: [{ received: 10, gaps: [{ pieces: 2, accepted: { reason: "hausse 0,40" } }] }],
    });
  });
});
