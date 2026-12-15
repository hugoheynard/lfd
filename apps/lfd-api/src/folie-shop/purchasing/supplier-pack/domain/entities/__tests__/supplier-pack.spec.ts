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
    supplier.archive([]);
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
