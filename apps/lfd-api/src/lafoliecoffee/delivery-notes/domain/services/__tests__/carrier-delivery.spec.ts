import type { CarrierNote } from "@lfd/backoffice-contracts";

import { pdfPages } from "../../../../../platform/pdf/__tests__/pdf-text.js";
import type { OrderCarrierFacts } from "../../../../orders/domain/ports/order-carrier-facts.reader.js";
import { specimenDeliveryNote } from "../../../application/document-specimens/specimen-delivery-note.js";
import { ART } from "../../../../orders/domain/services/__tests__/client-sheet.fixture.js";
import { renderCarrierNotePdf, renderClientNotePdf } from "../delivery-note-pdf.js";
import { carrierNoteOf, clientNoteOf } from "../delivery-note-sheet.js";

/**
 * **Ce que le BL dit de la livraison** : le livreur n'a que ce papier, il doit
 * y lire ce que la fiche de commande du fournil dit. Instants recopiés, jamais
 * comparés à l'horloge.
 */
const AT = new Date("2026-10-07T18:00:00.000Z");
const NOTHING: OrderCarrierFacts = { contact: null, crate: null };

function specimen(change: { signatureRequired?: boolean; window?: null; method?: "pickup" } = {}) {
  const { note, head, billing } = specimenDeliveryNote(AT);
  const fulfillment = {
    ...head.fulfillment,
    method: "delivery" as const,
    contact: null,
    signatureRequired: false,
    ...change,
  };
  return { note, head: { ...head, fulfillment }, billing };
}

async function carrierText(note: CarrierNote): Promise<string> {
  return pdfPages(await renderCarrierNotePdf(note, ART)).join(" ");
}

describe("le BL du transporteur, en livraison", () => {
  it("nomme le détenteur du compte quand la commande n'a pas de contact", async () => {
    const { note, head } = specimen();
    const text = await carrierText(
      carrierNoteOf(note, head, {
        contact: { source: "holder", name: "Léa Martin", phone: "0600000000" },
        crate: null,
      }),
    );
    expect(text).toContain("Léa Martin · 0600000000 · détenteur du compte");
    expect(text).not.toContain("Aucun contact sur place");
  });

  it("dit l'absence d'heure et de contact, la signature et le contenant", async () => {
    const { note, head } = specimen({ signatureRequired: true, window: null });
    const text = await carrierText(
      carrierNoteOf(note, head, {
        contact: null,
        crate: { mode: "slot", pickupTime: "14:00", pickupEnd: "16:00", pickupDay: "next_day" },
      }),
    );
    expect(text).toContain("Sans heure convenue");
    expect(text).toContain("Aucun contact sur place");
    expect(text).toContain("Signature exigée à la remise");
    expect(text).toMatch(/Contenant à récupérer : 14:00 .{0,2}16:00,\s+le\s+\S?\s*lendemain/u);
  });

  it("un retrait ne dit rien de plus", () => {
    const { note, head } = specimen({ method: "pickup" });
    expect(carrierNoteOf(note, head, NOTHING)).not.toHaveProperty("delivery");
  });
});

describe("le BL du client", () => {
  it("dit la signature exigée, et rien de ce qui ne regarde que le livreur", async () => {
    const { note, head, billing } = specimen({ signatureRequired: true, window: null });
    const bytes = await renderClientNotePdf(clientNoteOf(note, head, billing), ART);
    const text = pdfPages(bytes).join(" ");
    expect(text).toContain("Signature exigée à la remise");
    expect(text).not.toContain("Aucun contact sur place");
    expect(text).not.toContain("Sans heure convenue");
  });
});
