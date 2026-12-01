import { pdfText } from "../../../../orders/domain/services/__tests__/pdf-text.js";
import { ART } from "../../../../orders/domain/services/__tests__/client-sheet.fixture.js";
import { renderClientNotePdf } from "../delivery-note-pdf.js";
import { clientNoteOf } from "../delivery-note-sheet.js";
import type { ReplacingMention } from "../substitution-mentions.js";
import { handedOverNote, HEAD, PRO_BILLING } from "./delivery-note-sheet.fixture.js";

/**
 * **Le bon d'un complément de remplacement, ramené au prix commandé**
 * (`plan-prix-du-remplacement.md`, § 2.3 bis et § 6.2) : sous le tableau, la
 * remise de plafond nomme TOUS les articles remplacés et la commande
 * d'origine, une fois pour tout le complément — jamais ventilée par ligne.
 */

const DELIVERY_ART = { logo: ART.logo };

const REPLACING: readonly ReplacingMention[] = [
  {
    productName: "Croissant",
    quantity: 10,
    saleUnit: "piece",
    originOrderNumber: "ORD-142",
    replacement: { productName: "Brioche", quantity: 8, saleUnit: "piece" },
  },
  {
    productName: "Pain aux raisins",
    quantity: 4,
    saleUnit: "piece",
    originOrderNumber: "ORD-142",
    replacement: { productName: "Chausson", quantity: 4, saleUnit: "piece" },
  },
];

function supplementNote(settlement: "account" | "in_house" = "account") {
  const state = { ...handedOverNote(), orderId: "ord_160" };
  return clientNoteOf(state, HEAD, { ...PRO_BILLING, money: { ...PRO_BILLING.money, settlement } });
}

describe("le BL chiffré d'un complément de remplacement", () => {
  it("🔴 dit la remise de plafond sous le tableau, avec les articles remplacés et la commande d'origine", async () => {
    const text = pdfText(
      await renderClientNotePdf(supplementNote(), DELIVERY_ART, [], REPLACING, 120),
    );

    expect(text).toContain("Remplacement de 10");
    expect(text).toContain("Croissant, 4");
    expect(text).toContain("Pain aux raisins (ORD-142)");
    expect(text).toContain("prix command");
    expect(text).toContain("1,20");
  });

  it("sans remise de plafond, seule la mention « En remplacement de » demeure", async () => {
    const text = pdfText(
      await renderClientNotePdf(supplementNote(), DELIVERY_ART, [], REPLACING, null),
    );

    expect(text).toContain("En remplacement de");
    expect(text).not.toContain("prix command");
  });

  it("un bon interne ne chiffre rien : pas de remise dite", async () => {
    const text = pdfText(
      await renderClientNotePdf(supplementNote("in_house"), DELIVERY_ART, [], REPLACING, 120),
    );

    expect(text).not.toContain("prix command");
  });
});

describe("la tête d'un rattrapage sur le BL chiffré", () => {
  /** Le texte extrait coupe parfois les mots aux accents : on cherche des fragments sûrs. */
  it("🔴 le bon d'un complément dit sa commande d'origine, en tête, avant le tableau", async () => {
    const text = pdfText(
      await renderClientNotePdf(supplementNote(), DELIVERY_ART, [], REPLACING, null, {
        supplementOf: { orderNumber: "ORD-142", receivedOn: "2026-11-28" },
      }),
    );

    expect(text).toContain("ORD-142 du 28 novembre");
    expect(text.indexOf("ORD-142 du 28 novembre")).toBeLessThan(text.indexOf("En remplacement de"));
  });

  it("🔴 le bon rectifié dit son jour et renvoie au bon du complément", async () => {
    const text = pdfText(
      await renderClientNotePdf(supplementNote(), DELIVERY_ART, [], [], null, {
        rectifiedOn: "2026-11-30",
        supplements: [{ orderNumber: "ORD-160", gesture: "substitution" }],
      }),
    );

    expect(text).toContain("le 30 novembre");
    expect(text).toContain("la version pr");
    expect(text).toContain("commande ORD-160");
  });
});
