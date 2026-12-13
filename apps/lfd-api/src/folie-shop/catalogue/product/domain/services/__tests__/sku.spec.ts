import { ProductCodeExhaustedError } from "../../errors/product-errors.js";
import { ProductCodeAvailability } from "../../ports/product-code-availability.js";
import { proposeProductCode, variantSku } from "../sku.js";

/** Les racines prises, en mémoire. */
class TakenCodes extends ProductCodeAvailability {
  readonly asked: string[] = [];

  constructor(private readonly taken: ReadonlySet<string>) {
    super();
  }

  isTaken(code: string): Promise<boolean> {
    this.asked.push(code);
    return Promise.resolve(this.taken.has(code));
  }
}

const ULID = "01K7M3ABCDEFGHJKMNPQ7SV9QT";

describe("variantSku", () => {
  it("racine, code de taille réduit et rang sur deux chiffres", () => {
    expect(variantSku("FS-K7M3QT", 3, "M")).toBe("FS-K7M3QT-M-03");
    expect(variantSku("FS-K7M3QT", 12, "3 mois")).toBe("FS-K7M3QT-3MOIS-12");
    expect(variantSku("FS-K7M3QT", 7, "Écru-é")).toBe("FS-K7M3QT-ECRUE-07");
  });

  it("sans taille, ou d'un code sans lettre ni chiffre, la racine et le rang", () => {
    expect(variantSku("FS-K7M3QT", 1, null)).toBe("FS-K7M3QT-01");
    expect(variantSku("FS-K7M3QT", 1, "--")).toBe("FS-K7M3QT-01");
  });

  it("un code de taille ne garde que lettres et chiffres, en majuscules", () => {
    expect(variantSku("FS-K7M3QT", 1, "S/M")).toBe("FS-K7M3QT-SM-01");
    expect(variantSku("FS-K7M3QT", 1, "  xl ")).toBe("FS-K7M3QT-XL-01");
    expect(variantSku("FS-K7M3QT", 1, "Ñandú")).toBe("FS-K7M3QT-NANDU-01");
  });

  it("le rang déborde sur trois puis quatre chiffres sans se tronquer", () => {
    expect(variantSku("FS-K7M3QT", 99, "M")).toBe("FS-K7M3QT-M-99");
    expect(variantSku("FS-K7M3QT", 100, "M")).toBe("FS-K7M3QT-M-100");
    expect(variantSku("FS-K7M3QT", 1000, null)).toBe("FS-K7M3QT-1000");
  });

  it("deux rangs différents ne donnent jamais le même SKU", () => {
    const skus = Array.from({ length: 120 }, (_, n) => variantSku("FS-K7M3QT", n + 1, "M"));

    expect(new Set(skus).size).toBe(120);
  });
});

describe("proposeProductCode", () => {
  it("dérive la racine de l'identifiant : le même identifiant, la même racine", async () => {
    const first = await proposeProductCode(ULID, new TakenCodes(new Set()));

    expect(first).toMatch(/^FS-[A-Z2-9]{6}$/u);
    expect(await proposeProductCode(ULID, new TakenCodes(new Set()))).toBe(first);
  });

  it("une racine prise se règle par un suffixe, jamais par une autre racine", async () => {
    const base = await proposeProductCode(ULID, new TakenCodes(new Set()));
    const codes = new TakenCodes(new Set([base, `${base}2`]));

    expect(await proposeProductCode(ULID, codes)).toBe(`${base}3`);
    expect(codes.asked).toEqual([base, `${base}2`, `${base}3`]);
  });

  it("le dernier suffixe permis est le neuvième ; une racine libre entre deux prises est reprise", async () => {
    const base = await proposeProductCode(ULID, new TakenCodes(new Set()));
    const upToEight = new Set([
      base,
      ...Array.from({ length: 7 }, (_, n) => `${base}${String(n + 2)}`),
    ]);
    const gap = new TakenCodes(new Set([base, `${base}3`]));

    expect(await proposeProductCode(ULID, new TakenCodes(upToEight))).toBe(`${base}9`);
    expect(await proposeProductCode(ULID, gap)).toBe(`${base}2`);
    expect(gap.asked).toEqual([base, `${base}2`]);
  });

  it("échoue franchement quand tous les suffixes sont pris", async () => {
    const base = await proposeProductCode(ULID, new TakenCodes(new Set()));
    const all = new Set([base, ...Array.from({ length: 9 }, (_, n) => `${base}${String(n + 1)}`)]);

    await expect(proposeProductCode(ULID, new TakenCodes(all))).rejects.toThrow(
      ProductCodeExhaustedError,
    );
  });
});
