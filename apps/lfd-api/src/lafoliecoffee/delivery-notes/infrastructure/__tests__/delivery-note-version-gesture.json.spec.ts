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
 * **Une version figée du bon d'un complément de geste commercial**
 * (`plan-geste-commercial.md`, § 5) : la tête « Geste commercial sur la
 * commande … » et les mentions sous la ligne se rangent, puis se relisent à
 * l'identique. Sans elles, une version se relit comme avant.
 */
function rendered(): RenderedClientNote {
  const note = clientNoteOf(plannedNote().toState(), HEAD, PRO_BILLING);
  const [first, ...rest] = note.lines;
  if (first === undefined) {
    throw new TypeError("le bon témoin n'a pas de ligne");
  }
  return {
    note: {
      ...note,
      lines: [{ ...first, priceMentions: ["Printemps -12 %", "Geste commercial -50 %"] }, ...rest],
    },
    undelivered: [],
    adjustmentHeading: {
      supplementOf: { orderNumber: "ORD-48", receivedOn: "2026-11-28", gesture: "gesture" },
    },
  };
}

function isJsonObject(value: unknown): value is Prisma.JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

describe("une version du bon d'un geste commercial", () => {
  it("se range et se relit à l'identique, tête et mentions comprises", () => {
    const back: unknown = JSON.parse(JSON.stringify(renderedJson(rendered())));
    if (!isJsonObject(back)) {
      throw new TypeError("l'entrée rangée n'est pas un objet");
    }

    expect(renderedOf("dn_1", 2, back)).toEqual(rendered());
  });

  it("des articles partis sur un complément de geste se relisent avec leur commande", () => {
    const entry: RenderedClientNote = {
      ...rendered(),
      undelivered: [
        { productName: "Pain", quantity: 50, saleUnit: "piece", gestureOrderNumber: "ORD-788" },
        { productName: "Croissant", quantity: 2, saleUnit: "piece" },
      ],
    };
    const back: unknown = JSON.parse(JSON.stringify(renderedJson(entry)));
    if (!isJsonObject(back)) {
      throw new TypeError("l'entrée rangée n'est pas un objet");
    }

    expect(renderedOf("dn_1", 2, back)).toEqual(entry);
  });
});
