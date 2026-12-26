import type { InvoiceDocumentLine } from "../../entities/invoice-document.types.js";
import { lineMentionsOf } from "../invoice-line-allowance.js";

/** Ce que le PDF et les écrans d'une facture émise disent sous une ligne : les mêmes phrases. */

const CIDER: InvoiceDocumentLine = {
  label: "Cidre doux",
  itemReference: "CID",
  unitCode: "H87",
  quantityThousandths: 2_000,
  unitPriceMillicents: 0,
  vatRate: 20,
  amountCents: 0,
};

describe("lineMentionsOf", () => {
  it("un cadeau dont la valeur est connue : le prix brut et la remise entière", () => {
    const [mention, ...others] = lineMentionsOf({
      ...CIDER,
      grossUnitPriceMillicents: 666_667,
      allowanceReasons: ["Offert"],
    });

    expect(mention).toMatch(/^Prix brut HT 6,66667\s€ · Remise 100 % : Offert$/u);
    expect(others).toEqual([]);
  });

  it("un cadeau sans valeur : le mot seul, aucun prix", () => {
    expect(lineMentionsOf({ ...CIDER, note: "Offert" })).toEqual(["Offert"]);
  });

  it("la note d'un groupe ne se dit pas ligne par ligne ; une ligne ordinaire ne dit rien", () => {
    expect(lineMentionsOf({ ...CIDER, note: "Remplace un pain", group: "ORD-2" })).toEqual([]);
    expect(lineMentionsOf(CIDER)).toEqual([]);
  });
});
