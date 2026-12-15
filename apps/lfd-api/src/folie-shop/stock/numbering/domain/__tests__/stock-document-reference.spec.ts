import { stockDocumentReference } from "../stock-document-reference.js";

describe("stockDocumentReference", () => {
  it("une suite par pièce, sur quatre chiffres au moins", () => {
    expect(stockDocumentReference("count", 2000, 1)).toBe("INV-2000-0001");
    expect(stockDocumentReference("write_off", 2000, 12_345)).toBe("PER-2000-12345");
  });
});
