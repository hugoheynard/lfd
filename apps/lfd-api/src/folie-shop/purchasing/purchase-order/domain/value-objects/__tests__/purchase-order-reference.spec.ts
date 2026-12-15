import { purchaseOrderReference } from "../purchase-order-reference.js";

describe("purchaseOrderReference", () => {
  it("écrit le numéro sur quatre chiffres", () => {
    expect(purchaseOrderReference(2030, 1)).toBe("PO-2030-0001");
  });

  it("ne tronque pas un numéro qui dépasse quatre chiffres", () => {
    expect(purchaseOrderReference(2030, 12345)).toBe("PO-2030-12345");
  });
});

// La base refuse une référence qui ne suit pas `^PO-[0-9]{4}-[0-9]{4,}$` : le
// numéro n'est jamais plus court que quatre chiffres, et le passage de 9999 à
// 10000 ne casse ni le format ni l'ordre d'écriture.
describe("purchaseOrderReference, aux frontières du numéro", () => {
  it.each([1, 9, 10, 999, 9999, 10_000, 99_999])(
    "écrit le numéro %s dans le format de la base",
    (n) => {
      expect(purchaseOrderReference(2030, n)).toMatch(/^PO-[0-9]{4}-[0-9]{4,}$/);
    },
  );

  it("passe de 9999 à 10000 sans perdre un chiffre", () => {
    expect(purchaseOrderReference(2030, 9999)).toBe("PO-2030-9999");
    expect(purchaseOrderReference(2030, 10_000)).toBe("PO-2030-10000");
  });
});
