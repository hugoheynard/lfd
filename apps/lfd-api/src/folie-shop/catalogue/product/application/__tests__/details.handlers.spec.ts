import { InvalidParcelError } from "../../../shared/domain/shared-errors.js";
import {
  SetProductionReferenceCommand,
  SetProductionReferenceHandler,
} from "../../details/set-production-reference.js";
import {
  SetVariantBarcodeCommand,
  SetVariantBarcodeHandler,
} from "../../details/set-variant-barcode.js";
import {
  SetVariantPackageCommand,
  SetVariantPackageHandler,
} from "../../details/set-variant-package.js";
import {
  SetVariantPackagesCommand,
  SetVariantPackagesHandler,
} from "../../details/set-variant-packages.js";
import {
  SetVariantSupplierReferenceCommand,
  SetVariantSupplierReferenceHandler,
} from "../../details/set-variant-supplier-reference.js";
import { draft as draftProduct, tee } from "../../domain/entities/__tests__/product-fixtures.js";
import { GtinTakenError, InvalidGtinError } from "../../domain/errors/detail-errors.js";
import { ProductNotFoundError } from "../../domain/errors/product-errors.js";
import { ArchiveProductCommand, ArchiveProductHandler } from "../../lifecycle/archive-product.js";
import { DeleteProductCommand, DeleteProductHandler } from "../../lifecycle/delete-product.js";
import { VariantOfAnotherProductError } from "../../domain/errors/variant-errors.js";
import { colourIds, facts, sizeIds, AT } from "../../domain/entities/__tests__/product-fixtures.js";
import { productWorld, type ProductWorld } from "./product-doubles.js";

const BOX = { lengthMm: 300, widthMm: 250, heightMm: 20, weightGrams: 180 };
const EAN = "4006381333931";

/** Un t-shirt rangé avec deux déclinaisons, M / Noir (`v-1`) et S / Noir (`v-2`). */
function seeded(): ProductWorld {
  const world = productWorld();
  const product = tee(["Noir"]);
  ["M", "S"].forEach((code, index) =>
    product.addVariant(`v-${String(index + 1)}`, {
      sizeIds: sizeIds(code),
      colourIds: colourIds("Noir"),
      formatIds: [],
      priceCents: 2500,
      facts: facts(),
      at: AT,
    }),
  );
  world.products.seed(product);
  world.products.seed(draftProduct("mug-1", "FS-MUGMUG"));
  return world;
}

function packageHandler(world: ProductWorld) {
  return new SetVariantPackageHandler(
    world.products,
    world.sources,
    world.journal,
    world.uow,
    world.publication,
  );
}

function barcodeHandler(world: ProductWorld) {
  return new SetVariantBarcodeHandler(
    world.products,
    world.gtins,
    world.sources,
    world.journal,
    world.uow,
    world.publication,
  );
}

describe("SetVariantPackageHandler", () => {
  it("charge, écrit, journalise le colis avec les libellés d'axe ; null rend à la catégorie", async () => {
    const world = seeded();

    await packageHandler(world).execute(new SetVariantPackageCommand("prod-1", "v-1", BOX));
    await packageHandler(world).execute(new SetVariantPackageCommand("prod-1", "v-1", null));

    expect(world.calls.filter((call) => !call.startsWith("chart") && call !== "colours")).toEqual([
      "load:prod-1",
      "save:prod-1",
      "load:prod-1",
      "save:prod-1",
    ]);
    expect(world.journal.facts.map((fact) => fact.payload)).toEqual([
      expect.objectContaining({ sizeCode: "M", colour: "Noir", ...BOX }),
      expect.objectContaining({ lengthMm: null, weightGrams: null }),
    ]);
  });

  it("refuse un colis mal décrit avant d'ouvrir le produit ; rejoué, n'écrit rien", async () => {
    const world = seeded();
    const handler = packageHandler(world);

    await expect(
      handler.execute(new SetVariantPackageCommand("prod-1", "v-1", { ...BOX, weightGrams: 0 })),
    ).rejects.toThrow(InvalidParcelError);
    expect(world.calls).toEqual([]);
    await handler.execute(new SetVariantPackageCommand("prod-1", "v-1", BOX));
    await handler.execute(new SetVariantPackageCommand("prod-1", "v-1", BOX));
    expect(world.products.saves).toBe(1);
    expect(world.journal.facts).toHaveLength(1);
  });
});

describe("SetVariantPackagesHandler", () => {
  it("un fait par déclinaison ; une étrangère fait tout refuser sans écrire", async () => {
    const world = seeded();
    const handler = new SetVariantPackagesHandler(
      world.products,
      world.sources,
      world.journal,
      world.uow,
      world.publication,
    );

    await expect(
      handler.execute(new SetVariantPackagesCommand("prod-1", ["v-1", "v-default"], BOX)),
    ).rejects.toThrow(VariantOfAnotherProductError);
    expect(world.products.saves).toBe(0);

    await handler.execute(new SetVariantPackagesCommand("prod-1", ["v-1", "v-2"], BOX));

    expect(world.journal.types()).toEqual([
      "folie_shop_variant.package_changed",
      "folie_shop_variant.package_changed",
    ]);
    expect(world.journal.facts.map((fact) => fact.payload["subjectLabel"])).toEqual(
      world.products.rows.get("prod-1")?.variants.map((variant) => variant.sku),
    );
  });
});

describe("SetVariantBarcodeHandler", () => {
  it("demande au port qui porte le code, dans la transaction, après le produit", async () => {
    const world = seeded();

    await barcodeHandler(world).execute(new SetVariantBarcodeCommand("prod-1", "v-1", EAN));

    expect(world.calls.slice(0, 3)).toEqual([
      "load:prod-1",
      "gtin:04006381333931",
      "chart:chart-adult",
    ]);
    expect(world.journal.facts[0]).toMatchObject({
      type: "folie_shop_variant.barcode_changed",
      payload: { from: null, to: EAN, product: "T-shirt Folie" },
    });
  });

  it("refuse en 409 un code porté par un autre produit, en le nommant ; rien n'est écrit", async () => {
    const world = seeded();
    await barcodeHandler(world).execute(new SetVariantBarcodeCommand("mug-1", "v-default", EAN));
    const saves = world.products.saves;

    await expect(
      barcodeHandler(world).execute(new SetVariantBarcodeCommand("prod-1", "v-2", EAN)),
    ).rejects.toThrow(GtinTakenError);
    await expect(
      barcodeHandler(world).execute(new SetVariantBarcodeCommand("prod-1", "v-2", EAN)),
    ).rejects.toThrow(/FS-MUGMUG-01/u);
    expect(world.products.saves).toBe(saves);
  });

  it("refuse une clé fausse avant d'ouvrir le produit ; null efface et journalise l'ancien", async () => {
    const world = seeded();
    const handler = barcodeHandler(world);

    await expect(
      handler.execute(new SetVariantBarcodeCommand("prod-1", "v-1", "4006381333932")),
    ).rejects.toThrow(InvalidGtinError);
    expect(world.calls).toEqual([]);
    await handler.execute(new SetVariantBarcodeCommand("prod-1", "v-1", EAN));
    await handler.execute(new SetVariantBarcodeCommand("prod-1", "v-1", null));
    expect(world.journal.facts.at(-1)?.payload).toMatchObject({ from: EAN, to: null });
  });
});

describe("SetVariantSupplierReferenceHandler", () => {
  it("journalise le fournisseur et la référence, puis leur effacement", async () => {
    const world = seeded();
    const handler = new SetVariantSupplierReferenceHandler(
      world.products,
      world.sources,
      world.journal,
      world.uow,
      world.publication,
    );

    await handler.execute(
      new SetVariantSupplierReferenceCommand("prod-1", "v-2", {
        supplier: " Stanley/Stella ",
        reference: "STTU169",
      }),
    );
    await handler.execute(new SetVariantSupplierReferenceCommand("prod-1", "v-2", null));

    expect(world.journal.facts.map((fact) => fact.payload)).toEqual([
      expect.objectContaining({ supplier: "Stanley/Stella", supplierReference: "STTU169" }),
      expect.objectContaining({ supplier: null, supplierReference: null }),
    ]);
  });
});

describe("SetProductionReferenceHandler", () => {
  it("un fait de produit avec la catégorie ; la même renvoyée n'écrit rien ; 404 sur un inconnu", async () => {
    const world = seeded();
    const handler = new SetProductionReferenceHandler(
      world.products,
      world.journal,
      world.uow,
      world.publication,
    );
    const reference = { reference: "TS-01", workshop: "Atelier Nord" };

    await handler.execute(new SetProductionReferenceCommand("prod-1", reference));
    await handler.execute(new SetProductionReferenceCommand("prod-1", reference));

    expect(world.products.saves).toBe(1);
    expect(world.journal.facts).toEqual([
      expect.objectContaining({
        type: "folie_shop_product.production_reference_changed",
        subjectType: "folie_shop_product",
        payload: {
          subjectLabel: "T-shirt Folie",
          categoryId: "cat-tees",
          productionReference: "TS-01",
          workshop: "Atelier Nord",
        },
      }),
    ]);
    await expect(handler.execute(new SetProductionReferenceCommand("nope", null))).rejects.toThrow(
      ProductNotFoundError,
    );
  });
});

describe("DeleteProductHandler — les codes-barres libérés", () => {
  it("le fait cite les SKU libérés ; le code se repose ensuite sur un autre produit", async () => {
    const world = seeded();
    await barcodeHandler(world).execute(new SetVariantBarcodeCommand("prod-1", "v-1", EAN));
    await new ArchiveProductHandler(
      world.products,
      world.journal,
      world.uow,
      world.publication,
    ).execute(new ArchiveProductCommand("prod-1"));

    await new DeleteProductHandler(
      world.products,
      world.journal,
      world.uow,
      world.publication,
    ).execute(new DeleteProductCommand("prod-1"));

    const skus = world.products.rows.get("prod-1")?.variants.map((variant) => variant.sku);
    expect(world.journal.facts.at(-1)).toMatchObject({
      type: "folie_shop_product.deleted",
      payload: { releasedSkus: skus },
    });
    await barcodeHandler(world).execute(new SetVariantBarcodeCommand("mug-1", "v-default", EAN));
    expect(world.journal.facts.at(-1)?.payload).toMatchObject({ to: EAN });
  });
});
