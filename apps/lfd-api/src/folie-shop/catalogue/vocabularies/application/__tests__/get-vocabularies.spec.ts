import type { ListedReferenceStatus } from "../../../shared/domain/reference-status.js";
import {
  CategoryReader,
  type CategoryView,
} from "../../../category/domain/ports/category.reader.js";
import { GARMENT_VOCABULARY } from "../../../product/garment/get-garment-vocabulary.js";
import {
  ColourReader,
  type ColourView,
} from "../../../reference/colour/domain/ports/colour.reader.js";
import {
  SizeChartReader,
  type SizeChartView,
} from "../../../reference/size-chart/domain/ports/size-chart.reader.js";
import { GetVocabulariesHandler } from "../get-vocabularies.js";

/** Un lecteur de liste doublé : rend ses lignes du statut demandé, et note chaque lecture. */
function listing<V extends { readonly id: string; readonly status: ListedReferenceStatus }>(
  calls: string[],
  name: string,
  rows: readonly V[],
) {
  return {
    list(status: ListedReferenceStatus): Promise<readonly V[]> {
      calls.push(`${name}:${status}`);
      return Promise.resolve(rows.filter((row) => row.status === status));
    },
    one(id: string): Promise<V | null> {
      calls.push(`${name}:one`);
      return Promise.resolve(rows.find((row) => row.id === id) ?? null);
    },
  };
}

class StubSizeCharts extends SizeChartReader {
  constructor(private readonly rows: ReturnType<typeof listing<SizeChartView>>) {
    super();
  }
  list(status: ListedReferenceStatus) {
    return this.rows.list(status);
  }
  one(id: string) {
    return this.rows.one(id);
  }
}

class StubColours extends ColourReader {
  constructor(private readonly rows: ReturnType<typeof listing<ColourView>>) {
    super();
  }
  list(status: ListedReferenceStatus) {
    return this.rows.list(status);
  }
  one(id: string) {
    return this.rows.one(id);
  }
}

class StubCategories extends CategoryReader {
  constructor(private readonly rows: ReturnType<typeof listing<CategoryView>>) {
    super();
  }
  list(status: ListedReferenceStatus) {
    return this.rows.list(status);
  }
  one(id: string) {
    return this.rows.one(id);
  }
}

function category(
  id: string,
  parentId: string | null,
  rank: number,
  status: ListedReferenceStatus = "active",
): CategoryView {
  return {
    id,
    name: { fr: id },
    parentId,
    slug: id,
    formerSlugs: [],
    rank,
    template: { requiredAxes: [], requiresComposition: false, defaultParcel: null },
    seo: { title: null, description: null },
    status,
  };
}

const CHARTS: readonly SizeChartView[] = [
  { id: "chart-adult", name: { fr: "Adulte" }, status: "active", sizes: [] },
  { id: "chart-old", name: { fr: "Ancienne" }, status: "archived", sizes: [] },
];

const COLOURS: readonly ColourView[] = [
  { id: "col-black", name: { fr: "Noir" }, hex: "#000000", status: "active" },
  { id: "col-old", name: { fr: "Rouille" }, hex: "#B7410E", status: "archived" },
];

const CATEGORIES: readonly CategoryView[] = [
  category("vetements", null, 1),
  category("t-shirts", "vetements", 2),
  category("goodies", null, 0),
  category("archivee", null, 3, "archived"),
];

function handlerWith(calls: string[]): GetVocabulariesHandler {
  return new GetVocabulariesHandler(
    new StubSizeCharts(listing(calls, "charts", CHARTS)),
    new StubColours(listing(calls, "colours", COLOURS)),
    new StubCategories(listing(calls, "categories", CATEGORIES)),
  );
}

describe("GetVocabulariesHandler", () => {
  it("rend en une réponse ce qui est en service : grilles, couleurs, arbre, listes textiles", async () => {
    const calls: string[] = [];

    const view = await handlerWith(calls).execute();

    expect(view.sizeCharts.map((chart) => chart.id)).toEqual(["chart-adult"]);
    expect(view.colours.map((colour) => colour.id)).toEqual(["col-black"]);
    expect(view.categories.map((node) => node.id)).toEqual(["goodies", "vetements"]);
    expect(view.categories[1]?.children.map((node) => node.id)).toEqual(["t-shirts"]);
    expect(view.garment).toBe(GARMENT_VOCABULARY);
  });

  it("lit chaque référentiel une fois, quel que soit le nombre d'éléments", async () => {
    const calls: string[] = [];

    await handlerWith(calls).execute();

    expect([...calls].sort()).toEqual(["categories:active", "charts:active", "colours:active"]);
  });
});
