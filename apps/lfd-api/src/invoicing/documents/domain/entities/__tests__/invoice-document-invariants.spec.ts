import type { InvoiceDocumentLine } from "../invoice-document.types.js";
import { assertDocumentLines } from "../invoice-document-invariants.js";
import {
  InvalidInvoiceError,
  InvalidInvoiceQuantityError,
} from "../../../../invoice/domain/errors/invoice-errors.js";

/** Les invariants des lignes v2, sur la forme générique. */
const LINE: InvoiceDocumentLine = {
  label: "Croissant",
  itemReference: "VIE-001-1",
  unitCode: "H87",
  quantityThousandths: 3_000,
  unitPriceMillicents: 200_000,
  vatRate: 5.5,
  amountCents: 600,
};

describe("assertDocumentLines", () => {
  it("admet une ligne nue, une ligne remisée et une ligne de groupe, sans référence d'article", () => {
    const { itemReference: _reference, ...bare } = LINE;
    expect(() =>
      assertDocumentLines([
        bare,
        { ...LINE, grossUnitPriceMillicents: 250_000, allowanceReasons: ["Promo"] },
        { ...LINE, amountCents: 598, roundingCents: -2 },
        { ...LINE, amountCents: 601, roundingCents: 1 },
        { ...LINE, note: "Remplacement", group: "ORD-2", printedGroupMention: "Remplacement de …" },
      ]),
    ).not.toThrow();
  });

  it.each<[string, readonly InvoiceDocumentLine[]]>([
    ["aucune ligne", []],
    ["un nom vide", [{ ...LINE, label: " " }]],
    ["une référence vide", [{ ...LINE, itemReference: "" }]],
    ["un montant négatif", [{ ...LINE, amountCents: -1 }]],
    ["un taux illisible", [{ ...LINE, vatRate: Number.NaN }]],
    ["un brut sans motif", [{ ...LINE, grossUnitPriceMillicents: 250_000 }]],
    ["des motifs sans brut", [{ ...LINE, allowanceReasons: ["Promo"] }]],
    [
      "un brut sous le net",
      [{ ...LINE, grossUnitPriceMillicents: 100_000, allowanceReasons: ["Promo"] }],
    ],
    ["un motif vide", [{ ...LINE, grossUnitPriceMillicents: 250_000, allowanceReasons: [""] }]],
    ["un arrondi nul", [{ ...LINE, roundingCents: 0 }]],
    ["un arrondi qui ne mène pas au montant", [{ ...LINE, amountCents: 598, roundingCents: 2 }]],
    ["une note vide", [{ ...LINE, note: "" }]],
    ["une mention sans groupe", [{ ...LINE, printedGroupMention: "Remplacement" }]],
  ])("refuse %s", (_case, lines) => {
    expect(() => assertDocumentLines(lines)).toThrow(InvalidInvoiceError);
  });

  it("refuse une quantité fractionnaire en pièces", () => {
    expect(() => assertDocumentLines([{ ...LINE, quantityThousandths: 1_500 }])).toThrow(
      InvalidInvoiceQuantityError,
    );
  });
});
