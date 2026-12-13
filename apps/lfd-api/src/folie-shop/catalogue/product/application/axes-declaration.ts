import type { IdGenerator } from "../../../../platform/id/id-generator.js";
import type { LocalizedInput } from "../../shared/domain/localized-text.js";
import type { AxesDeclaration } from "../domain/entities/product-axes.js";
import { AxisSourceNotFoundError } from "../domain/errors/variant-errors.js";
import type { ProductAxisSources, SizeChartFacts } from "../domain/ports/product-axis-sources.js";

/** Un format saisi : sans `id`, il est neuf ; avec, il reprend un format du produit. */
export interface FormatPayload {
  readonly id?: string | undefined;
  readonly label: LocalizedInput;
}

/** Les axes tels qu'un écran les saisit : des identifiants et des libellés. */
export interface AxesPayload {
  readonly sizeChartId: string | null;
  readonly colourIds: readonly string[];
  readonly formats: readonly FormatPayload[];
}

/**
 * Traduit une saisie d'axes en déclaration pour le produit : la grille et les
 * couleurs sont LUES au référentiel (le produit décide de leur état), un
 * format neuf reçoit son identifiant.
 *
 * @param knownColourIds les couleurs déjà déclarées, lues aussi : le refus
 *        d'en retirer une se dit avec son nom.
 * @throws {AxisSourceNotFoundError} une grille qui n'existe pas.
 */
export async function readAxesDeclaration(
  sources: ProductAxisSources,
  ids: IdGenerator,
  payload: AxesPayload,
  knownColourIds: readonly string[] = [],
): Promise<AxesDeclaration> {
  const colourIds = [...new Set([...payload.colourIds, ...knownColourIds])];
  return {
    sizeChart: await sizeChartOf(sources, payload.sizeChartId),
    colourIds: payload.colourIds,
    colours: colourIds.length === 0 ? [] : await sources.colours(colourIds),
    formats: payload.formats.map((format) => ({
      id: format.id ?? ids.next(),
      label: format.label,
      fresh: format.id === undefined,
    })),
  };
}

async function sizeChartOf(
  sources: ProductAxisSources,
  id: string | null,
): Promise<SizeChartFacts | null> {
  if (id === null) {
    return null;
  }
  const chart = await sources.sizeChart(id);
  if (chart === null) {
    throw new AxisSourceNotFoundError("size", id);
  }
  return chart;
}
