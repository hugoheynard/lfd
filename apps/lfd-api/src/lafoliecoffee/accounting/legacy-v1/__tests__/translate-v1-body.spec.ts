import { invoiceVatBreakdown } from "@lfd/money";

import {
  breakdownOf,
  line,
} from "../../../../invoicing/invoice/domain/entities/__tests__/invoice-fixtures.js";
import type { InvoiceLineInput } from "../../../../invoicing/invoice/domain/entities/invoice.types.js";
import { substitutionCeilingKey } from "../../domain/services/invoice-discount-allowances.js";
import { invoiceDocumentOf } from "../../../../invoicing/documents/domain/services/invoice-document-of.js";
import { euros } from "../../../../invoicing/documents/domain/services/invoice-pdf-wording.js";
import {
  substitutionLineNote,
  substitutionPrintedMention,
} from "../../domain/services/invoice-substitution-mentions.js";
import {
  translateV1Lines,
  translateV1State,
} from "../../../../invoicing/invoice/legacy-v1/translate-v1-body.js";
import { v1Euros } from "../../../../invoicing/invoice/legacy-v1/v1-frozen-wording.js";
import { legacyV1State } from "../../../../invoicing/invoice/legacy-v1/__tests__/v1-fixtures.js";

/**
 * Le traducteur v1 → v2 (`plan-bloc-invoicing.md`, § 5.3) : tout ce que le
 * rendu v1 imprimait se retrouve, en toutes lettres, dans le corps v2.
 */
const PHRASE = "Remplacement de 2 × Croissant (ORD-1)";
const SUPPLEMENT = "ORD-2";
const CEILING_CENTS = 40;

function substituted(sku: string): InvoiceLineInput {
  return {
    ...line(sku, 5.5, 440, 2),
    substitution: { supplementReference: SUPPLEMENT, phrase: PHRASE },
  };
}

function withCeiling(lines: readonly InvoiceLineInput[], ceilingCents: number) {
  return invoiceVatBreakdown({
    goods: lines.map((l) => ({ htCents: l.amountCents, vatRate: l.vatRate })),
    allowances:
      ceilingCents === 0
        ? []
        : [
            {
              key: substitutionCeilingKey(SUPPLEMENT),
              label: PHRASE,
              byRate: [{ vatRate: 5.5, amountCents: ceilingCents }],
            },
          ],
    charges: [],
  });
}

describe("translateV1Lines", () => {
  it("la référence d'article devient itemReference ; rien d'autre n'apparaît", () => {
    const lines = [line("PAIN", 5.5, 1_000, 2)];
    expect(translateV1Lines(lines, breakdownOf(lines))).toEqual([
      {
        label: "Produit PAIN",
        itemReference: "PAIN",
        unitCode: "H87",
        quantityThousandths: 2_000,
        unitPriceMillicents: lines[0]?.unitPriceMillicents,
        vatRate: 5.5,
        amountCents: 1_000,
      },
    ]);
  });

  it("la remise de promotion devient une remise de ligne : le brut et ses motifs", () => {
    const lines: InvoiceLineInput[] = [
      {
        ...line("VIE", 5.5, 600, 3),
        unitPriceMillicents: 200_000,
        priceDiscount: { grossUnitPriceMillicents: 250_000, labels: ["Promo printemps"] },
      },
    ];
    const [translated] = translateV1Lines(lines, breakdownOf(lines));
    expect(translated).toMatchObject({
      grossUnitPriceMillicents: 250_000,
      allowanceReasons: ["Promo printemps"],
    });
    expect(translated?.note).toBeUndefined();
  });

  it("un remplacement ramené au prix commandé : groupe, mention et note, mots d'aujourd'hui", () => {
    const lines = [substituted("A"), substituted("B")];
    const vat = withCeiling(lines, CEILING_CENTS);
    const translated = translateV1Lines(lines, vat);
    const substitution = { supplementReference: SUPPLEMENT, phrase: PHRASE };
    for (const one of translated) {
      expect(one).toMatchObject({
        group: SUPPLEMENT,
        printedGroupMention: substitutionPrintedMention(substitution, CEILING_CENTS),
        note: substitutionLineNote(substitution, CEILING_CENTS),
      });
    }
    expect(translated[0]?.printedGroupMention).toBe(
      `${PHRASE} — ramené au prix commandé : -0,40\u00a0€ HT`,
    );
  });

  it("un remplacement que rien n'a ramené : la phrase seule, en mention comme en note", () => {
    const lines = [substituted("A")];
    const [translated] = translateV1Lines(lines, withCeiling(lines, 0));
    expect(translated).toMatchObject({ printedGroupMention: PHRASE, note: PHRASE });
  });
});

describe("v1Euros — la copie figée de l'écriture du papier", () => {
  it.each([0, 1, 40, 99, 100, 123_456, 100_000_000, -40, -123_456])(
    "%i centimes s'écrivent comme le rendu d'aujourd'hui",
    (cents) => {
      expect(v1Euros(cents)).toBe(euros(cents));
    },
  );
});

describe("invoiceDocumentOf", () => {
  it("une pièce v1 se rend par sa traduction ; une pièce v2, telle quelle", () => {
    const v1State = legacyV1State();
    const document = invoiceDocumentOf(v1State);
    expect(document.lines.map((l) => l.itemReference)).toEqual(["PAIN", "JUS"]);
    expect("bodyVersion" in document).toBe(false);

    const v2 = translateV1State(v1State);
    expect(v2.bodyVersion).toBe(2);
    const { bodyVersion: _version, ...expected } = v2;
    expect(invoiceDocumentOf(v2)).toEqual(expected);
  });
});
