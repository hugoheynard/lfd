import type { AxisFacts, ColourFacts, SizeChartFacts } from "../../ports/product-axis-sources.js";
import type { ProductCategoryFacts } from "../../ports/product-categories.js";
import { Product } from "../product.js";
import type { FormatInput } from "../product-axes.js";

/** Un instant fixe : les règles de l'agrégat ne le comparent à aucune horloge. */
export const AT = new Date(0);

export const TEES: ProductCategoryFacts = { id: "cat-tees", name: "T-shirts", status: "active" };

export const ADULT_SIZES = ["XS", "S", "M", "L", "XL"] as const;

/** La grille « Adulte » : XS → XL, `size-XS`… ; les codes donnés sont retirés. */
export function adultChart(
  retired: readonly string[] = [],
  status: SizeChartFacts["status"] = "active",
): SizeChartFacts {
  return {
    id: "chart-adult",
    name: "Adulte",
    status,
    sizes: ADULT_SIZES.map((code) => ({
      id: `size-${code}`,
      code,
      retired: retired.includes(code),
    })),
  };
}

export const COLOUR_NAMES = ["Noir", "Blanc", "Vert", "Rouge", "Bleu", "Ecru"] as const;

/** Les couleurs du référentiel, `colour-Noir`… ; les noms donnés sont archivés. */
export function colours(archived: readonly string[] = []): ColourFacts[] {
  return COLOUR_NAMES.map((name) => ({
    id: `colour-${name}`,
    name,
    status: archived.includes(name) ? "archived" : "active",
  }));
}

export function colourIds(...names: readonly string[]): string[] {
  return names.map((name) => `colour-${name}`);
}

export function sizeIds(...codes: readonly string[]): string[] {
  return codes.map((code) => `size-${code}`);
}

/** Les faits complets : la grille adulte et toutes les couleurs. */
export function facts(overrides: Partial<AxisFacts> = {}): AxisFacts {
  return { sizeChart: adultChart(), colours: colours(), ...overrides };
}

/** Un brouillon sans axe, avec sa déclinaison `v-default`. */
export function draft(id = "prod-1", code = "FS-ABCDEF"): Product {
  return Product.draft({
    id,
    code,
    name: { fr: "T-shirt Folie", en: "Folie tee" },
    category: TEES,
    axes: null,
    defaultVariantId: "v-default",
    at: AT,
  });
}

export function format(id: string, fr: string, fresh = true): FormatInput {
  return { id, label: { fr }, fresh };
}

/** Un brouillon né avec ses axes, tailles et couleurs (et formats, si donnés) : sans déclinaison. */
export function tee(
  colourNames: readonly string[] = COLOUR_NAMES,
  formats: readonly FormatInput[] = [],
): Product {
  return Product.draft({
    id: "prod-1",
    code: "FS-ABCDEF",
    name: { fr: "T-shirt Folie" },
    category: TEES,
    axes: {
      sizeChart: adultChart(),
      colourIds: colourIds(...colourNames),
      colours: colours(),
      formats,
    },
    defaultVariantId: "v-default",
    at: AT,
  });
}

/** Un générateur d'identifiants de déclinaison déterministe. */
export function idsFrom(prefix = "v"): () => string {
  let next = 0;
  return () => {
    next += 1;
    return `${prefix}-${String(next)}`;
  };
}
