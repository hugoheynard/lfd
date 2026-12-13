import { InvalidLocalizedTextError } from "../../../../../../platform/i18n/localized-text.js";
import {
  InvalidParcelError,
  InvalidSeoTextError,
  InvalidSlugError,
} from "../../../../shared/domain/shared-errors.js";
import {
  CategoryCycleError,
  CategoryHasActiveContentsError,
  CategoryNotActiveError,
  CategoryNotArchivedError,
  CategoryNotFoundError,
  InvalidCategoryRankError,
  InvalidCategoryTemplateError,
  ParentCategoryNotActiveError,
} from "../../errors/category-errors.js";
import { Category } from "../category.js";
import { category, GOODIE, parent, TEXTILE } from "./category-fixtures.js";

const EMPTY = { activeSubcategories: 0, activeProducts: 0 };

function archived(id = "cat-tees"): Category {
  const tees = category(id);
  tees.archive(EMPTY);
  return tees;
}

describe("Category.declare", () => {
  it("déclare une catégorie en service, au rang 0, sans textes pour les moteurs", () => {
    const tees = category("cat-tees", parent("cat-textile"));

    expect(tees.toPersistence()).toEqual({
      id: "cat-tees",
      name: { fr: "T-shirts", en: "T-shirts" },
      parentId: "cat-textile",
      slug: "slug-cat-tees",
      formerSlugs: [],
      rank: 0,
      template: TEXTILE,
      seoTitle: null,
      seoDescription: null,
      status: "active",
    });
  });

  it("refuse un nom sans français", () => {
    expect(() =>
      Category.declare({
        id: "c",
        name: { en: "Mugs" },
        parent: null,
        slug: "mugs",
        template: GOODIE,
      }),
    ).toThrow(InvalidLocalizedTextError);
  });

  it("refuse une adresse mal formée", () => {
    expect(() =>
      Category.declare({
        id: "c",
        name: { fr: "Mugs" },
        parent: null,
        slug: "Mugs!",
        template: GOODIE,
      }),
    ).toThrow(InvalidSlugError);
  });

  it("refuse un gabarit sans axe valide", () => {
    expect(() =>
      Category.declare({
        id: "c",
        name: { fr: "Mugs" },
        parent: null,
        slug: "mugs",
        template: { ...GOODIE, requiredAxes: ["contenance"] },
      }),
    ).toThrow(InvalidCategoryTemplateError);
  });

  it.each(["archived", "deleted"] as const)("refuse un parent %s", (status) => {
    expect(() => category("c", parent("p", [], status))).toThrow(ParentCategoryNotActiveError);
  });

  it("dit de restaurer un parent archivé", () => {
    expect(() => category("c", parent("p", [], "archived"))).toThrow(
      "La catégorie parente « Catégorie p » est archivée : restaurez-la d'abord, ou choisissez un autre parent.",
    );
  });
});

describe("Category.move", () => {
  it("range sous un autre parent, puis à la racine", () => {
    const tees = category();

    expect(tees.move(parent("cat-kids", ["cat-textile"]))).toBe(true);
    expect(tees.parentId).toBe("cat-kids");
    expect(tees.move(null)).toBe(true);
    expect(tees.parentId).toBeNull();
  });

  it("rend false sous le même parent", () => {
    const tees = category("cat-tees", parent("p"));

    expect(tees.move(parent("p"))).toBe(false);
    expect(category().move(null)).toBe(false);
  });

  it("refuse de se ranger sous soi-même", () => {
    expect(() => category("cat-tees").move(parent("cat-tees"))).toThrow(
      "La catégorie « T-shirts » ne peut pas être rangée sous elle-même : choisissez un autre parent.",
    );
  });

  it("refuse un cycle direct : sous sa propre fille", () => {
    expect(() => category("a").move(parent("b", ["a"]))).toThrow(CategoryCycleError);
  });

  it("refuse un cycle profond : sous une arrière-petite-fille", () => {
    expect(() => category("a").move(parent("d", ["c", "b", "a", "root"]))).toThrow(
      /l'une de ses sous-catégories/u,
    );
  });

  it.each(["archived", "deleted"] as const)("refuse un parent %s", (status) => {
    expect(() => category().move(parent("p", [], status))).toThrow(ParentCategoryNotActiveError);
  });
});

describe("Category.move — les cas qui ne doivent PAS changer l'arbre", () => {
  // Redéplacer sous le même parent n'est pas un fait : rien ne change, y
  // compris quand le parent est vu avec d'autres ancêtres.
  it("ne change rien sous le même parent, même relu avec une autre lignée", () => {
    const tees = category("cat-tees", parent("p"));
    const before = tees.toPersistence();

    expect(tees.move(parent("p", ["x", "y"]))).toBe(false);
    expect(tees.toPersistence()).toEqual(before);
  });

  it("refuse un cycle sans rien changer, et le cycle prime sur le parent archivé", () => {
    const tees = category("a", parent("old"));
    const before = tees.toPersistence();

    expect(() => tees.move(parent("b", ["a"], "archived"))).toThrow(CategoryCycleError);
    expect(() => tees.move(parent("a"))).toThrow(CategoryCycleError);
    expect(tees.toPersistence()).toEqual(before);
  });

  it("refuse un parent archivé sans rien changer", () => {
    const tees = category("a", parent("old"));

    expect(() => tees.move(parent("p", [], "archived"))).toThrow(ParentCategoryNotActiveError);
    expect(tees.parentId).toBe("old");
  });

  it("remonte à la racine, puis refuse de remonter encore (rien n'a changé)", () => {
    const tees = category("a", parent("old"));

    expect(tees.move(null)).toBe(true);
    expect(tees.move(null)).toBe(false);
  });

  // Une lignée qui contient l'autre catégorie plus loin que le premier cran
  // reste un cycle, même sous un parent dont l'id ressemble au sien.
  it("ne prend pas pour un cycle un parent dont l'identifiant contient le sien", () => {
    expect(category("a").move(parent("ab", ["aa", "ba"]))).toBe(true);
  });

  it("refuse de déplacer une catégorie archivée, même vers sa place actuelle", () => {
    const tees = category("a", parent("p"));
    tees.archive(EMPTY);

    expect(() => tees.move(parent("p"))).toThrow(CategoryNotActiveError);
  });
});

describe("Category.setRank", () => {
  it("pose un rang entier positif ou nul, et rend false s'il ne change pas", () => {
    const tees = category();

    expect(tees.setRank(3)).toBe(true);
    expect(tees.rank).toBe(3);
    expect(tees.setRank(3)).toBe(false);
    expect(tees.setRank(0)).toBe(true);
  });

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -0.5])(
    "refuse le rang %p",
    (rank) => {
      expect(() => category().setRank(rank)).toThrow(InvalidCategoryRankError);
    },
  );

  // -0 est un entier égal à 0 : poser « moins zéro » sur le rang 0 ne change rien.
  it("ne change rien en reposant le rang courant, zéro compris", () => {
    const tees = category();

    expect(tees.setRank(0)).toBe(false);
    expect(tees.setRank(-0)).toBe(false);
    expect(tees.rank).toBe(0);
  });

  it("garde son rang quand le nouveau est refusé", () => {
    const tees = category();
    tees.setRank(4);

    expect(() => tees.setRank(-1)).toThrow(InvalidCategoryRankError);
    expect(tees.rank).toBe(4);
  });
});

describe("Category.changeSlug", () => {
  it("garde l'ancienne adresse dans l'historique", () => {
    const tees = category("c", null, "tshirts");

    expect(tees.changeSlug("t-shirts")).toBe(true);
    expect(tees.changeSlug("tee-shirts")).toBe(true);
    expect(tees.slug).toBe("tee-shirts");
    expect(tees.formerSlugs).toEqual(["tshirts", "t-shirts"]);
  });

  it("reprend une de ses anciennes adresses sans la dupliquer", () => {
    const tees = category("c", null, "tshirts");
    tees.changeSlug("t-shirts");

    expect(tees.changeSlug("tshirts")).toBe(true);
    expect(tees.slug).toBe("tshirts");
    expect(tees.formerSlugs).toEqual(["t-shirts"]);
  });

  it("rend false pour la même adresse, et refuse une adresse mal formée", () => {
    const tees = category("c", null, "tshirts");

    expect(tees.changeSlug(" tshirts ")).toBe(false);
    expect(() => tees.changeSlug("-tshirts")).toThrow(InvalidSlugError);
  });
});

describe("Category.changeSlug — aller-retour", () => {
  // a → b → a : revenir à l'adresse d'origine la retire de l'historique, et
  // l'adresse courante n'y figure jamais (sinon elle redirigerait vers elle-même).
  it("a → b → a laisse b seule dans l'historique", () => {
    const tees = category("c", null, "a");

    tees.changeSlug("b");
    tees.changeSlug("a");

    expect(tees.slug).toBe("a");
    expect(tees.formerSlugs).toEqual(["b"]);
  });

  it("n'a jamais l'adresse courante dans son historique, ni de doublon, après des allers-retours", () => {
    const tees = category("c", null, "a");

    for (const next of ["b", "c", "a", "b", "a", "c", "b"]) {
      tees.changeSlug(next);
      expect(tees.formerSlugs).not.toContain(tees.slug);
      expect(new Set(tees.formerSlugs).size).toBe(tees.formerSlugs.length);
    }
    expect([...tees.formerSlugs].sort()).toEqual(["a", "c"]);
  });

  it("rend false sans toucher l'historique quand on repose l'adresse courante", () => {
    const tees = category("c", null, "a");
    tees.changeSlug("b");

    expect(tees.changeSlug("b")).toBe(false);
    expect(tees.formerSlugs).toEqual(["a"]);
  });

  it("refuse une adresse trop longue ou à tiret final sans toucher à l'adresse ni à l'historique", () => {
    const tees = category("c", null, "a");

    expect(() => tees.changeSlug("a".repeat(81))).toThrow(InvalidSlugError);
    expect(() => tees.changeSlug("b-")).toThrow(InvalidSlugError);
    expect(tees.slug).toBe("a");
    expect(tees.formerSlugs).toEqual([]);
  });

  it("l'historique survit à la relecture", () => {
    const tees = category("c", null, "a");
    tees.changeSlug("b");
    tees.changeSlug("c");
    tees.changeSlug("a");

    const reread = Category.rehydrate(tees.toPersistence());

    expect(reread.slug).toBe("a");
    expect([...reread.formerSlugs].sort()).toEqual(["b", "c"]);
  });
});

describe("Category.setSeo — les trois états d'une absence", () => {
  const seoOf = (tees: Category): { title: unknown; description: unknown } => ({
    title: tees.toPersistence().seoTitle,
    description: tees.toPersistence().seoDescription,
  });

  // `null` efface UN des deux textes sans toucher l'autre ; reposer la même
  // absence ne dit rien.
  it("efface le titre sans toucher la description, et inversement", () => {
    const tees = category();
    tees.setSeo({ fr: "Titre" }, { fr: "Description" });

    expect(tees.setSeo(null, { fr: "Description" })).toBe(true);
    expect(seoOf(tees)).toEqual({ title: null, description: { fr: "Description" } });
    expect(tees.setSeo(null, { fr: "Description" })).toBe(false);
    expect(tees.setSeo(null, null)).toBe(true);
    expect(seoOf(tees)).toEqual({ title: null, description: null });
    expect(tees.setSeo(null, null)).toBe(false);
  });

  it("ne confond pas un texte absent et un texte posé : poser sur du vide est un fait", () => {
    const tees = category();

    expect(tees.setSeo(null, null)).toBe(false);
    expect(tees.setSeo({ fr: "T" }, null)).toBe(true);
  });

  it("retire une traduction vidée, et rend true puisque le texte change", () => {
    const tees = category();
    tees.setSeo({ fr: "T", en: "T" }, null);

    expect(tees.setSeo({ fr: "T", en: "  " }, null)).toBe(true);
    expect(seoOf(tees).title).toEqual({ fr: "T" });
  });

  it("refuse un titre de 71 caractères sans rien changer, et accepte 70", () => {
    const tees = category();
    tees.setSeo({ fr: "ok" }, null);

    expect(() => tees.setSeo({ fr: "t".repeat(71) }, null)).toThrow(InvalidSeoTextError);
    expect(seoOf(tees).title).toEqual({ fr: "ok" });
    expect(tees.setSeo({ fr: "t".repeat(70) }, null)).toBe(true);
  });

  it("refuse une description de 161 caractères en italien, et la relecture garde l'italien", () => {
    const tees = category();

    expect(() => tees.setSeo(null, { fr: "ok", it: "d".repeat(161) })).toThrow(InvalidSeoTextError);
    tees.setSeo({ fr: "Titre", it: "Titolo" }, { fr: "Desc", it: "d".repeat(160) });

    const reread = Category.rehydrate(tees.toPersistence());
    expect(reread.seo.title?.it).toBe("Titolo");
    expect(reread.seo.description?.it).toHaveLength(160);
  });
});

describe("Category.rename — la relecture garde les trois langues", () => {
  it("garde l'italien à la relecture, et retire une langue vidée", () => {
    const tees = category();
    tees.rename({ fr: "T-shirts", en: "Tees", it: "Magliette" });

    expect(Category.rehydrate(tees.toPersistence()).name).toEqual({
      fr: "T-shirts",
      en: "Tees",
      it: "Magliette",
    });
    expect(tees.rename({ fr: "T-shirts", en: "Tees", it: " " })).toBe(true);
    expect(tees.name).toEqual({ fr: "T-shirts", en: "Tees" });
  });

  it("refuse un nom sans français sans toucher au nom", () => {
    const tees = category();

    expect(() => tees.rename({ en: "Tees" })).toThrow(InvalidLocalizedTextError);
    expect(() => tees.rename({ fr: "   " })).toThrow(InvalidLocalizedTextError);
    expect(tees.name).toEqual({ fr: "T-shirts", en: "T-shirts" });
  });
});

describe("Category.changeTemplate — frontières", () => {
  it("refuse un axe inconnu ou un colis nul sans rien changer", () => {
    const tees = category();

    expect(() => tees.changeTemplate({ ...TEXTILE, requiredAxes: ["size", "size2"] })).toThrow(
      InvalidCategoryTemplateError,
    );
    expect(() =>
      tees.changeTemplate({
        ...TEXTILE,
        defaultParcel: { lengthMm: 0, widthMm: 1, heightMm: 1, weightGrams: 1 },
      }),
    ).toThrow(InvalidParcelError);
    expect(tees.template.toInput()).toEqual(TEXTILE);
  });

  it("retire le colis par défaut quand on le pose à null, et rend false la seconde fois", () => {
    const tees = category();

    expect(tees.changeTemplate({ ...TEXTILE, defaultParcel: null })).toBe(true);
    expect(tees.template.defaultParcel).toBeNull();
    expect(tees.changeTemplate({ ...TEXTILE, defaultParcel: null })).toBe(false);
  });

  it("dédoublonne les axes avant de comparer : un doublon n'est pas un changement", () => {
    expect(
      category().changeTemplate({ ...TEXTILE, requiredAxes: ["colour", "size", "size"] }),
    ).toBe(false);
  });
});

describe("Category.changeTemplate, rename, setSeo", () => {
  it("change le gabarit, et rend false s'il est identique", () => {
    const tees = category();

    expect(tees.changeTemplate({ ...TEXTILE, requiredAxes: ["colour", "size"] })).toBe(false);
    expect(tees.changeTemplate(GOODIE)).toBe(true);
    expect(tees.template.toInput()).toEqual(GOODIE);
  });

  it("renomme, et rend false pour le même nom", () => {
    const tees = category();

    expect(tees.rename({ fr: "T-shirts", en: "T-shirts" })).toBe(false);
    expect(tees.rename({ fr: "Tee-shirts" })).toBe(true);
    expect(tees.name).toEqual({ fr: "Tee-shirts" });
  });

  it("pose les textes pour les moteurs, et rend false s'ils sont identiques", () => {
    const tees = category();

    expect(tees.setSeo({ fr: "T-shirts bio" }, null)).toBe(true);
    expect(tees.setSeo({ fr: "T-shirts bio" }, null)).toBe(false);
    expect(tees.toPersistence().seoTitle).toEqual({ fr: "T-shirts bio" });
  });
});

describe("Category — archiver, restaurer, supprimer", () => {
  it("refuse d'archiver tant qu'une sous-catégorie est en service", () => {
    expect(() => category().archive({ activeSubcategories: 2, activeProducts: 0 })).toThrow(
      CategoryHasActiveContentsError,
    );
  });

  it("refuse d'archiver tant qu'un produit non archivé y est rangé, et le dit", () => {
    expect(() => category().archive({ activeSubcategories: 0, activeProducts: 3 })).toThrow(
      "3 produit(s) non archivé(s)",
    );
    expect(() => category().archive({ activeSubcategories: 1, activeProducts: 1 })).toThrow(
      "1 sous-catégorie(s) en service et 1 produit(s) non archivé(s)",
    );
  });

  it("archive, et rend false la seconde fois", () => {
    const tees = category();

    expect(tees.archive(EMPTY)).toBe(true);
    expect(tees.archive({ activeSubcategories: 1, activeProducts: 0 })).toBe(false);
    expect(tees.status).toBe("archived");
  });

  it("refuse toute modification d'une catégorie archivée, en disant de la restaurer", () => {
    const tees = archived();

    expect(() => tees.rename({ fr: "X" })).toThrow(CategoryNotActiveError);
    expect(() => tees.move(null)).toThrow(/restaurez-la/u);
    expect(() => tees.setRank(1)).toThrow(CategoryNotActiveError);
    expect(() => tees.changeSlug("x")).toThrow(CategoryNotActiveError);
    expect(() => tees.setSeo(null, null)).toThrow(CategoryNotActiveError);
    expect(() => tees.changeTemplate(GOODIE)).toThrow(CategoryNotActiveError);
  });

  it("restaure à la racine ou sous un parent en service", () => {
    const root = archived("root");
    const child = category("child", parent("p"));
    child.archive(EMPTY);

    expect(root.restore(null)).toBe(true);
    expect(child.restore(parent("p"))).toBe(true);
    expect(child.restore(parent("p"))).toBe(false);
  });

  it.each(["archived", "deleted"] as const)("refuse de restaurer sous un parent %s", (status) => {
    const child = category("child", parent("p"));
    child.archive(EMPTY);

    expect(() => child.restore(parent("p", [], status))).toThrow(ParentCategoryNotActiveError);
    expect(child.status).toBe("archived");
  });

  it("refuse de supprimer hors de l'archive", () => {
    expect(() => category().delete()).toThrow(CategoryNotArchivedError);
  });

  it("supprime depuis l'archive ; supprimée, elle n'existe plus pour aucun geste", () => {
    const tees = archived();
    tees.delete();

    expect(tees.status).toBe("deleted");
    expect(() => tees.restore(null)).toThrow(CategoryNotFoundError);
    expect(() => tees.rename({ fr: "X" })).toThrow(CategoryNotFoundError);
    expect(() => tees.delete()).toThrow(CategoryNotFoundError);
  });
});

describe("Category — idempotence et refus du cycle de vie", () => {
  it("restaurer une catégorie en service rend false, sans regarder le parent", () => {
    const tees = category("c", parent("p"));

    expect(tees.restore(parent("p", [], "archived"))).toBe(false);
    expect(tees.status).toBe("active");
  });

  it("archiver une catégorie archivée rend false même si des sous-catégories sont revenues", () => {
    const tees = archived();

    expect(tees.archive({ activeSubcategories: 3, activeProducts: 0 })).toBe(false);
    expect(tees.status).toBe("archived");
  });

  it("archive à zéro sous-catégorie en service : la borne est strictement positive", () => {
    expect(category().archive({ activeSubcategories: 0, activeProducts: 0 })).toBe(true);
    expect(() => category().archive({ activeSubcategories: 1, activeProducts: 0 })).toThrow(
      CategoryHasActiveContentsError,
    );
  });

  it("garde son statut quand l'archivage est refusé", () => {
    const tees = category();

    expect(() => tees.archive({ activeSubcategories: 1, activeProducts: 0 })).toThrow(
      CategoryHasActiveContentsError,
    );
    expect(tees.status).toBe("active");
  });

  it("archiver une catégorie supprimée répond 404, pas un refus d'état", () => {
    const tees = archived();
    tees.delete();

    expect(() => tees.archive(EMPTY)).toThrow(CategoryNotFoundError);
  });

  it("archiver puis restaurer puis archiver rend la catégorie au même état, adresse et rang intacts", () => {
    const tees = category("c", parent("p"), "mugs");
    tees.setRank(4);
    tees.changeSlug("tasses");
    const before = tees.toPersistence();

    tees.archive(EMPTY);
    tees.restore(parent("p"));

    expect(tees.toPersistence()).toEqual(before);
  });

  it("une catégorie supprimée refuse chaque geste en 404, et garde le statut supprimé", () => {
    const tees = archived();
    tees.delete();

    expect(() => tees.setRank(1)).toThrow(CategoryNotFoundError);
    expect(() => tees.move(null)).toThrow(CategoryNotFoundError);
    expect(() => tees.changeSlug("x")).toThrow(CategoryNotFoundError);
    expect(() => tees.setSeo(null, null)).toThrow(CategoryNotFoundError);
    expect(() => tees.changeTemplate(GOODIE)).toThrow(CategoryNotFoundError);
    expect(tees.status).toBe("deleted");
  });

  it("une catégorie supprimée relue reste supprimée, avec ses anciennes adresses", () => {
    const tees = category("c", null, "a");
    tees.changeSlug("b");
    tees.archive(EMPTY);
    tees.delete();

    const reread = Category.rehydrate(tees.toPersistence());

    expect(reread.status).toBe("deleted");
    expect(reread.formerSlugs).toEqual(["a"]);
  });
});

describe("Category.rehydrate", () => {
  it("relit ce que toPersistence rend", () => {
    const tees = category("c", parent("p"), "tshirts");
    tees.changeSlug("t-shirts");
    tees.setRank(2);
    tees.setSeo({ fr: "Titre" }, { fr: "Description" });

    expect(Category.rehydrate(tees.toPersistence()).toPersistence()).toEqual(tees.toPersistence());
  });
});
