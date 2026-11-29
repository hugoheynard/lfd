import type { Prisma } from "../../../../platform/database/client/client.js";
import { clientNoteOf } from "../../domain/services/delivery-note-sheet.js";
import {
  HEAD,
  plannedNote,
  PRO_BILLING,
} from "../../domain/services/__tests__/delivery-note-sheet.fixture.js";
import type { RenderedClientNote } from "../../domain/services/rendered-client-note.js";
import { renderedJson, renderedOf } from "../delivery-note-version.json.js";

/**
 * **Une version figée qui dit un remplacement d'article**
 * (`plan-pointage-avant-facture.md`, § 35, partie 7) : « remplacée par » sur
 * le bon d'origine, « En remplacement de » sur le bon du complément — rangés,
 * puis relus à l'identique. Sans eux, une version se relit comme avant.
 */
const RENDERED: RenderedClientNote = {
  note: clientNoteOf(plannedNote().toState(), HEAD, PRO_BILLING),
  undelivered: [
    {
      productName: "Croissant",
      quantity: 2,
      saleUnit: "piece",
      replacedBy: [{ productName: "Brioche", quantity: 2, saleUnit: "piece", noteNumber: null }],
    },
  ],
  replacing: [
    { productName: "Baguette", quantity: 1, saleUnit: "piece", originOrderNumber: "ORD-142" },
  ],
};

function isJsonObject(value: unknown): value is Prisma.JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

describe("une version qui dit un remplacement", () => {
  it("se range et se relit à l'identique, mentions comprises", () => {
    const back: unknown = JSON.parse(JSON.stringify(renderedJson(RENDERED)));
    if (!isJsonObject(back)) {
      throw new TypeError("l'entrée rangée n'est pas un objet");
    }

    expect(renderedOf("dn_1", 2, back)).toEqual(RENDERED);
  });
});
