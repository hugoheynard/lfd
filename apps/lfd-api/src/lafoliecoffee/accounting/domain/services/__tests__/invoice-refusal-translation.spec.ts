import { InvoiceIssuanceBlockedError } from "../../errors/invoice-issuance-blocked.error.js";
import { InvoiceRequestRefusedError } from "../../../../../invoicing/invoice/domain/errors/invoice-request-refused.error.js";
import { phraseOfRefusal } from "../invoice-refusal-phrases.js";
import { translatedRefusal } from "../invoice-refusal-translation.js";

/**
 * Les phrases d'un refus de l'émission, telles que le staff les lit : le bloc
 * refuse par codes, l'application les dit. Les codes eux-mêmes sont éprouvés
 * aux specs de l'agrégat.
 */
function said(error: InvoiceRequestRefusedError): string {
  const translated = translatedRefusal(error);
  if (!(translated instanceof InvoiceIssuanceBlockedError)) {
    throw new Error("le refus aurait dû être traduit");
  }
  return translated.message;
}

describe("translatedRefusal — les phrases d'un refus par codes", () => {
  it("dit où poser le préfixe manquant", () => {
    const message = said(
      new InvoiceRequestRefusedError([
        { code: "invoice_prefix_missing", entityName: "Crazeativity" },
      ]),
    );
    expect(message).toMatch(/n'a pas de préfixe de numéro de facture/u);
    expect(message).toMatch(/Numérotation des factures/u);
  });

  it("nomme le geste pour un organisme public au prélèvement", () => {
    const message = said(
      new InvoiceRequestRefusedError([
        { code: "public_payer_not_on_transfer", buyerName: "École du Mont-Blanc" },
      ]),
    );
    expect(message).toMatch(/organisme public : il règle par virement\. Posez le virement/u);
  });

  it("nomme les bons d'un engagement exigé et absent", () => {
    const message = said(
      new InvoiceRequestRefusedError([
        {
          code: "public_commitment_missing",
          buyerName: "Armée",
          missing: ["commitment_number"],
          references: ["ORD-001", "ORD-002"],
        },
      ]),
    );
    expect(message).toMatch(/exige le numéro d'engagement.*ORD-001, ORD-002/u);
  });

  it("nomme le code service exigé et absent", () => {
    const message = said(
      new InvoiceRequestRefusedError([
        {
          code: "public_commitment_missing",
          buyerName: "Armée",
          missing: ["service_code"],
          references: ["ORD-001"],
        },
      ]),
    );
    expect(message).toMatch(/exige le code service/u);
  });

  it("laisse passer toute autre erreur telle quelle", () => {
    const other = new RangeError("autre");
    expect(translatedRefusal(other)).toBe(other);
  });

  it("dit chaque code avec la phrase qui renvoie à l'écran", () => {
    expect(
      phraseOfRefusal({ code: "seller_incomplete", entityName: "LFD", missing: ["rcs"] }),
    ).toBe(
      "La fiche de l'entité « LFD » est incomplète (le RCS) : la compléter dans " +
        "Comptabilité › Entités juridiques.",
    );
  });
});
