import { isBatchDepositable } from "../collection-batch-depositability.js";

describe("isBatchDepositable — le lot partirait-il tel quel ?", () => {
  it("une ligne au moins : oui", () => {
    expect(isBatchDepositable(1)).toBe(true);
  });

  it("aucune ligne : non", () => {
    expect(isBatchDepositable(0)).toBe(false);
  });
});
