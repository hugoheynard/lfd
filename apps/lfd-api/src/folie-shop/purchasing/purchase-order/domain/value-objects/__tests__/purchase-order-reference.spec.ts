import { purchaseOrderReference } from "../purchase-order-reference.js";

describe("purchaseOrderReference", () => {
  it("écrit le numéro sur quatre chiffres", () => {
    expect(purchaseOrderReference(2030, 1)).toBe("PO-2030-0001");
  });

  it("ne tronque pas un numéro qui dépasse quatre chiffres", () => {
    expect(purchaseOrderReference(2030, 12345)).toBe("PO-2030-12345");
  });
});
