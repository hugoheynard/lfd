import {
  dossierSelectionOf,
  dossierSelectionQuerySchema,
} from "../dossier-selection.query-schema.js";
import { DOSSIER_PARTS } from "../../domain/services/day-dossier-selection.js";

/** La forme de `?parts=&groups=&orders=` sur le dossier du jour. */
describe("dossierSelectionQuerySchema", () => {
  it("sans paramètre, rend le dossier entier", () => {
    const selection = dossierSelectionOf(dossierSelectionQuerySchema.parse({}));
    expect([...selection.parts]).toEqual([...DOSSIER_PARTS]);
    expect(selection.groups).toBe("all");
    expect(selection.orders).toBe("all");
  });

  it("lit les parties et les commandes en liste à virgules ou en paramètre répété", () => {
    const selection = dossierSelectionOf(
      dossierSelectionQuerySchema.parse({ parts: "orders, deliveryNotes", orders: ["a", "b,c"] }),
    );
    expect([...selection.parts]).toEqual(["orders", "deliveryNotes"]);
    expect(selection.orders).toEqual(new Set(["a", "b", "c"]));
  });

  it("ne découpe pas un libellé de rayon sur sa virgule", () => {
    const selection = dossierSelectionOf(
      dossierSelectionQuerySchema.parse({ groups: ["Pains, spéciaux", "Viennoiseries"] }),
    );
    expect(selection.groups).toEqual(new Set(["Pains, spéciaux", "Viennoiseries"]));
  });

  it("refuse une partie inconnue et une liste vide", () => {
    expect(dossierSelectionQuerySchema.safeParse({ parts: "cover,menu" }).success).toBe(false);
    expect(dossierSelectionQuerySchema.safeParse({ parts: "" }).success).toBe(false);
    expect(dossierSelectionQuerySchema.safeParse({ orders: " , " }).success).toBe(false);
    expect(dossierSelectionQuerySchema.safeParse({ groups: "" }).success).toBe(false);
  });

  it("lit les exemplaires par partie, et laisse les autres au défaut", () => {
    const selection = dossierSelectionOf(
      dossierSelectionQuerySchema.parse({ copies: "deliveryNotes:3, orders:2" }),
    );
    expect(selection.copies).toEqual({ deliveryNotes: 3, orders: 2 });
    expect(dossierSelectionOf(dossierSelectionQuerySchema.parse({})).copies).toBeUndefined();
  });

  it("refuse un nombre d'exemplaires hors de 1 à 5, une partie inconnue ou répétée", () => {
    for (const copies of [
      "orders:0",
      "orders:6",
      "orders:1.5",
      "menu:2",
      "orders",
      "orders:2,orders:3",
      "",
    ]) {
      expect(dossierSelectionQuerySchema.safeParse({ copies }).success).toBe(false);
    }
  });
});
