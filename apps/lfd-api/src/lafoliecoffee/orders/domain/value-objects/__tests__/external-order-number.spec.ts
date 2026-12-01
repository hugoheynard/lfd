import { InvalidExternalOrderNumberError } from "../../errors/external-order-number-errors.js";
import { ExternalOrderNumber } from "../external-order-number.js";

describe("ExternalOrderNumber — la référence du bon de commande du client", () => {
  it("garde la référence d'un logiciel d'achats telle qu'il l'émet", () => {
    expect(ExternalOrderNumber.entered("PO-2026-0778")?.value).toBe("PO-2026-0778");
    expect(ExternalOrderNumber.entered("BC 2026/0042 · Chalet A")?.value).toBe(
      "BC 2026/0042 · Chalet A",
    );
  });

  it("rogne les espaces de tête et de queue", () => {
    expect(ExternalOrderNumber.entered("  PO-778 \t")?.value).toBe("PO-778");
  });

  it("absente, vide ou blanche : pas de référence", () => {
    expect(ExternalOrderNumber.entered(undefined)).toBeNull();
    expect(ExternalOrderNumber.entered(null)).toBeNull();
    expect(ExternalOrderNumber.entered("   ")).toBeNull();
    expect(ExternalOrderNumber.stored(null)).toBeNull();
  });

  it("50 caractères passent, 51 sont refusés", () => {
    expect(ExternalOrderNumber.entered("A".repeat(50))?.value).toHaveLength(50);
    expect(() => ExternalOrderNumber.entered("A".repeat(51))).toThrow(
      InvalidExternalOrderNumberError,
    );
    expect(() => ExternalOrderNumber.entered("A".repeat(51))).toThrow(/au plus 50 caractères/u);
  });

  it("les espaces rognés ne comptent pas dans la longueur", () => {
    expect(ExternalOrderNumber.entered(` ${"A".repeat(50)} `)?.value).toHaveLength(50);
  });

  it("refuse un retour à la ligne collé au milieu, ou tout caractère de contrôle", () => {
    expect(() => ExternalOrderNumber.entered("PO-\n778")).toThrow(/n'est pas imprimable/u);
    expect(() => ExternalOrderNumber.entered("PO-\r778")).toThrow(InvalidExternalOrderNumberError);
    expect(() => ExternalOrderNumber.entered("PO\u0007778")).toThrow(
      InvalidExternalOrderNumberError,
    );
  });

  it("compare la valeur", () => {
    const a = ExternalOrderNumber.entered("PO-778");
    expect(a?.sameAs(ExternalOrderNumber.entered(" PO-778 "))).toBe(true);
    expect(a?.sameAs(ExternalOrderNumber.entered("PO-779"))).toBe(false);
    expect(a?.sameAs(null)).toBe(false);
  });
});
