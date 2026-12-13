import { SetProductFitCommand, SetProductFitHandler } from "../../garment/set-product-fit.js";
import {
  SetProductGarmentCommand,
  SetProductGarmentHandler,
} from "../../garment/set-product-garment.js";
import { GetGarmentVocabularyHandler } from "../../garment/get-garment-vocabulary.js";
import { SetColourMediaCommand, SetColourMediaHandler } from "../../media/set-colour-media.js";
import {
  SetProductGalleryCommand,
  SetProductGalleryHandler,
} from "../../media/set-product-gallery.js";
import {
  AT,
  colourIds,
  facts,
  sizeIds,
  tee,
} from "../../domain/entities/__tests__/product-fixtures.js";
import {
  InvalidCompositionError,
  ModelSizeNotUsableError,
} from "../../domain/errors/garment-errors.js";
import {
  ColourNotOnProductError,
  UnknownProductImageError,
} from "../../domain/errors/media-errors.js";
import { ProductArchivedError } from "../../domain/errors/product-errors.js";
import { InMemoryImageLibrary } from "./presentation-doubles.js";
import { productWorld, type ProductWorld } from "./product-doubles.js";

const IMAGE = "https://media.test/noir-face.webp";
const BACK = "https://media.test/noir-dos.webp";

const TRACE = {
  weavingCountry: "pt",
  dyeingCountry: null,
  makingCountry: "FR",
  recycledPercent: 20,
};

/** Un t-shirt Noir / Vert rangé, avec M / Noir. */
function seeded() {
  const world = productWorld();
  const product = tee(["Noir", "Vert"]);
  product.addVariant("v-1", {
    sizeIds: sizeIds("M"),
    colourIds: colourIds("Noir"),
    formatIds: [],
    priceCents: 2500,
    facts: facts(),
    at: AT,
  });
  world.products.seed(product);
  const library = new InMemoryImageLibrary(world.calls);
  library.deposited.add(IMAGE).add(BACK);
  return { ...world, library };
}

const garmentHandler = (world: ProductWorld) =>
  new SetProductGarmentHandler(world.products, world.journal, world.uow, world.publication);

describe("SetProductGarmentHandler", () => {
  it("écrit la fiche et journalise l'étiquette en clair, codes et libellés", async () => {
    const world = seeded();

    await garmentHandler(world).execute(
      new SetProductGarmentCommand(
        "prod-1",
        [
          { fibre: "elastane", percent: 5 },
          { fibre: "cotton", percent: 95 },
        ],
        ["do_not_tumble_dry", "wash_30"],
        TRACE,
      ),
    );

    expect(world.calls).toEqual(["load:prod-1", "save:prod-1"]);
    expect(world.journal.types()).toEqual(["folie_shop_product.garment_changed"]);
    expect(world.journal.facts[0]).toMatchObject({
      subjectId: "prod-1",
      payload: {
        subjectLabel: "T-shirt Folie",
        categoryId: "cat-tees",
        composition: "95 % coton, 5 % élasthanne",
        fibres: ["cotton", "elastane"],
        percents: [95, 5],
        careInstructions: ["wash_30", "do_not_tumble_dry"],
        care: ["lavage à 30 °C", "ne pas sécher en tambour"],
        weavingCountry: "PT",
        weavingCountryName: "Portugal",
        dyeingCountry: null,
        makingCountryName: "France",
        recycledPercent: 20,
      },
    });
  });

  it("refuse une composition fausse avant d'ouvrir le produit ; rejouée, la fiche ne s'écrit pas", async () => {
    const world = seeded();
    const handler = garmentHandler(world);

    await expect(
      handler.execute(
        new SetProductGarmentCommand("prod-1", [{ fibre: "cotton", percent: 99 }], [], null),
      ),
    ).rejects.toThrow(InvalidCompositionError);
    expect(world.calls).toEqual([]);

    const command = new SetProductGarmentCommand("prod-1", null, ["wash_40"], null);
    await handler.execute(command);
    await handler.execute(command);
    expect(world.products.saves).toBe(1);
    expect(world.journal.facts).toHaveLength(1);
    expect(world.journal.facts[0]?.payload).toMatchObject({ composition: null, fibres: [] });
  });

  it("refuse un produit archivé, sans rien écrire", async () => {
    const world = seeded();
    const product = tee();
    product.archive();
    world.products.seed(product);

    await expect(
      garmentHandler(world).execute(new SetProductGarmentCommand("prod-1", null, [], null)),
    ).rejects.toThrow(ProductArchivedError);
    expect(world.products.saves).toBe(0);
  });
});

describe("SetProductFitHandler", () => {
  const handler = (world: ProductWorld) =>
    new SetProductFitHandler(
      world.products,
      world.sources,
      world.journal,
      world.uow,
      world.publication,
    );

  it("lit la grille du produit, pose la coupe et dit la taille du mannequin par son code", async () => {
    const world = seeded();

    await handler(world).execute(
      new SetProductFitCommand("prod-1", "oversized", { sizeId: "size-L", heightCm: 188 }),
    );

    expect(world.calls).toEqual(["load:prod-1", "chart:chart-adult", "save:prod-1"]);
    expect(world.journal.facts[0]?.payload).toMatchObject({
      fit: "oversized",
      fitLabel: "oversize",
      modelSizeId: "size-L",
      modelSizeCode: "L",
      modelHeightCm: 188,
    });
  });

  it("refuse une taille hors de la grille ; sans mannequin, ne lit pas la grille", async () => {
    const world = seeded();

    await expect(
      handler(world).execute(
        new SetProductFitCommand("prod-1", null, { sizeId: "size-3M", heightCm: 70 }),
      ),
    ).rejects.toThrow(ModelSizeNotUsableError);
    world.calls.length = 0;
    await handler(world).execute(new SetProductFitCommand("prod-1", "fitted", null));
    expect(world.calls).toEqual(["load:prod-1", "save:prod-1"]);
    expect(world.journal.facts[0]?.payload).toMatchObject({ modelSizeCode: null });
  });
});

describe("SetProductGalleryHandler", () => {
  const handler = (world: ReturnType<typeof seeded>) =>
    new SetProductGalleryHandler(
      world.products,
      world.library,
      world.journal,
      world.uow,
      world.publication,
    );

  it("vérifie à la médiathèque AVANT d'ouvrir le produit, puis journalise les images", async () => {
    const world = seeded();

    await handler(world).execute(new SetProductGalleryCommand("prod-1", [BACK, IMAGE]));

    expect(world.calls).toEqual(["library:2", "load:prod-1", "save:prod-1"]);
    expect(world.journal.facts[0]?.payload).toMatchObject({ images: [BACK, IMAGE], count: 2 });
  });

  it("refuse une image que la médiathèque ne connaît pas, en la nommant, sans ouvrir le produit", async () => {
    const world = seeded();
    const missing = "https://media.test/absente.webp";

    await expect(
      handler(world).execute(new SetProductGalleryCommand("prod-1", [IMAGE, missing])),
    ).rejects.toThrow(new UnknownProductImageError(missing).message);
    expect(world.calls).toEqual(["library:2"]);
  });

  it("vider la galerie n'interroge pas la médiathèque", async () => {
    const world = seeded();

    await handler(world).execute(new SetProductGalleryCommand("prod-1", [IMAGE]));
    await handler(world).execute(new SetProductGalleryCommand("prod-1", []));

    expect(world.calls.filter((call) => call.startsWith("library"))).toEqual(["library:1"]);
    expect(world.journal.facts[1]?.payload).toMatchObject({ images: [], count: 0 });
  });
});

describe("SetColourMediaHandler", () => {
  const handler = (world: ReturnType<typeof seeded>) =>
    new SetColourMediaHandler(
      world.products,
      world.library,
      world.sources,
      world.journal,
      world.uow,
      world.publication,
    );

  it("pose la galerie de la couleur et cite la couleur par son nom", async () => {
    const world = seeded();

    await handler(world).execute(new SetColourMediaCommand("prod-1", "colour-Noir", [IMAGE, BACK]));

    expect(world.journal.facts[0]).toMatchObject({
      type: "folie_shop_product.colour_media_changed",
      payload: { colourId: "colour-Noir", colour: "Noir", images: [IMAGE, BACK], count: 2 },
    });
  });

  it("refuse une couleur que le produit ne déclare pas, en la nommant", async () => {
    const world = seeded();

    await expect(
      handler(world).execute(new SetColourMediaCommand("prod-1", "colour-Rouge", [IMAGE])),
    ).rejects.toThrow(ColourNotOnProductError);
    await expect(
      handler(world).execute(new SetColourMediaCommand("prod-1", "colour-Rouge", [IMAGE])),
    ).rejects.toThrow("« Rouge »");
    expect(world.products.saves).toBe(0);
  });
});

describe("GetGarmentVocabularyHandler", () => {
  it("rend les listes du domaine, nommées en français, les pays par nom", async () => {
    const vocabulary = await new GetGarmentVocabularyHandler().execute();

    expect(vocabulary.fibres).toContainEqual({ code: "cotton", label: "coton" });
    expect(vocabulary.fits.map((fit) => fit.label)).toEqual([
      "ajustée",
      "droite",
      "ample",
      "oversize",
    ]);
    expect(vocabulary.careSymbols).toContainEqual({
      code: "do_not_iron",
      label: "ne pas repasser",
      family: "ironing",
    });
    expect(vocabulary.countries).toHaveLength(249);
    expect(vocabulary.countries[0]).toEqual({ code: "AF", label: "Afghanistan" });
    expect(vocabulary.modelHeightCm).toEqual({ min: 100, max: 230 });
  });
});
