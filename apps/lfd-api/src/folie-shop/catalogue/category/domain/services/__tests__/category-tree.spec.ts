import type { CategoryView } from "../../ports/category.reader.js";
import { buildCategoryTree } from "../category-tree.js";

function view(id: string, fr: string, parentId: string | null, rank = 0): CategoryView {
  return {
    id,
    name: { fr },
    parentId,
    slug: id,
    formerSlugs: [],
    rank,
    template: { requiredAxes: [], requiresComposition: false, defaultParcel: null },
    seo: { title: null, description: null },
    status: "active",
  };
}

type Shape = readonly [string, readonly Shape[]];

function shapeOf(nodes: ReturnType<typeof buildCategoryTree>): readonly Shape[] {
  return nodes.map((node) => [node.id, shapeOf(node.children)] as const);
}

describe("buildCategoryTree", () => {
  it("range trois niveaux, par rang puis par nom", () => {
    const tree = buildCategoryTree([
      view("mugs", "Mugs", null, 1),
      view("kids", "Enfant", "textile", 0),
      view("textile", "Textile", null, 0),
      view("tees", "T-shirts", "kids"),
      view("bodies", "Bodies", "kids"),
      view("adult", "Adulte", "textile", 0),
    ]);

    expect(shapeOf(tree)).toEqual([
      [
        "textile",
        [
          ["adult", []],
          [
            "kids",
            [
              ["bodies", []],
              ["tees", []],
            ],
          ],
        ],
      ],
      ["mugs", []],
    ]);
  });

  it("rend une liste vide pour une liste vide", () => {
    expect(buildCategoryTree([])).toEqual([]);
  });

  // Le rang prime sur le nom : « Zèbre » au rang 0 passe avant « Abeille » au rang 1,
  // et un rang plus grand sans trou ni plafond reste derrière.
  it("range par rang d'abord, quel que soit l'ordre alphabétique", () => {
    const tree = buildCategoryTree([
      view("a", "Abeille", null, 1),
      view("z", "Zèbre", null, 0),
      view("m", "Mouton", null, 1_000),
    ]);

    expect(tree.map((node) => node.id)).toEqual(["z", "a", "m"]);
  });

  // À rang égal, le nom français décide, accents compris : « Écharpes » se range
  // avec les E, pas après le Z comme le ferait un tri par code de caractère.
  it("départage les rangs égaux par le nom français, accents et casse compris", () => {
    const tree = buildCategoryTree([
      view("zebre", "Zèbre", null),
      view("echarpes", "Écharpes", null),
      view("bonnets", "bonnets", null),
      view("casquettes", "Casquettes", null),
      view("eventails", "Éventails", null),
    ]);

    expect(tree.map((node) => node.id)).toEqual([
      "bonnets",
      "casquettes",
      "echarpes",
      "eventails",
      "zebre",
    ]);
  });

  // Les égalités se jouent par frères : le rang d'une sœur n'influence pas
  // l'ordre dans une autre branche.
  it("range chaque fratrie pour elle-même", () => {
    const tree = buildCategoryTree([
      view("p1", "Un", null, 0),
      view("p2", "Deux", null, 1),
      view("c1", "Zèbre", "p1", 0),
      view("c2", "Abeille", "p1", 5),
      view("c3", "Mulet", "p2", 9),
      view("c4", "Âne", "p2", 9),
    ]);

    expect(shapeOf(tree)).toEqual([
      [
        "p1",
        [
          ["c1", []],
          ["c2", []],
        ],
      ],
      [
        "p2",
        [
          ["c4", []],
          ["c3", []],
        ],
      ],
    ]);
  });

  it("ne mute pas la liste reçue", () => {
    const views = [view("b", "B", null, 1), view("a", "A", null, 0)];

    buildCategoryTree(views);

    expect(views.map((v) => v.id)).toEqual(["b", "a"]);
  });

  // Une branche entière dont l'ancêtre manque remonte à la racine AVEC ses
  // descendants (onglet « Archivées ») ; deux orphelines de parents absents
  // différents sont deux racines, rangées comme telles.
  it("remonte une branche orpheline entière, et plusieurs orphelines à la racine", () => {
    const tree = buildCategoryTree([
      view("tees", "T-shirts", "textile-absent"),
      view("kids", "Enfant", "tees"),
      view("mugs", "Mugs", "goodies-absent"),
      view("root", "Boutique", null),
    ]);

    expect(shapeOf(tree)).toEqual([
      ["root", []],
      ["mugs", []],
      ["tees", [["kids", []]]],
    ]);
    expect(tree.find((node) => node.id === "tees")?.parentId).toBe("textile-absent");
    expect(tree.find((node) => node.id === "tees")?.children[0]?.parentId).toBe("tees");
  });

  it("fait une racine d'une catégorie dont le parent n'est pas dans la liste", () => {
    const tree = buildCategoryTree([view("tees", "T-shirts", "absent")]);

    expect(tree.map((node) => [node.id, node.parentId])).toEqual([["tees", "absent"]]);
  });
});
