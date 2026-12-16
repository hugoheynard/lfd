import { stockDocumentReference } from "../stock-document-reference.js";

describe("stockDocumentReference", () => {
  it("une suite par pièce, sur quatre chiffres au moins", () => {
    expect(stockDocumentReference("count", 2000, 1)).toBe("INV-2000-0001");
    expect(stockDocumentReference("write_off", 2000, 12_345)).toBe("PER-2000-12345");
    expect(stockDocumentReference("supplier_return", 2000, 7)).toBe("RF-2000-0007");
  });
});
