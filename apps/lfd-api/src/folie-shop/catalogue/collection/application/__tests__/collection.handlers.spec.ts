import {
  collection,
  filled,
  product,
} from "../../domain/entities/__tests__/collection-fixtures.js";
import {
  CollectionNotActiveError,
  CollectionNotFoundError,
  CollectionOrderNotAPermutationError,
  CollectionProductDeletedError,
  InvalidCollectionPositionError,
  InvalidCollectionScheduleError,
  CollectionProductNotFoundError,
  CollectionSlugTakenError,
  ProductAlreadyInCollectionError,
} from "../../domain/errors/collection-errors.js";
import {
  AddCollectionProductCommand,
  AddCollectionProductHandler,
} from "../add-collection-product.js";
import { ArchiveCollectionCommand, ArchiveCollectionHandler } from "../archive-collection.js";
import {
  ChangeCollectionSlugCommand,
  ChangeCollectionSlugHandler,
} from "../change-collection-slug.js";
import { DeclareCollectionCommand, DeclareCollectionHandler } from "../declare-collection.js";
import {
  RemoveCollectionProductCommand,
  RemoveCollectionProductHandler,
} from "../remove-collection-product.js";
import {
  ReorderCollectionProductsCommand,
  ReorderCollectionProductsHandler,
} from "../reorder-collection-products.js";
import { ScheduleCollectionCommand, ScheduleCollectionHandler } from "../schedule-collection.js";
import { collectionWorld, type CollectionWorld } from "./collection-doubles.js";

const STAFF = "staff-1";

function declare(world: CollectionWorld, slug: string, key = slug) {
  return new DeclareCollectionHandler(
    world.collections,
    world.slugs,
    world.journal,
    world.uow,
    world.ids,
    world.intents,
  ).execute(new DeclareCollectionCommand({ name: { fr: "Nouveautés" }, slug }, STAFF, key));
}

function add(world: CollectionWorld, productId: string, position?: number) {
  return new AddCollectionProductHandler(
    world.collections,
    world.products,
    world.journal,
    world.uow,
  ).execute(new AddCollectionProductCommand("col-1", productId, position));
}

function writing(world: CollectionWorld) {
  return [world.collections, world.journal, world.uow] as const;
}

describe("DeclareCollectionHandler", () => {
  it("vérifie l'adresse, écrit puis journalise ; rejoué à la même clé, rend le même id", async () => {
    const world = collectionWorld();

    const id = await declare(world, "nouveautes");
    const again = await declare(world, "nouveautes");

    expect(again).toBe(id);
    expect(world.collections.calls).toEqual(["slug:nouveautes", `save:${id}`]);
    expect(world.journal.facts).toEqual([
      {
        type: "folie_shop_collection.declared",
        subjectType: "folie_shop_collection",
        subjectId: id,
        payload: { subjectLabel: "Nouveautés", slug: "nouveautes" },
      },
    ]);
  });

  it("refuse une adresse tenue par une autre collection, même ancienne", async () => {
    const world = collectionWorld();
    const other = collection("ete", "col-9");
    other.changeSlug("capsule-ete");
    world.collections.seed(other);

    await expect(declare(world, "ete")).rejects.toThrow(CollectionSlugTakenError);
    expect(world.collections.saves).toBe(0);
    expect(world.journal.facts).toEqual([]);
  });
});

describe("AddCollectionProductHandler", () => {
  it("lit le produit sous le verrou de la collection, l'ajoute à sa place et le nomme au journal", async () => {
    const world = collectionWorld();
    world.collections.seed(filled("p1"));
    world.products.seed(product("p1"), product("p2", "archived"));

    await add(world, "p2", 0);

    expect(world.collections.calls).toEqual(["load:col-1", "save:col-1"]);
    expect(world.collections.rows.get("col-1")?.productIds).toEqual(["p2", "p1"]);
    expect(world.journal.facts[0]?.payload).toEqual({
      subjectLabel: "Nouveautés",
      productId: "p2",
      product: "Produit p2",
      position: 0,
    });
  });

  it("refuse un produit inconnu (404), supprimé, ou déjà présent, sans rien écrire", async () => {
    const world = collectionWorld();
    world.collections.seed(filled("p1"));
    world.products.seed(product("p1"), product("gone", "deleted"));

    await expect(add(world, "nope")).rejects.toThrow(CollectionProductNotFoundError);
    await expect(add(world, "gone")).rejects.toThrow(CollectionProductDeletedError);
    await expect(add(world, "p1")).rejects.toThrow(ProductAlreadyInCollectionError);
    expect(world.collections.saves).toBe(0);
    expect(world.journal.facts).toEqual([]);
  });

  it("refuse une collection inconnue ou supprimée (404)", async () => {
    const world = collectionWorld();
    const gone = collection();
    gone.archive();
    gone.delete();
    world.products.seed(product("p1"));

    await expect(add(world, "p1")).rejects.toThrow(CollectionNotFoundError);
    world.collections.seed(gone);
    await expect(add(world, "p1")).rejects.toThrow(CollectionNotFoundError);
  });

  it("une panne du journal remonte : le geste n'est pas réputé fait", async () => {
    const world = collectionWorld(new Error("journal en panne"));
    world.collections.seed(collection());
    world.products.seed(product("p1"));

    await expect(add(world, "p1")).rejects.toThrow("journal en panne");
  });
});

describe("Un produit supprimé cesse de compter", () => {
  it("disparaît de la collection relue, et l'ordre se donne sans lui", async () => {
    const world = collectionWorld();
    world.collections.seed(filled("p1", "p2", "p3"));
    world.products.seed(product("p1"), product("p2", "deleted"), product("p3", "archived"));

    await new ReorderCollectionProductsHandler(...writing(world)).execute(
      new ReorderCollectionProductsCommand("col-1", ["p3", "p1"]),
    );

    expect(world.collections.rows.get("col-1")?.productIds).toEqual(["p3", "p1"]);
    expect(world.journal.facts[0]?.payload).toEqual({
      subjectLabel: "Nouveautés",
      productIds: ["p3", "p1"],
      count: 2,
    });
  });
});

describe("RemoveCollectionProductHandler", () => {
  it("sort le produit et le nomme ; un absent est refusé sans lire le produit", async () => {
    const world = collectionWorld();
    world.collections.seed(filled("p1", "p2"));
    world.products.seed(product("p1"), product("p2"));
    const handler = new RemoveCollectionProductHandler(
      world.collections,
      world.products,
      world.journal,
      world.uow,
    );

    await handler.execute(new RemoveCollectionProductCommand("col-1", "p1"));
    await expect(
      handler.execute(new RemoveCollectionProductCommand("col-1", "p1")),
    ).rejects.toThrow("n'est pas dans la collection");

    expect(world.collections.rows.get("col-1")?.productIds).toEqual(["p2"]);
    expect(world.products.calls).toEqual(["product:p1"]);
    expect(world.journal.types()).toEqual(["folie_shop_collection.product_removed"]);
  });
});

describe("ReorderCollectionProductsHandler", () => {
  it("le même ordre ne s'écrit pas et ne journalise rien", async () => {
    const world = collectionWorld();
    world.collections.seed(filled("p1", "p2"));
    world.products.seed(product("p1"), product("p2"));

    await new ReorderCollectionProductsHandler(...writing(world)).execute(
      new ReorderCollectionProductsCommand("col-1", ["p1", "p2"]),
    );

    expect(world.collections.saves).toBe(0);
    expect(world.journal.facts).toEqual([]);
  });
});

describe("ReorderCollectionProductsHandler — frontières", () => {
  it("refuse un ordre qui cite un produit supprimé : il ne compte plus, rien n'est écrit", async () => {
    const world = collectionWorld();
    world.collections.seed(filled("p1", "p2"));
    world.products.seed(product("p1"), product("p2", "deleted"));
    const before = world.collections.rows.get("col-1");

    await expect(
      new ReorderCollectionProductsHandler(...writing(world)).execute(
        new ReorderCollectionProductsCommand("col-1", ["p2", "p1"]),
      ),
    ).rejects.toBeInstanceOf(CollectionOrderNotAPermutationError);

    expect(world.collections.rows.get("col-1")).toEqual(before);
    expect(world.collections.saves).toBe(0);
    expect(world.journal.types()).toEqual([]);
  });

  it("refuse une liste vide quand il reste des produits, et ne trace rien sur une collection vide", async () => {
    const world = collectionWorld();
    world.collections.seed(filled("p1"), collection("vide", "col-2"));
    const reorder = (id: string, ids: readonly string[]) =>
      new ReorderCollectionProductsHandler(...writing(world)).execute(
        new ReorderCollectionProductsCommand(id, ids),
      );

    await expect(reorder("col-1", [])).rejects.toBeInstanceOf(CollectionOrderNotAPermutationError);
    await reorder("col-2", []);

    expect(world.collections.saves).toBe(0);
    expect(world.journal.types()).toEqual([]);
  });

  it("refuse un doublon et une collection archivée, sans écriture ni trace", async () => {
    const world = collectionWorld();
    const archived = filled("p1", "p2");
    archived.archive();
    world.collections.seed(filled("p1", "p2"));
    const reorder = (ids: readonly string[]) =>
      new ReorderCollectionProductsHandler(...writing(world)).execute(
        new ReorderCollectionProductsCommand("col-1", ids),
      );

    await expect(reorder(["p1", "p1"])).rejects.toBeInstanceOf(CollectionOrderNotAPermutationError);
    world.collections.seed(archived);
    await expect(reorder(["p2", "p1"])).rejects.toBeInstanceOf(CollectionNotActiveError);

    expect(world.collections.saves).toBe(0);
    expect(world.journal.types()).toEqual([]);
  });
});

describe("AddCollectionProductHandler — places et produit supprimé", () => {
  it("refuse une place hors de la liste sans écrire ; accepte la queue exacte", async () => {
    const world = collectionWorld();
    world.collections.seed(filled("p1"));
    world.products.seed(product("p1"), product("p2"), product("p3"));

    await expect(add(world, "p2", 2)).rejects.toBeInstanceOf(InvalidCollectionPositionError);
    await expect(add(world, "p2", -1)).rejects.toBeInstanceOf(InvalidCollectionPositionError);
    expect(world.collections.saves).toBe(0);
    expect(world.journal.types()).toEqual([]);

    await add(world, "p2", 1);
    expect(world.collections.rows.get("col-1")?.productIds).toEqual(["p1", "p2"]);
  });

  it("un produit supprimé puis réajouté est refusé, et sa ligne d'ordre part à la prochaine écriture", async () => {
    const world = collectionWorld();
    world.collections.seed(filled("p1", "p2"));
    world.products.seed(product("p1"), product("p2", "deleted"), product("p3"));

    await expect(add(world, "p2")).rejects.toBeInstanceOf(CollectionProductDeletedError);
    expect(world.collections.rows.get("col-1")?.productIds).toEqual(["p1", "p2"]);

    await add(world, "p3", 0);

    expect(world.collections.rows.get("col-1")?.productIds).toEqual(["p3", "p1"]);
  });

  it("refuse l'ajout dans une collection archivée, sans lire de produit en plus ni tracer", async () => {
    const world = collectionWorld();
    const archived = filled("p1");
    archived.archive();
    world.collections.seed(archived);
    world.products.seed(product("p2"));

    await expect(add(world, "p2")).rejects.toBeInstanceOf(CollectionNotActiveError);

    expect(world.collections.saves).toBe(0);
    expect(world.journal.types()).toEqual([]);
  });
});

describe("ScheduleCollectionHandler", () => {
  const START = new Date(0);
  const END = new Date(START.getTime() + 60_000);
  const schedule = (world: CollectionWorld, startsAt: Date | null, endsAt: Date | null) =>
    new ScheduleCollectionHandler(...writing(world)).execute(
      new ScheduleCollectionCommand("col-1", startsAt, endsAt),
    );

  it("refuse début = fin sans écrire ni tracer", async () => {
    const world = collectionWorld();
    world.collections.seed(collection());

    await expect(schedule(world, START, new Date(START.getTime()))).rejects.toBeInstanceOf(
      InvalidCollectionScheduleError,
    );

    expect(world.collections.saves).toBe(0);
    expect(world.journal.types()).toEqual([]);
  });

  it("trace les bords ouverts en null, et reposer la même fenêtre ne trace rien", async () => {
    const world = collectionWorld();
    world.collections.seed(collection());

    await schedule(world, START, null);
    await schedule(world, START, null);
    await schedule(world, null, END);
    await schedule(world, null, null);
    await schedule(world, null, null);

    expect(world.journal.types()).toEqual([
      "folie_shop_collection.scheduled",
      "folie_shop_collection.scheduled",
      "folie_shop_collection.scheduled",
    ]);
    expect(world.journal.facts.map((fact) => fact.payload)).toEqual([
      { subjectLabel: "Nouveautés", startsAt: START.toISOString(), endsAt: null },
      { subjectLabel: "Nouveautés", startsAt: null, endsAt: END.toISOString() },
      { subjectLabel: "Nouveautés", startsAt: null, endsAt: null },
    ]);
  });

  it("refuse de programmer une collection archivée", async () => {
    const world = collectionWorld();
    const archived = collection();
    archived.archive();
    world.collections.seed(archived);

    await expect(schedule(world, START, END)).rejects.toBeInstanceOf(CollectionNotActiveError);
    expect(world.collections.saves).toBe(0);
  });
});

describe("ChangeCollectionSlugHandler", () => {
  const change = (world: CollectionWorld, slug: string) =>
    new ChangeCollectionSlugHandler(
      world.collections,
      world.slugs,
      world.journal,
      world.uow,
    ).execute(new ChangeCollectionSlugCommand("col-1", slug));

  it("la même adresse ne s'écrit pas, ne se trace pas et n'interroge même pas les adresses", async () => {
    const world = collectionWorld();
    world.collections.seed(collection("ete"));

    await change(world, "ete");

    expect(world.collections.calls).toEqual(["load:col-1"]);
    expect(world.journal.types()).toEqual([]);
  });

  it("reprend une de ses anciennes adresses, la trace {from, to}, et garde la courante en historique", async () => {
    const world = collectionWorld();
    const built = collection("nouveautes");
    built.changeSlug("ete");
    world.collections.seed(built);

    await change(world, "nouveautes");

    expect(world.collections.rows.get("col-1")).toMatchObject({
      slug: "nouveautes",
      formerSlugs: ["ete"],
    });
    expect(world.journal.facts[0]?.payload).toEqual({
      subjectLabel: "Nouveautés",
      from: "ete",
      to: "nouveautes",
    });
  });

  it("refuse l'adresse courante ou ancienne d'une AUTRE collection, supprimée comprise", async () => {
    const world = collectionWorld();
    const other = collection("capsule", "col-9");
    other.changeSlug("capsule-2");
    other.archive();
    other.delete();
    world.collections.seed(collection("nouveautes"), other);
    const before = world.collections.rows.get("col-1");

    await expect(change(world, "capsule-2")).rejects.toBeInstanceOf(CollectionSlugTakenError);
    await expect(change(world, "capsule")).rejects.toBeInstanceOf(CollectionSlugTakenError);

    expect(world.collections.rows.get("col-1")).toEqual(before);
    expect(world.collections.saves).toBe(0);
    expect(world.journal.types()).toEqual([]);
  });

  it("refuse le changement d'une collection archivée avant toute lecture d'adresse", async () => {
    const world = collectionWorld();
    const archived = collection();
    archived.archive();
    world.collections.seed(archived);

    await expect(change(world, "ete")).rejects.toBeInstanceOf(CollectionNotActiveError);

    expect(world.collections.calls).toEqual(["load:col-1"]);
  });
});

describe("ArchiveCollectionHandler — puis modifications", () => {
  it("archiver deux fois ne trace qu'une fois, et le reste est ensuite refusé", async () => {
    const world = collectionWorld();
    world.collections.seed(filled("p1"));
    world.products.seed(product("p2"));
    const archive = () =>
      new ArchiveCollectionHandler(...writing(world)).execute(
        new ArchiveCollectionCommand("col-1"),
      );

    await archive();
    await archive();
    await expect(add(world, "p2")).rejects.toBeInstanceOf(CollectionNotActiveError);

    expect(world.journal.types()).toEqual(["folie_shop_collection.archived"]);
    expect(world.collections.rows.get("col-1")?.productIds).toEqual(["p1"]);
  });
});
