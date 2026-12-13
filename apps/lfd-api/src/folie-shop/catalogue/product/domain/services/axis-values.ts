import type { ProductAxes } from "../entities/product-axes.js";
import type { Combination } from "../entities/variant.js";
import {
  AxisLeftEmptyError,
  AxisNotDeclaredError,
  AxisValueNotUsableError,
} from "../errors/variant-errors.js";
import type { AxisFacts } from "../ports/product-axis-sources.js";

/** Une combinaison validée, et le code de sa taille pour le SKU. */
export interface ResolvedCombination extends Combination {
  readonly sizeCode: string | null;
}

/** Ce qu'un geste demande, axe par axe : une liste de valeurs (vide = aucune). */
export interface AxisRequest {
  readonly sizeIds: readonly string[];
  readonly colourIds: readonly string[];
  readonly formatIds: readonly string[];
}

interface SizeValue {
  readonly id: string;
  readonly code: string;
}

/**
 * Le **produit cartésien** des valeurs demandées, chacune validée contre les
 * axes du produit et les faits du référentiel (`plan-catalogue.md`, § 5.4) —
 * dans l'ordre taille, couleur, format, comme la boutique les affiche.
 *
 * Refuse : une valeur pour un axe non déclaré, un axe déclaré laissé vide,
 * une taille hors de la grille ou retirée (grille archivée comprise), une
 * couleur hors de l'axe ou archivée, un format hors de l'axe. Une valeur
 * citée deux fois ne compte qu'une fois.
 */
export function combinationsOf(
  axes: ProductAxes,
  facts: AxisFacts,
  request: AxisRequest,
): ResolvedCombination[] {
  const sizes = resolveSizes(axes, facts, unique(request.sizeIds));
  const colours = resolveColours(axes, facts, unique(request.colourIds));
  const formats = resolveFormats(axes, unique(request.formatIds));
  const combinations: ResolvedCombination[] = [];
  for (const size of sizes) {
    for (const colourId of colours) {
      for (const formatId of formats) {
        combinations.push({
          sizeId: size?.id ?? null,
          sizeCode: size?.code ?? null,
          colourId,
          formatId,
        });
      }
    }
  }
  return combinations;
}

/** `[null]` : l'axe n'est pas déclaré, la seule valeur est l'absence. */
function resolveSizes(
  axes: ProductAxes,
  facts: AxisFacts,
  ids: readonly string[],
): readonly (SizeValue | null)[] {
  if (!declaredOrEmpty("size", axes.sizeChartId !== null, ids)) {
    return [null];
  }
  const chart = facts.sizeChart?.id === axes.sizeChartId ? facts.sizeChart : null;
  return ids.map((id) => {
    const size = chart?.sizes.find((candidate) => candidate.id === id);
    if (chart === null || size === undefined) {
      throw new AxisValueNotUsableError("size", id, "unknown");
    }
    if (size.retired || chart.status !== "active") {
      throw new AxisValueNotUsableError("size", size.code, "retired");
    }
    return { id: size.id, code: size.code };
  });
}

function resolveColours(
  axes: ProductAxes,
  facts: AxisFacts,
  ids: readonly string[],
): readonly (string | null)[] {
  if (!declaredOrEmpty("colour", axes.colourIds.length > 0, ids)) {
    return [null];
  }
  return ids.map((id) => {
    const colour = facts.colours.find((candidate) => candidate.id === id);
    if (!axes.colourIds.includes(id) || colour === undefined) {
      throw new AxisValueNotUsableError("colour", colour?.name ?? id, "unknown");
    }
    if (colour.status !== "active") {
      throw new AxisValueNotUsableError("colour", colour.name, "retired");
    }
    return id;
  });
}

function resolveFormats(axes: ProductAxes, ids: readonly string[]): readonly (string | null)[] {
  const declared = axes.declaredFormats;
  if (!declaredOrEmpty("format", declared.length > 0, ids)) {
    return [null];
  }
  return ids.map((id) => {
    if (!declared.some((format) => format.id === id)) {
      throw new AxisValueNotUsableError("format", id, "unknown");
    }
    return id;
  });
}

/**
 * `true` quand l'axe est déclaré et rempli ; `false` quand il n'est pas
 * déclaré et laissé vide. Les deux autres cas sont des refus.
 */
function declaredOrEmpty(
  axis: "size" | "colour" | "format",
  declared: boolean,
  ids: readonly string[],
): boolean {
  if (!declared && ids.length > 0) {
    throw new AxisNotDeclaredError(axis);
  }
  if (declared && ids.length === 0) {
    throw new AxisLeftEmptyError(axis);
  }
  return declared;
}

function unique(ids: readonly string[]): readonly string[] {
  return [...new Set(ids)];
}
