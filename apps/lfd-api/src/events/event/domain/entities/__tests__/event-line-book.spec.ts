import {
  EventLineArticleNotFoundError,
  EventLineArticleSupplierError,
  EventLineNotFoundError,
  EventLinesOutdatedError,
  EventLineSupplierArchivedError,
  EventLineSupplierNotFoundError,
  InvalidEventLineError,
} from "../../errors/event-line-errors.js";
import type { EventLineRequest, EventLineSources } from "../../services/event-line-content.js";
import { EventLineBook } from "../event-line-book.js";
import { AT, LATER } from "./event-fixtures.js";
import { lineRequest, lineSources } from "./event-lines-fixtures.js";

const CROISSANT = lineRequest({
  id: "l2",
  label: "Croissant",
  sku: "VIE-001",
  supplierId: "atelier",
});

function replace(
  book: EventLineBook,
  lines: readonly EventLineRequest[],
  options: { readonly sources?: EventLineSources; readonly revision?: number } = {},
): void {
  const { sources = lineSources(), revision = book.revision } = options;
  book.replace({ expectedRevision: revision, lines, sources }, "Buffet", "staff_2", LATER);
}

/** Les lignes d'un premier enregistrement, relues de la base. */
function reloaded(...lines: readonly EventLineRequest[]): EventLineBook {
  const book = EventLineBook.of(0, []);
  book.replace({ expectedRevision: 0, lines, sources: lineSources() }, "Buffet", "staff_1", AT);
  return EventLineBook.of(
    book.revision,
    book.active.map(({ snapshot }) => snapshot),
  );
}

const kept = (request: EventLineRequest, over: Partial<EventLineRequest> = {}) => ({
  ...request,
  isNew: false,
  ...over,
});

describe("EventLineBook.replace", () => {
  it("pose les lignes dans l'ordre et avance la révision", () => {
    const book = EventLineBook.of(0, []);
    replace(book, [lineRequest({ section: " Buffet ", unit: " ", note: "" }), CROISSANT]);
    expect(book.revision).toBe(1);
    expect(book.active.map(({ snapshot }) => snapshot)).toMatchObject([
      { position: 0, section: "Buffet", note: null, item: { kind: "free", unit: "pièce" } },
      { position: 1, item: { kind: "article", sku: "VIE-001", saleUnit: "piece" } },
    ]);
  });

  it("l'unité d'un produit vient du catalogue, celle qu'on envoie est ignorée", () => {
    const book = EventLineBook.of(0, []);
    replace(book, [lineRequest({ sku: "TOM-001", unit: "cagette", supplierId: "atelier" })]);
    expect(book.active[0]?.snapshot.item).toEqual({
      kind: "article",
      sku: "TOM-001",
      saleUnit: "weight",
    });
  });

  it("🔴 une révision dépassée se refuse, sans rien changer", () => {
    const book = reloaded(lineRequest());
    expect(() => replace(book, [], { revision: 0 })).toThrow(EventLinesOutdatedError);
    expect([book.active.length, book.isReplaced]).toEqual([1, false]);
  });

  it("n'écrit que ce qui change : une ligne inchangée garde son auteur", () => {
    const first = lineRequest();
    const book = reloaded(first, CROISSANT);
    replace(book, [kept(first), kept(CROISSANT, { quantity: 80 })]);
    expect(book.changed.map(({ id }) => id)).toEqual(["l2"]);
    expect(book.active.map(({ snapshot }) => snapshot.updatedBy)).toEqual(["staff_1", "staff_2"]);
  });

  it("échange deux lignes : les deux rangs s'écrivent", () => {
    const first = lineRequest();
    const book = reloaded(first, CROISSANT);
    replace(book, [kept(CROISSANT), kept(first)]);
    expect(book.active.map(({ id }) => id)).toEqual(["l2", "l1"]);
    expect(book.changed).toHaveLength(2);
  });

  it("archive une ligne absente", () => {
    const book = reloaded(lineRequest(), CROISSANT);
    replace(book, [kept(CROISSANT)]);
    const retired = book.changed.find(({ id }) => id === "l1");
    expect(retired?.snapshot).toMatchObject({ archivedAt: LATER, updatedBy: "staff_2" });
    expect(book.active.map(({ id }) => id)).toEqual(["l2"]);
  });

  it("refuse une ligne inconnue ici, ou envoyée deux fois", () => {
    const book = reloaded(lineRequest());
    expect(() => replace(book, [kept(lineRequest({ id: "ailleurs" }))])).toThrow(
      EventLineNotFoundError,
    );
    const twice = kept(lineRequest());
    expect(() => replace(book, [twice, twice])).toThrow(InvalidEventLineError);
  });

  it.each([
    [{ label: "  " }, /la ligne 1 est refusée/u],
    [{ quantity: 0 }, /la ligne 1 \(« Plateau »\)/u],
    [{ quantity: 1.5 }, /nombre entier/u],
    [{ quantity: 3_000_000_000 }, /trop grande/u],
  ])("refuse %p", (over, message) => {
    const book = EventLineBook.of(0, []);
    const attempt = () => replace(book, [lineRequest(over)]);
    expect(attempt).toThrow(InvalidEventLineError);
    expect(attempt).toThrow(message);
    expect(book.revision).toBe(0);
  });

  it("un produit du catalogue exige l'atelier", () => {
    const book = EventLineBook.of(0, []);
    for (const supplierId of [null, "cuisine"]) {
      expect(() => replace(book, [{ ...CROISSANT, supplierId }])).toThrow(
        EventLineArticleSupplierError,
      );
    }
    expect(() => replace(book, [lineRequest({ supplierId: "inconnu" })])).toThrow(
      EventLineSupplierNotFoundError,
    );
  });

  it("🔴 un produit retiré depuis ne bloque pas les autres lignes, mais ne se choisit plus", () => {
    const sources = lineSources({ saleUnits: [] });
    const first = lineRequest();
    const book = reloaded(first, CROISSANT);
    replace(book, [kept(first, { quantity: 9 }), kept(CROISSANT, { quantity: 12 })], { sources });
    expect(book.active[1]?.snapshot).toMatchObject({
      quantity: 12,
      item: { sku: "VIE-001", saleUnit: "piece" },
    });
    expect(() =>
      replace(book, [kept(first, { sku: "VIE-001", supplierId: "atelier" })], { sources }),
    ).toThrow(EventLineArticleNotFoundError);
    expect(() => replace(book, [kept(CROISSANT, { sku: "TOM-001" })], { sources })).toThrow(
      EventLineArticleNotFoundError,
    );
  });

  it("un fournisseur archivé reste sur sa ligne, et ne se choisit plus", () => {
    const sources = lineSources({ archived: "cuisine" });
    const cooked = lineRequest({ supplierId: "cuisine" });
    const other = lineRequest({ id: "l3" });
    const book = reloaded(cooked, other);
    replace(book, [kept(cooked, { quantity: 5 }), kept(other)], { sources });
    expect(book.active[0]?.snapshot).toMatchObject({ quantity: 5, supplierId: "cuisine" });
    expect(() =>
      replace(book, [kept(cooked), kept(other, { supplierId: "cuisine" })], { sources }),
    ).toThrow(EventLineSupplierArchivedError);
  });
});
