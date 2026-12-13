import { category, GOODIE } from "../../domain/entities/__tests__/category-fixtures.js";
import {
  CategoryCycleError,
  CategoryHasActiveContentsError,
  CategoryNotFoundError,
  CategorySlugTakenError,
  ParentCategoryNotActiveError,
  ParentCategoryNotFoundError,
} from "../../domain/errors/category-errors.js";
import { ArchiveCategoryCommand, ArchiveCategoryHandler } from "../archive-category.js";
import { ChangeCategorySlugCommand, ChangeCategorySlugHandler } from "../change-category-slug.js";
import { DeclareCategoryCommand, DeclareCategoryHandler } from "../declare-category.js";
import { DeleteCategoryCommand, DeleteCategoryHandler } from "../delete-category.js";
import { MoveCategoryCommand, MoveCategoryHandler } from "../move-category.js";
import { RestoreCategoryCommand, RestoreCategoryHandler } from "../restore-category.js";
import { SetCategoryRankCommand, SetCategoryRankHandler } from "../set-category-rank.js";
import { categoryWorld, type CategoryWorld } from "./category-doubles.js";

const STAFF = "staff-1";

function declareHandler(world: CategoryWorld) {
  return new DeclareCategoryHandler(
    world.categories,
    world.lineage,
    world.slugs,
    world.lock,
    world.journal,
    world.uow,
    world.ids,
    world.intents,
  );
}

function declare(world: CategoryWorld, slug: string, parentId: string | null, key = slug) {
  return declareHandler(world).execute(
    new DeclareCategoryCommand(
      { name: { fr: "Mugs" }, parentId, slug, template: GOODIE },
      STAFF,
      key,
    ),
  );
}

/** textile ⊃ kids ⊃ tees, rangés par le domaine. */
function tree(world: CategoryWorld) {
  const textile = category("textile");
  const kids = category("kids", {
    id: "textile",
    name: "Textile",
    status: "active",
    ancestorIds: [],
  });
  const tees = category("tees", {
    id: "kids",
    name: "Enfant",
    status: "active",
    ancestorIds: ["textile"],
  });
  world.categories.seed(textile, kids, tees);
}

describe("DeclareCategoryHandler", () => {
  it("lit le parent, vérifie l'adresse, écrit puis journalise", async () => {
    const world = categoryWorld();
    tree(world);

    const id = await declare(world, "mugs", "kids");

    expect(world.categories.calls).toEqual(["lock", "lineage:kids", "slug:mugs", `save:${id}`]);
    expect(world.categories.rows.get(id)).toMatchObject({ parentId: "kids", slug: "mugs" });
    expect(world.journal.facts).toEqual([
      {
        type: "folie_shop_category.declared",
        subjectType: "folie_shop_category",
        subjectId: id,
        payload: { subjectLabel: "Mugs", slug: "mugs" },
      },
    ]);
  });

  it("rejouée avec la même clé d'intention, ne crée qu'une catégorie", async () => {
    const world = categoryWorld();

    const first = await declare(world, "mugs", null, "k");
    const replay = await declare(world, "mugs", null, "k");

    expect(replay).toBe(first);
    expect(world.categories.saves).toBe(1);
  });

  it("refuse en 404 un parent inconnu, sans rien écrire", async () => {
    const world = categoryWorld();

    await expect(declare(world, "mugs", "nope")).rejects.toThrow(ParentCategoryNotFoundError);
    expect(world.categories.saves).toBe(0);
  });

  it("refuse un parent archivé : c'est l'agrégat qui décide", async () => {
    const world = categoryWorld();
    const old = category("old");
    old.archive({ activeSubcategories: 0, activeProducts: 0 });
    world.categories.seed(old);

    await expect(declare(world, "mugs", "old")).rejects.toThrow(ParentCategoryNotActiveError);
    expect(world.journal.facts).toEqual([]);
  });

  it("refuse une adresse tenue par une autre catégorie, même supprimée", async () => {
    const world = categoryWorld();
    const gone = category("gone", null, "mugs");
    gone.archive({ activeSubcategories: 0, activeProducts: 0 });
    gone.delete();
    world.categories.seed(gone);

    await expect(declare(world, "mugs", null)).rejects.toThrow(CategorySlugTakenError);
    expect(world.categories.saves).toBe(0);
  });

  it("n'écrit rien si le journal tombe", async () => {
    const world = categoryWorld(new Error("journal en panne"));

    await expect(declare(world, "mugs", null)).rejects.toThrow("journal en panne");
  });
});

describe("MoveCategoryHandler", () => {
  const handler = (world: CategoryWorld) =>
    new MoveCategoryHandler(world.categories, world.lineage, world.lock, world.journal, world.uow);

  it("prend le verrou de l'arbre AVANT de lire la catégorie et la lignée", async () => {
    const world = categoryWorld();
    tree(world);

    await handler(world).execute(new MoveCategoryCommand("tees", "textile"));

    expect(world.categories.calls.slice(0, 3)).toEqual(["lock", "load:tees", "lineage:textile"]);
  });

  it("refuse un cycle profond, lu dans l'arbre, sans rien écrire", async () => {
    const world = categoryWorld();
    tree(world);

    await expect(
      handler(world).execute(new MoveCategoryCommand("textile", "tees")),
    ).rejects.toThrow(CategoryCycleError);
    expect(world.categories.saves).toBe(0);
  });

  it("déplace à la racine et journalise l'ancien et le nouveau parent", async () => {
    const world = categoryWorld();
    tree(world);

    await handler(world).execute(new MoveCategoryCommand("tees", null));

    expect(world.categories.rows.get("tees")?.parentId).toBeNull();
    expect(world.journal.facts[0]?.payload).toEqual({
      subjectLabel: "T-shirts",
      from: "T-shirts",
      to: null,
    });
  });

  it("ne journalise rien sous le même parent", async () => {
    const world = categoryWorld();
    tree(world);

    await handler(world).execute(new MoveCategoryCommand("tees", "kids"));

    expect(world.categories.saves).toBe(0);
    expect(world.journal.facts).toEqual([]);
  });
});

describe("ChangeCategorySlugHandler", () => {
  const handler = (world: CategoryWorld) =>
    new ChangeCategorySlugHandler(world.categories, world.slugs, world.journal, world.uow);

  it("refuse l'ancienne adresse d'une autre catégorie", async () => {
    const world = categoryWorld();
    const mugs = category("mugs", null, "tasses");
    mugs.changeSlug("mugs");
    world.categories.seed(mugs, category("tees", null, "tees"));

    await expect(
      handler(world).execute(new ChangeCategorySlugCommand("tees", "tasses")),
    ).rejects.toThrow(/ancienne adresse/u);
    expect(world.categories.saves).toBe(0);
  });

  it("change l'adresse, garde l'ancienne et journalise les deux", async () => {
    const world = categoryWorld();
    world.categories.seed(category("tees", null, "tees"));

    await handler(world).execute(new ChangeCategorySlugCommand("tees", "t-shirts"));

    expect(world.categories.rows.get("tees")).toMatchObject({
      slug: "t-shirts",
      formerSlugs: ["tees"],
    });
    expect(world.journal.facts[0]?.payload).toEqual({
      subjectLabel: "T-shirts",
      from: "tees",
      to: "t-shirts",
    });
  });
});

describe("ArchiveCategoryHandler, RestoreCategoryHandler, DeleteCategoryHandler", () => {
  const archive = (world: CategoryWorld) =>
    new ArchiveCategoryHandler(
      world.categories,
      world.contents,
      world.lock,
      world.journal,
      world.uow,
    );
  const restore = (world: CategoryWorld) =>
    new RestoreCategoryHandler(
      world.categories,
      world.lineage,
      world.lock,
      world.journal,
      world.uow,
    );
  const remove = (world: CategoryWorld) =>
    new DeleteCategoryHandler(world.categories, world.lock, world.journal, world.uow);

  it("refuse d'archiver une catégorie dont une sous-catégorie est en service", async () => {
    const world = categoryWorld();
    tree(world);

    await expect(archive(world).execute(new ArchiveCategoryCommand("kids"))).rejects.toThrow(
      CategoryHasActiveContentsError,
    );
    expect(world.categories.calls).toEqual(["lock", "load:kids", "contents:kids"]);
  });

  it("refuse d'archiver une feuille où un produit non archivé est rangé, sans rien écrire", async () => {
    const world = categoryWorld();
    tree(world);
    world.contents.products.set("tees", 2);

    await expect(archive(world).execute(new ArchiveCategoryCommand("tees"))).rejects.toThrow(
      "2 produit(s) non archivé(s)",
    );
    expect(world.categories.calls).toEqual(["lock", "load:tees", "contents:tees"]);
    expect(world.categories.saves).toBe(0);
  });

  it("archive de la feuille à la racine, puis refuse de restaurer sous un parent archivé", async () => {
    const world = categoryWorld();
    tree(world);
    for (const id of ["tees", "kids", "textile"]) {
      await archive(world).execute(new ArchiveCategoryCommand(id));
    }

    await expect(restore(world).execute(new RestoreCategoryCommand("tees"))).rejects.toThrow(
      ParentCategoryNotActiveError,
    );
    await restore(world).execute(new RestoreCategoryCommand("textile"));
    expect(world.journal.types()).toEqual([
      "folie_shop_category.archived",
      "folie_shop_category.archived",
      "folie_shop_category.archived",
      "folie_shop_category.restored",
    ]);
  });

  it("restaure et supprime sous le verrou, pris avant toute lecture", async () => {
    const world = categoryWorld();
    const mugs = category("mugs");
    mugs.archive({ activeSubcategories: 0, activeProducts: 0 });
    world.categories.seed(mugs);

    await restore(world).execute(new RestoreCategoryCommand("mugs"));
    expect(world.categories.calls.slice(0, 2)).toEqual(["lock", "load:mugs"]);
  });

  it("supprime depuis l'archive ; supprimée, elle répond 404", async () => {
    const world = categoryWorld();
    const mugs = category("mugs");
    mugs.archive({ activeSubcategories: 0, activeProducts: 0 });
    world.categories.seed(mugs);

    await remove(world).execute(new DeleteCategoryCommand("mugs"));

    expect(world.categories.rows.get("mugs")?.status).toBe("deleted");
    await expect(remove(world).execute(new DeleteCategoryCommand("mugs"))).rejects.toThrow(
      CategoryNotFoundError,
    );
  });
});

describe("SetCategoryRankHandler", () => {
  it("journalise l'ancien et le nouveau rang", async () => {
    const world = categoryWorld();
    world.categories.seed(category("tees"));

    await new SetCategoryRankHandler(world.categories, world.journal, world.uow).execute(
      new SetCategoryRankCommand("tees", 4),
    );

    expect(world.journal.facts[0]?.payload).toEqual({ subjectLabel: "T-shirts", from: 0, to: 4 });
  });
});
