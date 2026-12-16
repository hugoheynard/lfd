/**
 * E2E des **produits et catégories que les achats proposent à choisir**
 * (`documentation/folie-shop/plan-stock.md`, § 10.3 bis) : sous leur droit seul,
 * sans celui du catalogue, cherchés et paginés en base.
 */
import { MediaStore } from "../src/platform/storage/media-store.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { shelfScene } from "./folie-shop-shelf-scene.js";
import { InMemoryMediaStore } from "./in-memory-media-store.js";

const PRODUCTS = "/folie-shop/admin/purchasing/products";
const CATEGORIES = "/folie-shop/admin/purchasing/categories";

interface Page {
  readonly total: number;
  readonly rows: readonly {
    readonly id: string;
    readonly name: { readonly fr: string };
    readonly category?: { readonly name: { readonly fr: string } };
    readonly sizes?: readonly string[];
  }[];
}

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [ADMIN_VERIFIER_OVERRIDE, { token: MediaStore, value: new InMemoryMediaStore() }],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

const { admin, category, onlineMug, onlineTee, wardrobe, read } = shelfScene(() => ctx);
const page = async (path: string): Promise<Page> =>
  jsonBody<Page>(await admin().get(path).expect(200));
const names = ({ rows }: Page) => rows.map(({ name }) => name.fr);

describe("Folie Shop — ce que les achats proposent à choisir", () => {
  it("cherche un produit par son nom, avec sa catégorie et ses tailles dans l'ordre de la grille", async () => {
    const mugs = await category("mugs");
    const tees = await category("tees", ["size", "colour"]);
    const room = await wardrobe(["S", "M", "XL"], ["Rouge", "Bleu"]);
    await onlineTee(tees, "col-rond", room, {
      ...{ sizes: ["XL", "S"], colours: ["Rouge", "Bleu"], priceCents: 2_000 },
    });
    await onlineMug(mugs, "noel-100", 900);
    const { id } = await onlineMug(mugs, "archive", 900);
    await admin().post(`/folie-shop/admin/products/${id}/unpublish`).expect(204);
    await admin().post(`/folie-shop/admin/products/${id}/archive`).expect(204);

    const all = await page(PRODUCTS);
    expect([all.total, names(all)]).toEqual([2, ["Mug noel-100", "T-shirt col-rond"]]);
    const found = await page(`${PRODUCTS}?search=COL-ROND`);
    expect(found).toMatchObject({
      total: 1,
      rows: [
        {
          name: { fr: "T-shirt col-rond" },
          category: { id: tees, name: { fr: "tees" } },
          sizes: ["S", "XL"],
        },
      ],
    });
    expect((await page(`${PRODUCTS}?search=noel`)).rows[0]?.sizes).toEqual([]);
    // Un joker tapé reste un caractère.
    expect((await page(`${PRODUCTS}?search=%25`)).total).toBe(0);
    expect(JSON.stringify(all)).not.toContain("rice");
  });

  /** Régression : un archivé ne pouvait plus servir de référence à un produit neuf. */
  it("rend aussi les archivés quand on les demande, avec les tailles qu'ils ont eues ; jamais un supprimé", async () => {
    const tees = await category("tees", ["size", "colour"]);
    const room = await wardrobe(["S", "M"], ["Rouge"]);
    const tee = (slug: string) =>
      onlineTee(tees, slug, room, { sizes: ["S", "M"], colours: ["Rouge"], priceCents: 2_000 });
    const gesture = (id: string, path: string) =>
      admin().post(`/folie-shop/admin/products/${id}/${path}`).expect(204);
    const [old, live, gone] = [await tee("ancien"), await tee("courant"), await tee("parti")];
    const { defaultVariantId } = await read(old.id);
    for (const product of [old, live]) {
      const kept = product === old ? defaultVariantId : (await read(live.id)).defaultVariantId;
      const stopped = product.variants.find(({ id }) => id !== kept)?.id ?? "";
      await gesture(product.id, `variants/${stopped}/discontinue`);
    }
    for (const { id } of [old, gone]) {
      await gesture(id, "unpublish");
      await gesture(id, "archive");
    }
    await gesture(gone.id, "delete");

    expect(names(await page(`${PRODUCTS}?withArchived=false`))).toEqual(["T-shirt courant"]);
    const all = await page(`${PRODUCTS}?withArchived=true`);
    expect(all).toMatchObject({
      total: 2,
      rows: [
        { id: old.id, archived: true, sizes: ["S", "M"] },
        { id: live.id, archived: false },
      ],
    });
    expect(all.rows[1]?.sizes).toHaveLength(1);
    const { code } = await ctx.prisma.folieShopProduct.findUniqueOrThrow({ where: { id: old.id } });
    expect(all.rows[0]).toMatchObject({ code });
    expect(names(await page(`${PRODUCTS}?withArchived=true&search=${code}`))).toEqual([
      "T-shirt ancien",
    ]);
    await admin().get(`${PRODUCTS}?withArchived=oui`).expect(400);
    await admin().get(`${CATEGORIES}?withArchived=true`).expect(400);
  });

  it("pagine, et dit le total même au-delà de la dernière page", async () => {
    for (const name of ["casquettes", "mugs", "t-shirts"]) {
      await category(name);
    }
    expect(names(await page(`${CATEGORIES}?limit=2`))).toEqual(["casquettes", "mugs"]);
    expect(names(await page(`${CATEGORIES}?limit=2&offset=2`))).toEqual(["t-shirts"]);
    expect(await page(`${CATEGORIES}?limit=2&offset=9`)).toEqual({ total: 3, rows: [] });
    expect(names(await page(`${CATEGORIES}?search=MUG`))).toEqual(["mugs"]);
    await admin().get(`${CATEGORIES}?limit=1000`).expect(400);
  });

  it("le droit des achats suffit, et celui du catalogue n'ouvre rien ici", async () => {
    for (const [key, resource] of [
      ["achats", "folie_shop_purchasing"],
      ["catalogue", "folie_shop_catalogue"],
    ] as const) {
      const grants = [{ resource, action: "read" }];
      await admin().post("/admin/staff-roles").send({ key, label: key, grants }).expect(201);
    }
    const buyer = (await staffWithRole(ctx, "e2e-achats", "achats")).agent;
    const editor = (await staffWithRole(ctx, "e2e-catalogue", "catalogue")).agent;
    for (const path of [PRODUCTS, CATEGORIES]) {
      await buyer.get(path).expect(200);
      await editor.get(path).expect(403);
    }
    await buyer.get("/folie-shop/admin/products").expect(403);
  });
});
