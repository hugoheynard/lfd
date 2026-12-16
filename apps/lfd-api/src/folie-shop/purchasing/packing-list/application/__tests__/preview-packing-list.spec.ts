import { ShipmentNotFoundError } from "../../../shipment/domain/errors/shipment-errors.js";
import {
  ShipmentReader,
  type ShipmentDetail,
  type ShipmentRecord,
} from "../../../shipment/domain/ports/shipment.reader.js";
import { UnreadablePackingListError } from "../../domain/errors/packing-list-errors.js";
import { PreviewPackingListHandler, PreviewPackingListQuery } from "../preview-packing-list.js";
import { COLUMNS, packingListWorld, submission } from "./packing-list-doubles.js";

/** Le conteneur du monde doublé, relu comme le lecteur le rendrait : sans ses lignes. */
class ShipmentsSeen extends ShipmentReader {
  constructor(private readonly known: ReadonlySet<string>) {
    super();
  }

  list(): Promise<readonly ShipmentRecord[]> {
    return Promise.resolve([]);
  }

  one(id: string): Promise<ShipmentDetail | null> {
    return Promise.resolve(
      this.known.has(id)
        ? {
            id,
            reference: "MSKU-1",
            carrier: null,
            destinationLocationId: "wh-1",
            status: "planned",
            departedOn: null,
            expectedArrivalOn: null,
            arrivedOn: null,
            pieces: 0,
            lines: [],
            packingLists: [],
          }
        : null,
    );
  }
}

const preview = (w: ReturnType<typeof packingListWorld>, ...args: Parameters<typeof submission>) =>
  new PreviewPackingListHandler(new ShipmentsSeen(new Set(["sh-1"])), w.analyser).execute(
    new PreviewPackingListQuery(submission(...args)),
  );

describe("PreviewPackingListHandler", () => {
  it("se confirme quand aucune ligne n'est en problème et qu'une au moins se charge", async () => {
    const w = packingListWorld();
    const view = await preview(w, "CTN;SKU;QTY\nC1;MUG;70\nC2;TEE-S;20\n");
    expect(view.confirmable).toBe(true);
    expect(view.columns).toEqual(COLUMNS);
    expect(view.rows.map(({ outcome }) => outcome)).toEqual(["matched", "matched"]);
    expect(view.rows[0]?.orders).toEqual([
      { reference: "PO-2000-0001", pieces: 60 },
      { reference: "PO-2000-0002", pieces: 10 },
    ]);
  });

  it("ne se confirme pas avec une seule ligne en problème, et la nomme", async () => {
    const w = packingListWorld();
    const view = await preview(w, "CTN;SKU;QTY\nC1;MUG;70\nC2;VASE;1\n");
    expect(view.confirmable).toBe(false);
    expect(view.rows[1]).toMatchObject({ line: 3, outcome: "problem", problem: "article_unknown" });
  });

  // `every` est vrai sur une liste vide : sans lignes chargées, rien à confirmer.
  it("ne se confirme pas quand tout est écarté", async () => {
    const w = packingListWorld();
    const corrections = [{ line: 2, discarded: true, sku: null, pieces: null, carton: null }];
    const view = await preview(w, "CTN;SKU;QTY\nC1;MUG;5\n", { corrections });
    expect(view.rows.map(({ outcome }) => outcome)).toEqual(["discarded"]);
    expect(view.confirmable).toBe(false);
  });

  it("sans colonnes désignées ni retenues, rend les en-têtes et aucune ligne, non confirmable", async () => {
    const w = packingListWorld();
    const view = await preview(w, "CTN;SKU;QTY\nC1;MUG;5\n", { columns: null });
    expect(view).toEqual({
      sheets: [],
      sheet: null,
      headerLine: 1,
      headerChoices: [{ line: 1, text: "CTN · SKU · QTY" }],
      headers: ["CTN", "SKU", "QTY"],
      columns: null,
      columnsProblem: null,
      rows: [],
      reductions: [],
      confirmable: false,
    });
  });

  it("n'écrit rien : ni fichier, ni liste, ni colonnes retenues, ni conteneur, ni journal", async () => {
    const w = packingListWorld();
    const before = w.shipments.rows.get("sh-1");
    await preview(w, "CTN;SKU;QTY\nC1;MUG;70\n");
    expect(w.bucket.objects.size).toBe(0);
    expect(w.lists.lists).toEqual([]);
    expect(w.layouts.kept.size).toBe(0);
    expect(w.shipments.rows.get("sh-1")).toEqual(before);
    expect(w.journal.types()).toEqual([]);
  });

  it("rend 404 pour un conteneur inconnu, et refuse un fichier illisible", async () => {
    const w = packingListWorld();
    await expect(
      preview(w, "CTN;SKU;QTY\nC1;MUG;5\n", { shipmentId: "sh-9" }),
    ).rejects.toBeInstanceOf(ShipmentNotFoundError);
    await expect(preview(w, "CTN;SKU;QTY\n")).rejects.toBeInstanceOf(UnreadablePackingListError);
  });
});
