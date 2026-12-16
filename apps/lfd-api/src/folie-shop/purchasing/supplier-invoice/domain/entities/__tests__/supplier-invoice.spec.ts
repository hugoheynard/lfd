import { declaredSupplier } from "../../../../supplier/domain/entities/__tests__/supplier-fixtures.js";
import { SupplierArchivedError } from "../../../../supplier/domain/errors/supplier-errors.js";
import { InvalidUnitPriceError } from "../../../../purchase-order/domain/errors/purchase-order-errors.js";
import { UnknownCurrencyError } from "../../../../shared/domain/purchasing-shared-errors.js";
import {
  InvalidGapReasonError,
  InvalidInvoiceDayError,
  InvalidInvoicedPiecesError,
  InvalidInvoiceNumberError,
  InvoiceCurrencyMismatchError,
  InvoicedOrderNotPlacedError,
  InvoiceGapChangedError,
  InvoiceGapsPendingError,
  InvoiceLineNotFoundError,
  InvoiceOfAnotherSupplierError,
  PriceGapAwaitsReceiptError,
  SupplierInvoiceClosedError,
  SupplierInvoiceEmptyError,
} from "../../errors/supplier-invoice-errors.js";
import type { InvoiceFigures } from "../../services/invoice-figures.js";
import { invoicesAfter } from "../../services/settle-invoice.js";
import { SupplierInvoice } from "../supplier-invoice.js";
import { AT, byItem, draftInvoice, figuresOf, invoiceItem, TODAY } from "./invoice-fixtures.js";

/** Une facture d'une ligne, et ses figures. */
function invoiced(pieces: number, unitPriceMinor: number): SupplierInvoice {
  const invoice = draftInvoice();
  invoice.setLine(invoiceItem(), { pieces, unitPriceMinor });
  return invoice;
}

const accept = (
  invoice: SupplierInvoice,
  figures: InvoiceFigures,
  kind: "unreceived" | "price" | "uninvoiced",
  pieces: number,
) => invoice.acceptGap(figures, { kind, pieces, reason: "Vu avec l'atelier", at: AT });

describe("SupplierInvoice — le brouillon", () => {
  const draft = (over: Partial<Parameters<typeof SupplierInvoice.draft>[0]>) =>
    SupplierInvoice.draft({
      id: "inv-1",
      supplier: declaredSupplier("sup-1"),
      number: "NB-001",
      issuedOn: TODAY,
      currencyCode: "USD",
      today: TODAY,
      draftedAt: AT,
      ...over,
    });

  it("rogne le numéro, et refuse un numéro vide, un faux jour, une devise inconnue", () => {
    expect(draft({ number: "  NB-001 " }).number).toBe("NB-001");
    expect(() => draft({ number: " " })).toThrow(InvalidInvoiceNumberError);
    expect(() => draft({ issuedOn: "2000-02-31" })).toThrow(InvalidInvoiceDayError);
    expect(() => draft({ currencyCode: "XXX" })).toThrow(UnknownCurrencyError);
  });

  it("accepte demain (l'Asie y est déjà), pas après-demain", () => {
    expect(draft({ issuedOn: "2000-03-02" }).issuedOn).toBe("2000-03-02");
    expect(() => draft({ issuedOn: "2000-03-03" })).toThrow(InvalidInvoiceDayError);
  });

  it("refuse un fournisseur archivé", () => {
    const supplier = declaredSupplier("sup-1");
    supplier.archive([], [], []);
    expect(() => draft({ supplier })).toThrow(SupplierArchivedError);
  });

  it("refuse la commande d'un autre, d'une autre devise, ou jamais passée", () => {
    const invoice = draftInvoice();
    const line = { pieces: 1, unitPriceMinor: 1 };
    expect(() => invoice.setLine(invoiceItem({ supplierId: "sup-2" }), line)).toThrow(
      InvoiceOfAnotherSupplierError,
    );
    expect(() => invoice.setLine(invoiceItem({ currencyCode: "EUR" }), line)).toThrow(
      InvoiceCurrencyMismatchError,
    );
    expect(() => invoice.setLine(invoiceItem({ placed: false }), line)).toThrow(
      InvoicedOrderNotPlacedError,
    );
    expect(() => invoice.setLine(invoiceItem(), { ...line, pieces: 0 })).toThrow(
      InvalidInvoicedPiecesError,
    );
    expect(() => invoice.setLine(invoiceItem(), { ...line, unitPriceMinor: 1.5 })).toThrow(
      InvalidUnitPriceError,
    );
  });

  it("une seule ligne par article ; la même renvoyée ne change rien", () => {
    const invoice = invoiced(10, 450);
    expect(invoice.setLine(invoiceItem(), { pieces: 10, unitPriceMinor: 450 })).toBe(false);
    expect(invoice.setLine(invoiceItem(), { pieces: 8, unitPriceMinor: 450 })).toBe(true);
    expect(invoice.toPersistence().lines).toMatchObject([{ position: 1, pieces: 8 }]);
    invoice.removeLine("i1");
    expect(() => {
      invoice.removeLine("i1");
    }).toThrow(InvoiceLineNotFoundError);
  });

  it("annulé, il ne change plus ; l'annuler encore ne fait rien", () => {
    const invoice = invoiced(1, 1);
    expect(invoice.cancel(AT)).toBe(true);
    expect(invoice.cancel(AT)).toBe(false);
    expect(() => {
      invoice.removeLine("i1");
    }).toThrow(SupplierInvoiceClosedError);
    expect(() => invoice.validate(byItem(figuresOf()), AT)).toThrow(/annulée/);
  });
});

describe("SupplierInvoice — accepter un écart", () => {
  it("demande un motif, et le nombre de pièces qu'on a lu", () => {
    const invoice = invoiced(12, 450);
    const figures = figuresOf();
    expect(() => accept(invoice, figures, "unreceived", 3)).toThrow(InvoiceGapChangedError);
    expect(() => accept(invoice, figures, "price", 12)).toThrow(InvoiceGapChangedError);
    expect(() =>
      invoice.acceptGap(figures, { kind: "unreceived", pieces: 2, reason: " ", at: AT }),
    ).toThrow(InvalidGapReasonError);
    expect(accept(invoice, figures, "unreceived", 2)).toBe(true);
    expect(accept(invoice, figures, "unreceived", 2)).toBe(false);
  });

  it("changer la ligne retire ses écarts acceptés", () => {
    const invoice = invoiced(12, 450);
    accept(invoice, figuresOf(), "unreceived", 2);
    invoice.setLine(invoiceItem(), { pieces: 12, unitPriceMinor: 451 });
    expect(invoice.toPersistence().lines[0]?.acceptedGaps).toEqual([]);
  });
});

describe("SupplierInvoice — valider", () => {
  it("sans écart, rien ne revalorise et le rapprochement se fige", () => {
    const invoice = invoiced(10, 450);
    expect(invoice.validate(byItem(figuresOf()), AT)).toEqual([]);
    expect(invoice.toPersistence()).toMatchObject({
      status: "validated",
      validatedAt: AT,
      lines: [{ settled: { ordered: 10, received: 10, invoicedBefore: 0 } }],
    });
    expect(() => invoice.validate(byItem(figuresOf()), AT)).toThrow(SupplierInvoiceClosedError);
    expect(() => invoice.cancel(AT)).toThrow(SupplierInvoiceClosedError);
  });

  it("refuse une facture vide, et nomme chaque écart en attente", () => {
    expect(() => draftInvoice().validate(new Map(), AT)).toThrow(SupplierInvoiceEmptyError);
    expect(() => invoiced(4, 490).validate(byItem(figuresOf()), AT)).toThrow(
      /SKU-A.*PO-2000-0001.*prix différent.*4.*6 pièce\(s\) reçue\(s\) non facturée/,
    );
  });

  it("une acceptation ne vaut que pour l'écart qu'on a lu", () => {
    const invoice = invoiced(12, 450);
    accept(invoice, figuresOf(), "unreceived", 2);
    expect(() => invoice.validate(byItem(figuresOf([["r1", 10]], {}, 3)), AT)).toThrow(
      InvoiceGapsPendingError,
    );
    expect(invoice.status).toBe("draft");
  });

  it("l'écart de prix s'impute aux réceptions, après ce qui est déjà facturé", () => {
    const figures = figuresOf(
      [
        ["r1", 6],
        ["r2", 4],
      ],
      {},
      3,
    );
    const invoice = invoiced(7, 490);
    accept(invoice, figures, "price", 7);
    expect(invoice.validate(byItem(figures), AT)).toEqual([
      { receiptId: "r1", orderItemId: "i1", pieces: 3, unitGapMinor: 40, currencyExponent: 2 },
      { receiptId: "r2", orderItemId: "i1", pieces: 4, unitGapMinor: 40, currencyExponent: 2 },
    ]);
  });

  it("un écart de prix sur des pièces attendues est refusé, même accepté, et nomme la commande", () => {
    const figures = figuresOf([["r1", 6]]);
    const invoice = invoiced(10, 490);
    accept(invoice, figures, "price", 10);
    accept(invoice, figures, "unreceived", 4);
    expect(() => invoice.validate(byItem(figures), AT)).toThrow(PriceGapAwaitsReceiptError);
    expect(() => invoice.validate(byItem(figures), AT)).toThrow(/PO-2000-0001.*Réceptionnez/);
  });

  it("la commande soldée n'attend plus rien : seules les pièces reçues revalorisent", () => {
    const figures = figuresOf([["r1", 6]], { orderStatus: "closed" });
    const invoice = invoiced(10, 430);
    accept(invoice, figures, "price", 10);
    accept(invoice, figures, "unreceived", 4);
    expect(invoice.validate(byItem(figures), AT)).toMatchObject([
      { receiptId: "r1", pieces: 6, unitGapMinor: -20 },
    ]);
  });

  it("au prix de la commande, des pièces attendues se facturent d'avance", () => {
    const figures = figuresOf([]);
    const invoice = invoiced(10, 450);
    accept(invoice, figures, "unreceived", 10);
    expect(invoice.validate(byItem(figures), AT)).toEqual([]);
  });
});

describe("invoicesAfter — l'ordre des contre-passations", () => {
  const line = (invoiceId: string, invoicedBefore: number, minute: number) => ({
    ...{ invoiceId, number: invoiceId, orderItemId: "i1", invoicedBefore },
    validatedAt: new Date(minute * 60_000),
  });
  const own = {
    id: "inv-1",
    lines: [
      {
        ...{ orderItemId: "i1", position: 1, pieces: 2, unitPriceMinor: 450, acceptedGaps: [] },
        settled: { ordered: 10, received: 10, invoicedBefore: 4 },
      },
    ],
  };

  it("se lit au déjà-facturé, pas à l'heure : une horloge en avance ne trompe pas", () => {
    const validated = [line("inv-0", 0, 99), line("inv-1", 4, 5), line("inv-2", 6, 1)];
    expect(invoicesAfter(own, validated)).toEqual(["inv-2"]);
  });

  it("les nomme de la plus récente à la plus ancienne, une fois chacune", () => {
    const validated = [line("inv-2", 6, 6), line("inv-3", 8, 7), line("inv-3", 8, 7)];
    expect(invoicesAfter(own, validated)).toEqual(["inv-3", "inv-2"]);
  });
});
