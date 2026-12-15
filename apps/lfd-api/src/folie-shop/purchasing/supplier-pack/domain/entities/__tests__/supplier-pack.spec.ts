import {
  DiscontinuedSkuError,
  UnknownSkuError,
} from "../../../../shared/domain/purchasing-shared-errors.js";
import { declaredSupplier } from "../../../../supplier/domain/entities/__tests__/supplier-fixtures.js";
import { SupplierArchivedError } from "../../../../supplier/domain/errors/supplier-errors.js";
import {
  InvalidPackBarcodeError,
  InvalidPackContentError,
  InvalidPackReferenceError,
  SupplierPackArchivedError,
} from "../../errors/supplier-pack-errors.js";
import { SupplierPack, type PackDeclaration } from "../supplier-pack.js";

const ACTIVE = { active: true };

function declaration(overrides: Partial<PackDeclaration> = {}): PackDeclaration {
  return {
    id: "pk-1",
    supplier: declaredSupplier(),
    reference: "ASSORT-TEE-NOIR",
    barcode: null,
    lines: [
      { sku: "TEE-S", pieces: 1 },
      { sku: "TEE-M", pieces: 2 },
      { sku: "TEE-L", pieces: 2 },
    ],
    standings: new Map([
      ["TEE-S", ACTIVE],
      ["TEE-M", ACTIVE],
      ["TEE-L", ACTIVE],
    ]),
    ...overrides,
  };
}

describe("SupplierPack.declare", () => {
  it("déclare un assortiment, et compte ses pièces", () => {
    const pack = SupplierPack.declare(declaration());
    expect(pack.piecesPerPack).toBe(5);
    expect(pack.toPersistence()).toMatchObject({
      supplierId: "sup-1",
      status: "active",
      barcode: null,
    });
  });

  it("garde le code-barres du carton", () => {
    expect(SupplierPack.declare(declaration({ barcode: " 0123456789012 " })).barcode).toBe(
      "0123456789012",
    );
  });

  it.each([
    ["sans ligne", { lines: [] }, InvalidPackContentError],
    [
      "deux fois le même SKU",
      {
        lines: [
          { sku: "TEE-S", pieces: 1 },
          { sku: "TEE-S", pieces: 1 },
        ],
      },
      InvalidPackContentError,
    ],
    ["une quantité nulle", { lines: [{ sku: "TEE-S", pieces: 0 }] }, InvalidPackContentError],
    [
      "une quantité fractionnaire",
      { lines: [{ sku: "TEE-S", pieces: 1.5 }] },
      InvalidPackContentError,
    ],
    ["sans référence", { reference: "  " }, InvalidPackReferenceError],
    ["un code-barres avec une espace", { barcode: "012 345" }, InvalidPackBarcodeError],
  ])("refuse un carton %s", (_case, overrides, error) => {
    expect(() => SupplierPack.declare(declaration(overrides))).toThrow(error);
  });

  it("refuse un SKU inconnu du catalogue, ou arrêté", () => {
    expect(() =>
      SupplierPack.declare(declaration({ lines: [{ sku: "INCONNU", pieces: 1 }] })),
    ).toThrow(UnknownSkuError);
    expect(() =>
      SupplierPack.declare(
        declaration({
          standings: new Map([["TEE-S", { active: false }]]),
          lines: [{ sku: "TEE-S", pieces: 1 }],
        }),
      ),
    ).toThrow(DiscontinuedSkuError);
  });

  it("refuse le carton d'un fournisseur archivé", () => {
    const supplier = declaredSupplier();
    supplier.archive([], [], []);
    expect(() => SupplierPack.declare(declaration({ supplier }))).toThrow(SupplierArchivedError);
  });
});

describe("SupplierPack.archive", () => {
  it("archive une fois, puis il ne se commande plus", () => {
    const pack = SupplierPack.declare(declaration());
    expect(pack.archive()).toBe(true);
    expect(pack.archive()).toBe(false);
    expect(() => pack.assertActive()).toThrow(SupplierPackArchivedError);
  });
});

describe("les bornes d'un carton", () => {
  const manyLines = (count: number) =>
    Array.from({ length: count }, (_, index) => ({ sku: `SKU-${index}`, pieces: 1 }));
  const standingsOf = (lines: readonly { sku: string }[]) =>
    new Map(lines.map((line) => [line.sku, ACTIVE]));

  it("accepte 200 lignes et 10 000 pièces sur une ligne, refuse la suivante", () => {
    const lines = manyLines(200);
    expect(
      SupplierPack.declare(declaration({ lines, standings: standingsOf(lines) })).piecesPerPack,
    ).toBe(200);
    const tooMany = manyLines(201);
    expect(() =>
      SupplierPack.declare(declaration({ lines: tooMany, standings: standingsOf(tooMany) })),
    ).toThrow(InvalidPackContentError);
    const full = [{ sku: "TEE-S", pieces: 10_000 }];
    expect(SupplierPack.declare(declaration({ lines: full })).piecesPerPack).toBe(10_000);
    expect(() =>
      SupplierPack.declare(declaration({ lines: [{ sku: "TEE-S", pieces: 10_001 }] })),
    ).toThrow(InvalidPackContentError);
  });

  it("accepte 64 caractères de référence et de code-barres, refuse le 65e", () => {
    expect(
      SupplierPack.declare(declaration({ reference: "r".repeat(64), barcode: "b".repeat(64) })),
    ).toBeInstanceOf(SupplierPack);
    expect(() => SupplierPack.declare(declaration({ reference: "r".repeat(65) }))).toThrow(
      InvalidPackReferenceError,
    );
    expect(() => SupplierPack.declare(declaration({ barcode: "b".repeat(65) }))).toThrow(
      InvalidPackBarcodeError,
    );
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, -3])("refuse %s pièces", (pieces) => {
    expect(() => SupplierPack.declare(declaration({ lines: [{ sku: "TEE-S", pieces }] }))).toThrow(
      InvalidPackContentError,
    );
  });
});

describe("le code-barres : rien déclaré, vide, une valeur", () => {
  it("lit le vide et les espaces comme l'absence, jamais comme une valeur", () => {
    expect(SupplierPack.declare(declaration({ barcode: null })).barcode).toBeNull();
    expect(SupplierPack.declare(declaration({ barcode: "" })).barcode).toBeNull();
    expect(SupplierPack.declare(declaration({ barcode: "   " })).barcode).toBeNull();
  });
});

describe("le contenu d'un carton", () => {
  // Les SKU se comparent APRÈS nettoyage : « TEE-S » et « TEE-S » avec une espace sont le même.
  it("voit un doublon sous les espaces, et range le SKU nettoyé", () => {
    expect(() =>
      SupplierPack.declare(
        declaration({
          lines: [
            { sku: "TEE-S", pieces: 1 },
            { sku: " TEE-S ", pieces: 1 },
          ],
        }),
      ),
    ).toThrow(InvalidPackContentError);
    const pack = SupplierPack.declare(declaration({ lines: [{ sku: " TEE-M ", pieces: 2 }] }));
    expect(pack.lines).toEqual([{ sku: "TEE-M", pieces: 2 }]);
  });

  it("garde son contenu en l'archivant, et le rend à l'identique à la relecture", () => {
    const pack = SupplierPack.declare(declaration());
    const lines = [...pack.lines];
    pack.archive();
    expect(pack.lines).toEqual(lines);
    const snapshot = pack.toPersistence();
    expect(SupplierPack.rehydrate(snapshot).toPersistence()).toEqual(snapshot);
  });

  it("revalide à la relecture : une ligne rangée sans pièces est refusée", () => {
    const snapshot = SupplierPack.declare(declaration()).toPersistence();
    expect(() => SupplierPack.rehydrate({ ...snapshot, lines: [] })).toThrow(
      InvalidPackContentError,
    );
    expect(() =>
      SupplierPack.rehydrate({ ...snapshot, lines: [{ sku: "TEE-S", pieces: 0 }] }),
    ).toThrow(InvalidPackContentError);
  });

  it("relit un carton archivé comme archivé", () => {
    const pack = SupplierPack.declare(declaration());
    pack.archive();
    const read = SupplierPack.rehydrate(pack.toPersistence());
    expect(read.status).toBe("archived");
    expect(() => read.assertActive()).toThrow(SupplierPackArchivedError);
  });
});
