import { issuedInvoice } from "../../domain/entities/__tests__/invoice-fixtures.js";
import { UnreadableInvoiceError } from "../../domain/errors/invoice-errors.js";
import { translateV1State } from "../../legacy-v1/translate-v1-body.js";
import { v1StateOf } from "../../legacy-v1/v1-state.js";
import { Invoice } from "../../domain/entities/invoice.js";
import { invoiceDocumentLinesJson, invoiceDocumentLinesOf } from "../invoice-document-json.js";
import { toInvoiceCreate, toInvoiceState } from "../invoice.mapper.js";
import { invoiceV2FixtureCases } from "./invoice-v2-fixture.js";

/**
 * Le mapper lit les deux formes (`body_version` 1 et 2) ; l'émission
 * n'écrit que la v1 (`plan-bloc-invoicing.md`, § 9 B4a).
 */
const [fixture] = invoiceV2FixtureCases();

describe("invoice.mapper — le corps v2", () => {
  it("une ligne v2 se relit en v2, et ce qu'elle porte se réécrit à l'identique", () => {
    if (fixture === undefined) {
      throw new TypeError("la fixture v2 est vide");
    }
    const state = toInvoiceState(fixture.row);
    expect(state.bodyVersion).toBe(2);
    expect(invoiceDocumentLinesJson(state.bodyVersion === 2 ? state.lines : [])).toEqual(
      fixture.row.lines,
    );
  });

  it("une clé inconnue dans les lignes v2 rend la pièce illisible", () => {
    if (fixture === undefined) {
      throw new TypeError("la fixture v2 est vide");
    }
    const tampered = {
      ...fixture.row,
      lines: [
        {
          label: "Croissant",
          unitCode: "H87",
          quantityThousandths: 1_000,
          unitPriceMillicents: 1,
          vatRate: 5.5,
          amountCents: 1,
          sku: "X",
        },
      ],
    };
    expect(() => toInvoiceState(tampered)).toThrow(UnreadableInvoiceError);
    expect(invoiceDocumentLinesOf([{ label: "x" }])).toBeNull();
  });

  it("une forme ni 1 ni 2 est refusée", () => {
    if (fixture === undefined) {
      throw new TypeError("la fixture v2 est vide");
    }
    expect(() => toInvoiceState({ ...fixture.row, bodyVersion: 3 })).toThrow(
      UnreadableInvoiceError,
    );
  });

  it("l'émission n'écrit pas une pièce v2", () => {
    const v1 = v1StateOf(issuedInvoice().toState());
    if (v1 === null) {
      throw new TypeError("une pièce émise aujourd'hui est v1");
    }
    expect(() => toInvoiceCreate(Invoice.restore(translateV1State(v1)))).toThrow(
      UnreadableInvoiceError,
    );
    expect(toInvoiceCreate(issuedInvoice()).bodyVersion).toBe(1);
  });
});
