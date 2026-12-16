import { imputeToLines, type Counted, type ImputableLine } from "../receipt-imputation.js";

const line = (id: string, expected: number, cartonPieces = 0, sku = "MUG"): ImputableLine => ({
  id,
  sku,
  expected,
  cartonPieces,
});
const impute = (lines: readonly ImputableLine[], good: number, damaged = 0) => {
  const result = imputeToLines(lines, new Map([["MUG", { good, damaged }]]));
  return lines.map(({ id }): Counted | undefined => result.get(id));
};

describe("l'imputation du compté aux lignes", () => {
  it("remplit chaque ligne jusqu'à son attendu, dans l'ordre des commandes", () => {
    expect(impute([line("a", 10), line("b", 5)], 12)).toEqual([
      { good: 10, damaged: 0 },
      { good: 2, damaged: 0 },
    ]);
  });

  it("le surplus va à la dernière ligne", () => {
    expect(impute([line("a", 10), line("b", 5)], 18)).toEqual([
      { good: 10, damaged: 0 },
      { good: 8, damaged: 0 },
    ]);
  });

  it("un carton va à sa ligne, même si une commande plus ancienne attend", () => {
    expect(impute([line("a", 10), line("b", 10, 10)], 13)).toEqual([
      { good: 3, damaged: 0 },
      { good: 10, damaged: 0 },
    ]);
  });

  it("un carton au-delà de l'attendu reste à sa ligne", () => {
    expect(impute([line("a", 4, 6), line("b", 10)], 8)).toEqual([
      { good: 6, damaged: 0 },
      { good: 2, damaged: 0 },
    ]);
  });

  it("une correction sous les cartons fait céder les dernières lignes", () => {
    expect(impute([line("a", 10, 10), line("b", 10, 10)], 15)).toEqual([
      { good: 10, damaged: 0 },
      { good: 5, damaged: 0 },
    ]);
  });

  it("l'abîmé se lit des dernières lignes vers les premières", () => {
    expect(impute([line("a", 10), line("b", 5)], 8, 7)).toEqual([
      { good: 8, damaged: 2 },
      { good: 0, damaged: 5 },
    ]);
  });

  it("chaque SKU a sa propre file, et un SKU sans ligne n'en reçoit pas", () => {
    const lines = [line("a", 2), line("t", 3, 0, "TEE")];
    const counts = new Map([
      ["TEE", { good: 3, damaged: 0 }],
      ["CAP", { good: 9, damaged: 0 }],
    ]);
    expect([...imputeToLines(lines, counts)]).toEqual([
      ["a", { good: 0, damaged: 0 }],
      ["t", { good: 3, damaged: 0 }],
    ]);
  });

  it("ne perd ni n'invente aucune pièce", () => {
    const lines = [line("a", 3, 2), line("b", 0, 0), line("c", 7, 9), line("d", 4, 1)];
    for (let good = 0; good <= 25; good += 1) {
      for (const damaged of [0, 1, 6]) {
        const parts = impute(lines, good, damaged);
        expect(parts.reduce((sum, part) => sum + (part?.good ?? 0), 0)).toBe(good);
        expect(parts.reduce((sum, part) => sum + (part?.damaged ?? 0), 0)).toBe(damaged);
      }
    }
  });
});

describe("l'imputation du compté aux lignes, aux bornes", () => {
  it("rien de compté, ou aucune ligne : rien à imputer", () => {
    expect(impute([line("a", 10), line("b", 5)], 0)).toEqual([
      { good: 0, damaged: 0 },
      { good: 0, damaged: 0 },
    ]);
    expect(imputeToLines([], new Map([["MUG", { good: 4, damaged: 1 }]])).size).toBe(0);
  });

  it("une ligne rattachée, attendue à zéro, ne reçoit que le surplus de la dernière", () => {
    expect(impute([line("a", 5), line("attached", 0)], 8)).toEqual([
      { good: 5, damaged: 0 },
      { good: 3, damaged: 0 },
    ]);
  });

  it("le surplus abîmé suit le surplus : la dernière ligne le porte", () => {
    expect(impute([line("a", 10), line("b", 5)], 20, 3)).toEqual([
      { good: 10, damaged: 0 },
      { good: 10, damaged: 3 },
    ]);
  });

  /** Casser une pièce ne la change pas de commande : seul le partage bon / abîmé de chaque ligne bouge. */
  it("l'état d'une pièce ne déplace jamais la commande qui la reçoit", () => {
    const lines = [line("a", 3, 2), line("b", 0), line("c", 7, 9), line("d", 4, 1)];
    for (let total = 0; total <= 25; total += 1) {
      const together = impute(lines, total);
      for (let damaged = 0; damaged <= Math.min(total, 8); damaged += 1) {
        const split = impute(lines, total - damaged, damaged);
        expect(split.map((part) => (part?.good ?? 0) + (part?.damaged ?? 0))).toEqual(
          together.map((part) => part?.good ?? 0),
        );
      }
    }
  });
});
