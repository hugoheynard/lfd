import { splitLateCost } from "../late-cost.js";
import { enteredLine, enteredReceipt } from "./revaluation-fixtures.js";

const total = (split: ReturnType<typeof splitLateCost>) =>
  split.lines.reduce((sum, line) => sum + line.amountMillicents, split.unallocatedMillicents);

describe("splitLateCost — un frais connu après la réception", () => {
  const receipt = enteredReceipt([
    enteredLine({ orderItemId: "i1", sku: "SKU-A", pieces: 7, goodsMillicents: 2_151_957n }),
    enteredLine({ orderItemId: "i2", sku: "SKU-A", pieces: 9, goodsMillicents: 3_780_465n }),
    enteredLine({ orderItemId: "i3", sku: "SKU-B", pieces: 13, goodsMillicents: 15_892_246n }),
  ]);

  it.each(["value", "pieces"] as const)(
    "à la clé « %s », la somme redonne le frais",
    (allocation) => {
      expect(total(splitLateCost(receipt, { amountCents: 10_001, allocation }))).toBe(10_001_000n);
    },
  );

  it("réunit les lignes d'un SKU et mesure sa fraction sur toutes ses pièces reçues", () => {
    const { lines } = splitLateCost(receipt, { amountCents: 2_900, allocation: "pieces" });
    expect(lines).toMatchObject([
      { itemRef: "SKU-A", quantity: 16, amountMillicents: 1_600_000n, reason: "revaluation" },
      { itemRef: "SKU-B", quantity: 13, amountMillicents: 1_300_000n },
    ]);
  });

  it("des marchandises gratuites prennent le frais au nombre de pièces", () => {
    const free = enteredReceipt([
      enteredLine({ sku: "SKU-A", pieces: 1, goodsMillicents: 0n }),
      enteredLine({ sku: "SKU-B", pieces: 3, goodsMillicents: 0n }),
    ]);
    const { lines } = splitLateCost(free, { amountCents: 4, allocation: "value" });
    expect(lines.map((line) => line.amountMillicents)).toEqual([1_000n, 3_000n]);
  });

  it("rien que du hors commande : personne ne porte le frais, et il n'est pas perdu", () => {
    expect(splitLateCost(enteredReceipt([]), { amountCents: 5, allocation: "value" })).toEqual({
      lines: [],
      unallocatedMillicents: 5_000n,
    });
  });
});
