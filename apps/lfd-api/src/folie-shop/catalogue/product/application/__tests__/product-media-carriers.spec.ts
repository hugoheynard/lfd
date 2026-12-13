import { ProductMediaCarriers } from "../../media/product-media-carriers.js";
import { draft, tee } from "../../domain/entities/__tests__/product-fixtures.js";
import { InMemoryImageHolders, TicketDesk } from "./presentation-doubles.js";
import { productWorld } from "./product-doubles.js";

const OLD = "https://media.test/ancienne.webp";
const NEW = "https://media.test/nouvelle.webp";

/** Un t-shirt qui montre OLD dans la générale et dans Noir, un mug archivé qui la montre, un supprimé. */
function world() {
  const base = productWorld();
  const shirt = tee(["Noir"]);
  shirt.presentation.setGallery([OLD, NEW]);
  shirt.presentation.setColourMedia("colour-Noir", [OLD], "Noir");
  const mug = draft("mug-1", "FS-MUGMUG");
  mug.presentation.setGallery([OLD]);
  mug.archive();
  const gone = draft("gone-1", "FS-GONEGO");
  gone.presentation.setGallery([OLD]);
  gone.archive();
  gone.delete();
  for (const product of [shirt, mug, gone]) {
    base.products.seed(product);
  }
  const carriers = new ProductMediaCarriers(new InMemoryImageHolders(base.products), base.products);
  return { ...base, carriers };
}

describe("ProductMediaCarriers", () => {
  it("compte un produit une fois, archivé compris, supprimé non", async () => {
    const { carriers } = world();

    expect(await carriers.usesOf([OLD, NEW, "https://media.test/z.webp"])).toEqual(
      new Map([
        [OLD, 2],
        [NEW, 1],
      ]),
    );
  });

  it("nomme les produits, sous la nature des produits de la Folie Shop", async () => {
    const { carriers } = world();

    expect(await carriers.carriersOf(OLD)).toEqual([
      { kind: "folie_shop_product", id: "prod-1", label: "T-shirt Folie" },
      { kind: "folie_shop_product", id: "mug-1", label: "T-shirt Folie" },
    ]);
    expect(await carriers.carriersOf("https://media.test/z.webp")).toEqual([]);
  });

  it("repointe par l'agrégat, archivé compris, sans doubler la nouvelle image", async () => {
    const { carriers, products } = world();
    const ticket = new TicketDesk().untraced("test");

    expect(
      await carriers.repoint({ from: OLD, to: NEW, staffId: "staff-1", at: new Date(0) }, ticket),
    ).toBe(2);

    const shirt = products.rows.get("prod-1");
    expect(shirt?.galleries.general).toEqual([NEW]);
    expect(shirt?.galleries.colour("colour-Noir")).toEqual([NEW]);
    expect(products.rows.get("mug-1")?.galleries.general).toEqual([NEW]);
    expect(products.rows.get("gone-1")?.galleries.general).toEqual([OLD]);
  });
});
