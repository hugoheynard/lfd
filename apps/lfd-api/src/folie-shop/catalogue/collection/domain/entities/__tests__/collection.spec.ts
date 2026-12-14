import { InvalidLocalizedTextError } from "../../../../../../platform/i18n/localized-text.js";
import { InvalidSeoTextError, InvalidSlugError } from "../../../../shared/domain/shared-errors.js";
import {
  CollectionNotActiveError,
  CollectionNotArchivedError,
  CollectionNotFoundError,
  CollectionOrderNotAPermutationError,
  CollectionProductDeletedError,
  InvalidCollectionCoverError,
  InvalidCollectionPositionError,
  InvalidCollectionScheduleError,
  ProductAlreadyInCollectionError,
  ProductNotInCollectionError,
} from "../../errors/collection-errors.js";
import { Collection } from "../collection.js";
import { collection, filled, product } from "./collection-fixtures.js";

/** Deux instants comparés entre eux seulement, jamais à l'horloge. */
const START = new Date(0);
const LATER = new Date(START.getTime() + 7 * 24 * 60 * 60 * 1000);
const COVER = "https://media.test/couverture.webp";

describe("Collection.declare", () => {
  it("naît en service, vide, sans fenêtre ni couverture", () => {
    const created = collection();

    expect(created.toPersistence()).toEqual({
      id: "col-1",
      name: { fr: "Nouveautés" },
      slug: "nouveautes",
      formerSlugs: [],
      productIds: [],
      startsAt: null,
      endsAt: null,
      coverUrl: null,
      seoTitle: null,
      seoDescription: null,
      status: "active",
    });
  });

  it("refuse un nom sans français et une adresse mal écrite", () => {
    expect(() => Collection.declare({ id: "c", name: { fr: " " }, slug: "ok" })).toThrow(
      InvalidLocalizedTextError,
    );
    expect(() => Collection.declare({ id: "c", name: { fr: "Été" }, slug: "Été 2027" })).toThrow(
      InvalidSlugError,
    );
  });

  it("se relit à l'identique depuis son instantané", () => {
    const written = filled("p1", "p2");
    written.schedule(START, LATER);
    written.setCover(COVER);
    written.changeSlug("ete");

    const read = Collection.rehydrate(written.toPersistence());

    expect(read.toPersistence()).toEqual(written.toPersistence());
  });
});

describe("Collection — ses produits", () => {
  it("ajoute en dernier par défaut, ou à la place demandée", () => {
    const built = filled("p1", "p2");

    expect(built.addProduct(product("p3"), 0)).toBe(0);
    expect(built.addProduct(product("p4"))).toBe(3);
    expect(built.productIds).toEqual(["p3", "p1", "p2", "p4"]);
  });

  it("accepte un produit archivé ou en ligne", () => {
    const built = collection();

    built.addProduct(product("p1", "archived"));
    built.addProduct(product("p2", "published"));

    expect(built.productIds).toEqual(["p1", "p2"]);
  });

  it("refuse un produit supprimé, un doublon et une place hors de la liste", () => {
    const built = filled("p1");

    expect(() => built.addProduct(product("p9", "deleted"))).toThrow(CollectionProductDeletedError);
    expect(() => built.addProduct(product("p1"))).toThrow(ProductAlreadyInCollectionError);
    expect(() => built.addProduct(product("p2"), 2)).toThrow(InvalidCollectionPositionError);
    expect(() => built.addProduct(product("p2"), -1)).toThrow(InvalidCollectionPositionError);
    expect(() => built.addProduct(product("p2"), 0.5)).toThrow(InvalidCollectionPositionError);
    expect(built.productIds).toEqual(["p1"]);
  });

  it("retire un produit présent, refuse un absent", () => {
    const built = filled("p1", "p2", "p3");

    built.removeProduct("p2");

    expect(built.productIds).toEqual(["p1", "p3"]);
    expect(() => built.removeProduct("p2")).toThrow(ProductNotInCollectionError);
  });

  it("range dans l'ordre donné, et ne change rien sur le même ordre", () => {
    const built = filled("p1", "p2", "p3");

    expect(built.reorder(["p3", "p1", "p2"])).toBe(true);
    expect(built.productIds).toEqual(["p3", "p1", "p2"]);
    expect(built.reorder(["p3", "p1", "p2"])).toBe(false);
  });

  it.each([
    ["un produit manquant", ["p1", "p2"]],
    ["un produit en trop", ["p1", "p2", "p3", "p4"]],
    ["un doublon", ["p1", "p2", "p2"]],
    ["un inconnu à la place d'un autre", ["p1", "p2", "p9"]],
  ])("refuse un ordre qui n'est pas une permutation exacte : %s", (_, order) => {
    const built = filled("p1", "p2", "p3");

    expect(() => built.reorder(order)).toThrow(CollectionOrderNotAPermutationError);
    expect(built.productIds).toEqual(["p1", "p2", "p3"]);
  });
});

describe("Collection — fenêtre, couverture, adresse, référencement", () => {
  it("programme un début, une fin, ou les deux, et refuse une fin au début ou avant", () => {
    const built = collection();

    expect(built.schedule(START, null)).toBe(true);
    expect(built.schedule(null, LATER)).toBe(true);
    expect(built.schedule(START, LATER)).toBe(true);
    expect(built.schedule(new Date(START.getTime()), new Date(LATER.getTime()))).toBe(false);
    expect(() => built.schedule(LATER, START)).toThrow(InvalidCollectionScheduleError);
    expect(() => built.schedule(START, START)).toThrow(InvalidCollectionScheduleError);
    expect(built.window.startsAt).toEqual(START);
  });

  it("pose et retire la couverture, refuse une adresse vide", () => {
    const built = collection();

    expect(built.setCover(` ${COVER} `)).toBe(true);
    expect(built.coverUrl).toBe(COVER);
    expect(built.setCover(COVER)).toBe(false);
    expect(() => built.setCover("  ")).toThrow(InvalidCollectionCoverError);
    expect(built.setCover(null)).toBe(true);
    expect(built.coverUrl).toBeNull();
  });

  it("repointe la couverture même archivée, seulement si c'est la bonne image", () => {
    const built = collection();
    built.setCover(COVER);
    built.archive();

    expect(built.repointCover("https://media.test/autre.webp", "https://media.test/x.webp")).toBe(
      false,
    );
    expect(built.repointCover(COVER, "https://media.test/neuve.webp")).toBe(true);
    expect(built.coverUrl).toBe("https://media.test/neuve.webp");
  });

  it("garde l'ancienne adresse, et reprend une des siennes", () => {
    const built = collection();

    built.changeSlug("ete");
    built.changeSlug("nouveautes");

    expect(built.toPersistence()).toMatchObject({ slug: "nouveautes", formerSlugs: ["ete"] });
    expect(built.changeSlug("nouveautes")).toBe(false);
  });

  it("borne les textes pour les moteurs de recherche comme le produit", () => {
    const built = collection();

    expect(built.setSeo({ fr: "Les nouveautés" }, null)).toBe(true);
    expect(built.setSeo({ fr: "Les nouveautés" }, null)).toBe(false);
    expect(() => built.setSeo({ fr: "x".repeat(71) }, null)).toThrow(InvalidSeoTextError);
  });
});

describe("Collection — archiver, restaurer, supprimer (§ 5.7)", () => {
  it("archive et restaure sans perdre ses produits ; rejoués, les gestes ne font rien", () => {
    const built = filled("p1", "p2");

    expect(built.archive()).toBe(true);
    expect(built.archive()).toBe(false);
    expect(built.restore()).toBe(true);
    expect(built.restore()).toBe(false);
    expect(built.productIds).toEqual(["p1", "p2"]);
  });

  it("refuse toute modification d'une collection archivée", () => {
    const built = filled("p1");
    built.archive();

    expect(() => built.addProduct(product("p2"))).toThrow(CollectionNotActiveError);
    expect(() => built.removeProduct("p1")).toThrow(CollectionNotActiveError);
    expect(() => built.reorder(["p1"])).toThrow(CollectionNotActiveError);
    expect(() => built.schedule(START, null)).toThrow(CollectionNotActiveError);
    expect(() => built.setCover(COVER)).toThrow(CollectionNotActiveError);
    expect(() => built.rename({ fr: "Été" })).toThrow(CollectionNotActiveError);
  });

  it("ne se supprime que depuis l'archive, puis n'existe plus pour aucun geste", () => {
    const built = collection();

    expect(() => built.delete()).toThrow(CollectionNotArchivedError);
    built.archive();
    built.delete();

    expect(built.status).toBe("deleted");
    expect(() => built.restore()).toThrow(CollectionNotFoundError);
    expect(() => built.archive()).toThrow(CollectionNotFoundError);
    expect(() => built.repointCover(COVER, COVER)).toThrow(CollectionNotFoundError);
  });
});

describe("Collection — frontières de l'ordre et des places", () => {
  it("accepte la place égale à la longueur (en queue) et la place 0 d'une liste vide", () => {
    const built = collection();

    expect(built.addProduct(product("p1"), 0)).toBe(0);
    expect(built.addProduct(product("p2"), 1)).toBe(1);
    expect(built.productIds).toEqual(["p1", "p2"]);
  });

  it.each([
    ["NaN", Number.NaN],
    ["l'infini", Number.POSITIVE_INFINITY],
    ["une place juste après la queue", 3],
  ])("refuse une place hors bornes sans toucher la liste : %s", (_, position) => {
    const built = filled("p1", "p2");

    expect(() => built.addProduct(product("p3"), position)).toThrow(InvalidCollectionPositionError);
    expect(built.productIds).toEqual(["p1", "p2"]);
  });

  it("refuse une place sur une liste vide au-delà de 0", () => {
    expect(() => collection().addProduct(product("p1"), 1)).toThrow(InvalidCollectionPositionError);
  });

  it("une liste vide est un ordre valide d'une collection vide, et rien d'autre", () => {
    const empty = collection();
    const full = filled("p1");

    expect(empty.reorder([])).toBe(false);
    expect(() => full.reorder([])).toThrow(CollectionOrderNotAPermutationError);
    expect(full.productIds).toEqual(["p1"]);
  });

  it("refuse un doublon qui masque un manque (même longueur que la liste)", () => {
    const built = filled("p1", "p2");

    expect(() => built.reorder(["p1", "p1"])).toThrow(CollectionOrderNotAPermutationError);
    expect(built.productIds).toEqual(["p1", "p2"]);
  });

  it("un produit retiré puis réajouté revient en queue, pas à son ancienne place", () => {
    const built = filled("p1", "p2", "p3");

    built.removeProduct("p1");
    built.addProduct(product("p1"));

    expect(built.productIds).toEqual(["p2", "p3", "p1"]);
  });

  it("refuse le réajout d'un produit devenu supprimé, même après l'avoir retiré", () => {
    const built = filled("p1");
    built.removeProduct("p1");

    expect(() => built.addProduct(product("p1", "deleted"))).toThrow(CollectionProductDeletedError);
    expect(built.productIds).toEqual([]);
  });
});

describe("Collection — fenêtre : bornes", () => {
  it("accepte une fin d'une milliseconde après le début, refuse l'égalité", () => {
    const built = collection();

    expect(built.schedule(START, new Date(START.getTime() + 1))).toBe(true);
    expect(() => built.schedule(START, new Date(START.getTime()))).toThrow(
      InvalidCollectionScheduleError,
    );
  });

  it("un refus laisse la fenêtre précédente ; rouvrir les deux bords est un changement, une fois", () => {
    const built = collection();
    built.schedule(START, LATER);

    expect(() => built.schedule(LATER, LATER)).toThrow(InvalidCollectionScheduleError);
    expect(built.window.startsAt).toEqual(START);
    expect(built.window.endsAt).toEqual(LATER);
    expect(built.schedule(null, null)).toBe(true);
    expect(built.schedule(null, null)).toBe(false);
    expect(built.window.startsAt).toBeNull();
    expect(built.window.endsAt).toBeNull();
  });

  it("un bord ouvert accepte n'importe quel instant de l'autre bord", () => {
    const built = collection();

    expect(built.schedule(null, START)).toBe(true);
    expect(built.schedule(LATER, null)).toBe(true);
  });
});

describe("Collection — adresses", () => {
  it("revenir à l'adresse courante ne touche pas l'historique", () => {
    const built = collection();
    built.changeSlug("ete");

    expect(built.changeSlug("ete")).toBe(false);
    expect(built.toPersistence().formerSlugs).toEqual(["nouveautes"]);
  });

  it("reprendre une ancienne adresse la sort de l'historique sans doublon, et y met la courante", () => {
    const built = collection();
    built.changeSlug("ete");
    built.changeSlug("hiver");

    built.changeSlug("nouveautes");

    expect(built.toPersistence()).toMatchObject({
      slug: "nouveautes",
      formerSlugs: ["ete", "hiver"],
    });
    built.changeSlug("ete");
    expect(built.toPersistence()).toMatchObject({
      slug: "ete",
      formerSlugs: ["hiver", "nouveautes"],
    });
  });

  it("une adresse mal formée est refusée sans toucher l'historique", () => {
    const built = collection();

    expect(() => built.changeSlug("Pas Valide")).toThrow(InvalidSlugError);
    expect(built.toPersistence()).toMatchObject({ slug: "nouveautes", formerSlugs: [] });
  });
});

describe("Collection — archivée : tout geste de modification refuse", () => {
  it("refuse changeSlug, setSeo et restaure l'état intact ensuite", () => {
    const built = filled("p1");
    built.setCover(COVER);
    built.archive();
    const before = built.toPersistence();

    expect(() => built.changeSlug("ete")).toThrow(CollectionNotActiveError);
    expect(() => built.setSeo({ fr: "Titre" }, null)).toThrow(CollectionNotActiveError);
    expect(() => built.setCover(null)).toThrow(CollectionNotActiveError);
    expect(() => built.schedule(null, null)).toThrow(CollectionNotActiveError);
    expect(built.toPersistence()).toEqual(before);
  });

  it("archive puis restaure : produits, ordre, fenêtre et adresse sont ceux d'avant", () => {
    const built = filled("p1", "p2");
    built.schedule(START, LATER);
    built.changeSlug("ete");
    const before = built.toPersistence();

    built.archive();
    built.restore();

    expect(built.toPersistence()).toEqual(before);
  });

  it("une collection supprimée refuse aussi les modifications, par un 404", () => {
    const built = collection();
    built.archive();
    built.delete();

    expect(() => built.addProduct(product("p1"))).toThrow(CollectionNotFoundError);
    expect(() => built.changeSlug("ete")).toThrow(CollectionNotFoundError);
    expect(() => built.delete()).toThrow(CollectionNotFoundError);
  });
});
